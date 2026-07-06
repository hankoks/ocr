const fs = require('fs');
const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const imageBuf = fs.readFileSync('C:/Users/ELITE/Desktop/ocr/tests/fixtures/base.jpg');
  const base64Image = 'data:image/jpeg;base64,' + imageBuf.toString('base64');
  await page.setContent(`<img id='bg' src='${base64Image}'>`);
  const dims = await page.evaluate(() => {
    const img = document.getElementById('bg');
    return { width: img.naturalWidth, height: img.naturalHeight };
  });
  console.log('Dimensions:', dims);
  await browser.close();
})();
