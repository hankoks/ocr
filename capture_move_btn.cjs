const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  const page = await context.newPage();
  
  const artifactsDir = 'C:\\Users\\ELITE\\.gemini\\antigravity-ide\\brain\\e400ed83-8dba-4640-a10e-800d2cd4cc3e';

  try {
    console.log("Loading app...");
    await page.goto('http://localhost:5173', { waitUntil: 'networkidle' });

    // Inject state to show Review Text panel
    await page.evaluate(() => {
      window.useStore.getState().setPipelineStatus('ocr');
      window.useStore.getState().setPipelineProgress(100);
      window.useStore.getState().setBubbles([
        { id: 'b1', type: 'speech', bbox: { x0: 50, y0: 50, x1: 200, y1: 150 }, originalText: 'Dummy text', locked: false, reviewed: false }
      ]);
      window.useStore.getState().setPipelineStatus('idle');
    });
    
    await page.waitForTimeout(1000);

    // Make sure we are in React UI mode
    await page.evaluate(() => {
       window.useStore.getState().setUseLegacyEngine(false);
    });
    await page.waitForTimeout(500);

    // Take screenshot of the Review Text panel header
    const header = await page.locator('.step-header').nth(1); // Assuming 0 is Upload, 1 is Review Text
    if (await header.count() > 0) {
      await header.screenshot({ path: path.join(artifactsDir, 'review_panel_header.png') });
      console.log('Saved review_panel_header.png');
    }

    // Take full page screenshot
    await page.screenshot({ path: path.join(artifactsDir, 'full_ui_move_mode.png') });
    console.log('Saved full_ui_move_mode.png');

  } catch (err) {
    console.error('Error:', err);
  } finally {
    await browser.close();
  }
})();
