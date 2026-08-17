const puppeteer = require('puppeteer'); 
(async () => { 
  const browser = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox'] }); 
  const page = await browser.newPage(); 
  await page.setContent('<div style="font-family: \'Comic Sans MS\', sans-serif; font-size: 50px;">Hello World</div>'); 
  await page.screenshot({path: 'test_font.png'}); 
  await browser.close(); 
})();
