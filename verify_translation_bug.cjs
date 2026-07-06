const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  const page = await context.newPage();

  console.log("Starting verification...");

  // Listen for console logs
  page.on('console', msg => {
    if (msg.text().includes('[Diagnostic]')) {
      console.log(msg.text());
    }
  });

  // Listen for network requests
  let batchRequestSent = false;
  page.on('request', request => {
    if (request.url().includes('/api/translate/batch')) {
      batchRequestSent = true;
      console.log(`[Network] Request intercepted: ${request.url()}`);
    }
  });

  // Listen for Toasts (we can check the DOM or just listen for the text if it's logged, but we'll check the DOM)
  
  await page.goto('http://localhost:5173');
  await page.waitForTimeout(1000);

  // Setup bubbles exactly as they would be after OCR + manual review
  await page.evaluate(() => {
    window.useStore.getState().setCurrentFile('dummy.jpg');
    window.useStore.getState().setBubbles([
      { id: 'b1', originalText: 'Hello world', translatedText: '', reviewed: true, skipTranslation: false },
      { id: 'b2', originalText: 'Another bubble', translatedText: '', reviewed: true, skipTranslation: false }
    ]);
  });

  console.log("\n--- Triggering Translate Pipeline ---");
  // Execute the pipeline directly
  await page.evaluate(() => {
    window.useStore.getState().runTranslationPipeline('grok');
  });

  // Wait to see what happens
  await page.waitForTimeout(500);

  // Check for the toast
  const toastText = await page.evaluate(() => {
    const toast = document.querySelector('.Toastify__toast-body');
    return toast ? toast.textContent : null;
  });

  console.log(`\nToast triggered: "${toastText}"`);
  console.log(`Network request sent to /api/translate/batch? ${batchRequestSent}`);

  // Wait extra time for the network request to finish and state to update
  await page.waitForTimeout(5000);
  
  const finalBubbles = await page.evaluate(() => window.useStore.getState().bubbles);
  console.log("\nFinal Bubbles State:");
  console.log(JSON.stringify(finalBubbles, null, 2));

  await browser.close();
})();
