const { chromium } = require('playwright');
const path = require('path');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  const page = await context.newPage();

  page.on('console', msg => console.log(`[Browser Console] ${msg.type()}: ${msg.text()}`));

  page.on('request', req => {
    if (req.url().includes('/api/')) {
      console.log(`[Network Req] ${req.method()} ${req.url()}`);
      if (req.postData()) {
        console.log(`[Network Req Body] ${req.postData()}`);
      }
    }
  });

  page.on('response', async res => {
    if (res.url().includes('/api/')) {
      console.log(`[Network Res] ${res.status()} ${res.url()}`);
      try {
        const body = await res.text();
        console.log(`[Network Res Body] ${body}`);
      } catch (e) {
        console.log(`[Network Res Body Error] Could not read body`);
      }
    }
  });

  await page.goto('http://localhost:5173');
  
  // Set up mock data
  await page.evaluate(() => {
    window.useStore.getState().setCurrentFile('dummy.jpg');
    window.useStore.getState().setBubbles([
      { id: 1712039234023, originalText: '테스트 문자열', translatedText: '', reviewed: true, skipTranslation: false }
    ]);
  });
  
  console.log("Clicking Translate button...");
  await page.click('button:has-text("A文 Translate")');
  
  // Wait for 5 seconds to let the pipeline run
  await page.waitForTimeout(5000);
  
  const finalBubbles = await page.evaluate(() => window.useStore.getState().bubbles);
  console.log("\nFinal Bubbles State:");
  console.log(JSON.stringify(finalBubbles, null, 2));

  await browser.close();
})();
