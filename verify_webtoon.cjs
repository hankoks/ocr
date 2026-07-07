const puppeteer = require('puppeteer');
const fs = require('fs');

(async () => {
  const browser = await puppeteer.launch();
  const page = await browser.newPage();
  
  await page.goto('http://localhost:5173/login');
  
  // Login
  await page.type('input[placeholder="Username"]', 'admin');
  await page.type('input[placeholder="Password"]', 'admin123');
  await page.click('button[type="submit"]');
  
  // Wait for dashboard to load
  await page.waitForSelector('.project-card');
  await page.click('.project-card'); // Click first project
  
  // Wait for workspace to load
  await page.waitForSelector('.webtoon-viewer-container');
  
  // Switch to Webtoon Strip Mode
  const webtoonToggleBtn = await page.$('button[title="Webtoon Strip Mode"]');
  if (webtoonToggleBtn) {
    await webtoonToggleBtn.click();
    console.log('Clicked Webtoon Strip Mode toggle');
  } else {
    console.error('Could not find Webtoon Strip Mode toggle');
  }
  
  // Wait a bit for images to render
  await new Promise(r => setTimeout(r, 2000));
  
  // Capture screenshot
  await page.screenshot({ path: 'c:/Users/ELITE/Desktop/ocr/webtoon_mode_verify.png', fullPage: true });
  console.log('Screenshot saved to webtoon_mode_verify.png');
  
  await browser.close();
})();
