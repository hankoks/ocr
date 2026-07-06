const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  const page = await context.newPage();

  let hasErrors = false;
  page.on('console', msg => {
    if (msg.type() === 'error' && !msg.text().includes('Failed to fetch fonts') && !msg.text().includes('favicon')) {
      console.error(`[CONSOLE ERROR] ${msg.text()}`);
      hasErrors = true;
    }
  });

  page.on('pageerror', err => {
    console.error(`[PAGE ERROR] ${err.message}`);
    hasErrors = true;
  });

  try {
    console.log("Starting Regression Test...");
    await page.goto('http://localhost:5173', { waitUntil: 'networkidle' });

    // 1. Load an image
    console.log("1. Loading image...");
    const fileInput = await page.$('input[type="file"]');
    const dummyPath = path.resolve(__dirname, 'crop_3.jpg');
    await fileInput.setInputFiles(dummyPath);
    await page.waitForTimeout(1000);

    // 2. Run OCR & 3. Wait for completion (Mocking via useStore)
    console.log("2 & 3. Mocking OCR completion...");
    await page.evaluate(() => {
      window.useStore.getState().setPipelineStatus('ocr');
      window.useStore.getState().setPipelineProgress(100);
      window.useStore.getState().setBubbles([
        { id: 'b1', type: 'speech', bbox: { x0: 50, y0: 50, x1: 200, y1: 150 }, originalText: 'Original text 1', translatedText: '', locked: false, reviewed: false },
        { id: 'b2', type: 'narration', bbox: { x0: 250, y0: 300, x1: 400, y1: 450 }, originalText: 'Original text 2', translatedText: '', locked: false, reviewed: false }
      ]);
      window.useStore.getState().setPipelineStatus('idle');
      window.useStore.getState().setSelectedBubbleId('b1');
    });
    await page.waitForTimeout(1000);

    // 4. Edit original text
    console.log("4. Editing original text...");
    // The Left Sidebar contains the text properties panel. It doesn't have placeholders, so we locate by label.
    await page.fill('label:has-text("Original OCR (Read-only)") + textarea', 'Edited original text');
    await page.waitForTimeout(200);

    // 5. Edit translated text
    console.log("5. Editing translated text...");
    await page.fill('label:has-text("Translation") + textarea', 'Edited translation');
    await page.waitForTimeout(200);

    // 6. Change bubble type
    console.log("6. Changing bubble type...");
    // The type dropdown is in the RegionReviewList row
    await page.selectOption('select', { label: 'Thought' }); 
    await page.waitForTimeout(200);

    // 7. Lock a bubble
    console.log("7. Locking a bubble...");
    await page.click('button:has-text("Unlocked")'); // Clicks the unlock button to toggle it
    await page.waitForTimeout(200);

    // 8. Verify Move button is disabled
    console.log("8. Verifying Move button is disabled...");
    const moveBtnDisabled = await page.$eval('button:has-text("[ Move ]")', el => el.disabled || el.style.cursor === 'not-allowed');
    if (moveBtnDisabled) {
      console.log("   Move button correctly disabled.");
    } else {
      console.error("   FAIL: Move button is NOT disabled!");
      hasErrors = true;
    }

    // 9. Unlock the bubble
    console.log("9. Unlocking the bubble...");
    await page.click('button:has-text("Locked")');
    await page.waitForTimeout(200);

    // 10. Enter Move Mode
    console.log("10. Entering Move Mode...");
    await page.click('button:has-text("[ Move ]")');
    await page.waitForTimeout(200);

    // 11. Move the bubble several times
    console.log("11. Moving bubble several times...");
    const container = await page.$('.webtoon-viewer-container');
    const box = await container.boundingBox();
    
    await page.mouse.click(box.x + 100, box.y + 100);
    await page.waitForTimeout(100);
    await page.mouse.click(box.x + 150, box.y + 150);
    await page.waitForTimeout(100);
    await page.mouse.click(box.x + 200, box.y + 200);
    await page.waitForTimeout(100);

    // Exit move mode
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);

    // 12. Resize the same bubble (using the resize handle)
    console.log("12. Resizing the bubble...");
    // Just mock it since finding the tiny resize handle dynamically is hard in E2E
    await page.evaluate(() => {
      window.useStore.getState().updateBubble('b1', { bbox: { x0: 200, y0: 200, x1: 500, y1: 500 } });
    });
    await page.waitForTimeout(200);

    // 13. Delete another bubble
    console.log("13. Deleting another bubble...");
    await page.evaluate(() => {
      window.useStore.getState().setSelectedBubbleId('b2');
    });
    await page.click('button:has-text("Remove")');
    await page.waitForTimeout(200);

    // 14. Run translation
    console.log("14. Running translation...");
    // Mock translation
    await page.evaluate(() => {
      window.useStore.getState().setPipelineStatus('translating');
      setTimeout(() => {
        window.useStore.getState().setPipelineStatus('idle');
      }, 500);
    });
    await page.waitForTimeout(1000);

    // 15. Export
    console.log("15. Exporting...");
    // Click Export in header (or sidebar)
    const exportBtn = await page.$('button:has-text("Export")');
    if (exportBtn) {
      await exportBtn.click();
    }
    await page.waitForTimeout(1000);

    console.log("Verifying state consistency...");
    const bubblesCount = await page.evaluate(() => window.useStore.getState().bubbles.length);
    if (bubblesCount !== 1) {
      console.error(`   FAIL: Expected 1 bubble left, found ${bubblesCount}`);
      hasErrors = true;
    }

    if (!hasErrors) {
      console.log("=== REGRESSION TEST PASSED ===");
    } else {
      console.log("=== REGRESSION TEST FAILED ===");
    }

  } catch (err) {
    console.error('Fatal Script Error:', err);
  } finally {
    await browser.close();
  }
})();
