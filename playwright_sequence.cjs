const { chromium } = require('playwright');
const path = require('path');

async function runTests() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  const page = await context.newPage();
  
  const artifactsDir = 'C:\\Users\\ELITE\\.gemini\\antigravity-ide\\brain\\1dc5a2f4-94d6-4e75-b8e9-a58320ed6fef';

  try {
    await page.goto('http://localhost:5173', { waitUntil: 'networkidle' });

    // 1. Upload
    const fileInput = await page.$('input[type="file"]');
    const dummyPath = path.resolve(__dirname, 'crop_3.jpg'); // a tall image
    await fileInput.setInputFiles(dummyPath);
    await page.waitForTimeout(1000); // let UI settle
    
    await page.screenshot({ path: path.join(artifactsDir, 'seq_1_upload.png'), fullPage: true });
    console.log('[+] Saved seq_1_upload.png');

    // 2. Zoom & Pan
    const zoomInBtn = await page.$('.viewer-controls button:has-text("+")');
    if (zoomInBtn) {
      await zoomInBtn.click();
      await zoomInBtn.click();
      await zoomInBtn.click();
      await page.waitForTimeout(500); // wait for zoom animation
    }
    
    await page.screenshot({ path: path.join(artifactsDir, 'seq_2_zoomed.png'), fullPage: true });
    console.log('[+] Saved seq_2_zoomed.png');

    // 3. Trigger Mock OCR & Progress Update
    // We inject state because we don't want to rely on the backend actually finishing Grok OCR.
    await page.evaluate(() => {
      window.useStore.getState().setPipelineStatus('detecting');
      window.useStore.getState().setPipelineProgress(45);
      window.useStore.getState().setBubbles([
        { id: 'b1', type: 'speech', bbox: { x0: 50, y0: 50, x1: 200, y1: 150 }, originalText: 'Wow, the viewer is still here!' },
        { id: 'b2', type: 'narration', bbox: { x0: 250, y0: 300, x1: 400, y1: 450 }, originalText: 'State persistence works flawlessly.' }
      ]);
    });
    
    await page.waitForTimeout(1000); // let UI settle
    
    await page.screenshot({ path: path.join(artifactsDir, 'seq_3_ocr_progress.png'), fullPage: true });
    console.log('[+] Saved seq_3_ocr_progress.png');

  } catch (err) {
    console.error('Script failed:', err);
  } finally {
    await browser.close();
  }
}

runTests();
