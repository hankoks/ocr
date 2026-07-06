const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

async function capture() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1200, height: 800 } });
  const page = await context.newPage();

  page.on('console', async msg => {
    const args = await Promise.all(msg.args().map(a => a.jsonValue().catch(() => a.toString())));
    console.log(`[BROWSER] ${msg.type().toUpperCase()}: ${msg.text()}`, ...args);
  });

  page.on('pageerror', err => {
    console.log(`[PAGE ERROR] ${err.message}\n${err.stack}`);
  });

  const artifactsDir = 'C:\\Users\\ELITE\\.gemini\\antigravity-ide\\brain\\f400f053-7465-40be-b389-2a4f8e1e8968';

  try {
    await page.goto('http://localhost:5173', { waitUntil: 'networkidle' });

    console.log('Waiting for app to load...');
    await page.waitForFunction(() => !!window.useStore);

    console.log('Mocking State...');
    await page.evaluate(() => {
      // Mock bubbles
      window.useStore.getState().setPipelineStatus('completed');
      window.useStore.getState().setPipelineProgress(100);
      window.useStore.getState().setIsProcessing(false);
      window.useStore.getState().setCurrentFile(new File([''], 'base.jpg', { type: 'image/jpeg' }));
      
      const bubbles = [
        { id: 'b1', type: 'speech', bbox: { x0: 50, y0: 50, x1: 200, y1: 150 }, originalText: 'Hello World!' },
        { id: 'b2', type: 'thought', bbox: { x0: 250, y0: 50, x1: 400, y1: 150 }, originalText: 'This should render correctly now.' }
      ];
      window.useStore.getState().setBubbles(bubbles);
    });

    // Wait for react-window to render
    await page.waitForTimeout(1000);

    // Expand the first row to show editors
    await page.evaluate(() => {
      window.useStore.getState().setSelectedBubbleId('b1');
    });

    await page.waitForTimeout(500);

    // Capture screenshot
    const screenshotPath = path.join(artifactsDir, 'restored_bubble_review.png');
    await page.screenshot({ path: screenshotPath, fullPage: true });
    console.log('Screenshot saved to:', screenshotPath);

    // Also trace DOM measurements
    console.log('Testing click selection...');
    const bubble1 = await page.$('.react-bubble-overlay');
    if (bubble1) {
      await bubble1.click();
      await page.waitForTimeout(500);
      
      console.log('Testing drag...');
      const boundingBox = await bubble1.boundingBox();
      
      await page.mouse.move(boundingBox.x + 10, boundingBox.y + 10);
      await page.mouse.down();
      await page.mouse.move(boundingBox.x + 100, boundingBox.y + 100, { steps: 10 });
      await page.mouse.up();
      await page.waitForTimeout(500);
      
      console.log('Testing resize...');
      const resizeHandle = await page.$('.react-bubble-overlay > div[style*="cursor: nwse-resize"]');
      if (resizeHandle) {
        const handleBox = await resizeHandle.boundingBox();
        await page.mouse.move(handleBox.x + 2, handleBox.y + 2);
        await page.mouse.down();
        await page.mouse.move(handleBox.x + 50, handleBox.y + 50, { steps: 10 });
        await page.mouse.up();
      } else {
        console.log('[BROWSER] ERROR: Resize handle not found');
      }
      
      await page.waitForTimeout(1000);
    } else {
      console.log('[BROWSER] ERROR: Bubble not found');
    }

    const listVisible = await page.evaluate(() => {
      const rows = document.querySelectorAll('[id^="review-row-"]');
      const wrapper = document.getElementById('region-review-list-wrapper');
      const rect = wrapper ? wrapper.getBoundingClientRect() : null;
      
      return { 
        rowCount: rows.length, 
        wrapperExists: !!wrapper,
        wrapperHeight: rect ? rect.height : 0,
        wrapperWidth: rect ? rect.width : 0,
        wrapperHtml: wrapper ? wrapper.innerHTML.substring(0, 500) : ''
      };
    });
    console.log(`RegionReviewList Stats: ${listVisible.rowCount} rows. Wrapper: ${listVisible.wrapperWidth}x${listVisible.wrapperHeight}`);
    console.log(`Wrapper HTML: ${listVisible.wrapperHtml}`);

  } catch (err) {
    console.error('Capture failed:', err);
  } finally {
    await browser.close();
  }
}

capture();
