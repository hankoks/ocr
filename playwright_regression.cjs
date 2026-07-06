const { chromium } = require('playwright');
const path = require('path');

async function runRegression() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  const page = await context.newPage();
  
  const artifactsDir = 'C:\\Users\\ELITE\\.gemini\\antigravity-ide\\brain\\1dc5a2f4-94d6-4e75-b8e9-a58320ed6fef';

  try {
    let hasConsoleErrors = false;
    page.on('console', msg => {
      if (msg.type() === 'error' && !msg.text().includes('Failed to fetch fonts')) {
        console.error(`[NEW BROWSER ERROR] ${msg.text()}`);
        hasConsoleErrors = true;
      }
    });

    await page.goto('http://localhost:5173', { waitUntil: 'networkidle' });

    // 1. Upload Test
    const fileInput = await page.$('input[type="file"]');
    const dummyPath = path.resolve(__dirname, 'crop_3.jpg');
    await fileInput.setInputFiles(dummyPath);
    await page.waitForTimeout(1000); 

    // Trigger Mock OCR for visually capturing the final layout states
    await page.evaluate(() => {
      window.useStore.getState().setPipelineStatus('ocr');
      window.useStore.getState().setPipelineProgress(50);
      window.useStore.getState().setBubbles([
        { id: 'b1', type: 'speech', bbox: { x0: 50, y0: 50, x1: 200, y1: 150 }, originalText: 'Regression test complete!' },
        { id: 'b2', type: 'sfx', bbox: { x0: 250, y0: 300, x1: 400, y1: 450 }, originalText: 'BOOM' }
      ]);
    });
    
    await page.waitForTimeout(1000); 
    
    // Save final screenshot
    await page.screenshot({ path: path.join(artifactsDir, 'phase_3_final_layout.png'), fullPage: true });
    console.log('[+] Saved phase_3_final_layout.png');

    if (hasConsoleErrors) {
      console.error('[-] Regression Test failed: Unexpected console errors detected.');
    } else {
      console.log('[+] Regression Test Passed: No new console errors.');
    }

  } catch (err) {
    console.error('Script failed:', err);
  } finally {
    await browser.close();
  }
}

runRegression();
