const { chromium } = require('playwright');
const path = require('path');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  const page = await context.newPage();

  page.on('console', msg => {
    const text = msg.text();
    if (text.includes('[TRACE]') || text.includes('[Phase 4')) {
      console.log(`[Browser] ${text}`);
    }
  });

  page.on('request', req => {
    if (req.url().includes('/api/translate')) {
      console.log(`[Network] POST ${req.url()}`);
    }
  });

  page.on('response', async res => {
    if (res.url().includes('/api/translate')) {
      console.log(`[Network] RESPONSE ${res.status()}`);
      try {
        const body = await res.text();
        console.log(`[Network] DATA ${body.substring(0, 100)}...`);
      } catch (e) { }
    }
  });

  await page.goto('http://localhost:5173');
  
  // Set up mock data
  await page.evaluate(() => {
    const blob = new Blob([''], { type: 'image/jpeg' });
    window.useStore.getState().setCurrentFile(blob);
    window.useStore.getState().setBubbles([
      { id: 1712039234023, originalText: '테스트 문자열', translatedText: '', reviewed: true, skipTranslation: false }
    ]);
  });
  
  console.log("Clicking Translate button...");
  await page.click('button:has-text("A文 Translate")');
  
  // Wait for network response and state update
  await page.waitForTimeout(5000);
  
  const finalBubbles = await page.evaluate(() => window.useStore.getState().bubbles);
  console.log("\n--- Verification ---");
  console.log(`Final Bubble Translated Text: "${finalBubbles[0].translatedText}"`);
  
  const btnText = await page.evaluate(() => document.querySelector('button.btn-ghost').innerText);
  console.log(`Button Text: "${btnText}"`);

  await browser.close();
})();
