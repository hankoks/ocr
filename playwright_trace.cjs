const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  
  page.on('console', msg => {
    const text = msg.text();
    if (text.includes('[DISPLAY RESULTS]') || 
        text.includes('[CREATE BUBBLE]') || 
        text.includes('[REVIEW PANEL BUBBLE]')) {
      Promise.all(msg.args().map(arg => arg.jsonValue())).then(vals => {
        console.log(text);
        if (vals.length > 1) {
          console.log(JSON.stringify(vals[1], null, 2));
        }
      }).catch(()=>{});
    }
  });

  await page.goto('http://localhost:5173', { waitUntil: 'networkidle' });
  
  // Upload file using the correct input ID
  const fileInput = await page.locator('#file-input');
  await fileInput.setInputFiles('C:/Users/ELITE/Desktop/ocr/tests/fixtures/base.jpg');
  
  // Wait for the OCR button to appear and click it
  await page.waitForSelector('#btn-run-ocr', { state: 'visible' });
  await page.click('#btn-run-ocr');
  
  // Wait for the processing to finish (Review Text panel should appear)
  await page.waitForSelector('.bubble-textarea-item', { timeout: 30000 });
  
  // Wait a moment for React to render and logs to flush
  await new Promise(r => setTimeout(r, 2000));
  
  await browser.close();
})();
