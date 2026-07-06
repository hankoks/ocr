const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  
  await page.goto('http://localhost:5173', { waitUntil: 'networkidle' });
  
  // Try to find ANY file input and use it
  const fileInputs = await page.locator('input[type="file"]').all();
  if (fileInputs.length > 0) {
    // Just force the file into the first one
    await fileInputs[0].setInputFiles('C:/Users/ELITE/Desktop/ocr/tests/fixtures/base.jpg', { force: true });
  } else {
    console.log("No file inputs found");
  }

  // Wait for #btn-run-ocr
  try {
    await page.waitForSelector('#btn-run-ocr', { state: 'visible', timeout: 5000 });
    await page.click('#btn-run-ocr');
    await page.waitForSelector('.bubble-textarea-item', { timeout: 30000 });
  } catch (e) {
    console.log("Timeout waiting for run-ocr button or bubbles");
  }
  
  await new Promise(r => setTimeout(r, 2000));
  await page.screenshot({ path: 'C:/Users/ELITE/.gemini/antigravity-ide/brain/1dc5a2f4-94d6-4e75-b8e9-a58320ed6fef/badge_screenshot.png', fullPage: true });
  
  await browser.close();
})();
