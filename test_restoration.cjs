const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

async function testRestoration() {
  console.log('--- OCR PIPELINE RESTORATION TEST ---');
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 }
  });
  const page = await context.newPage();

  let detectorJson = null;
  let bubbleCount = 0;

  // Capture console logs to find our specific pipeline prints
  page.on('console', async msg => {
    const text = msg.text();
    console.log('[BROWSER]', text);
  });

  try {
    await page.goto('http://localhost:5173', { waitUntil: 'networkidle' });
    console.log('[+] App loaded.');

    const fileInput = await page.$('input[type="file"]');
    const dummyPath = path.resolve(__dirname, 'tests', 'fixtures', 'base.jpg');
    
    console.log('[+] Uploading base.jpg...');
    await fileInput.setInputFiles(dummyPath);
    await page.waitForTimeout(2000); // wait for image to load

    // The Run OCR button is in the floating toolbar
    // Let's find the button containing "Run OCR" or similar
    console.log('[+] Clicking Run OCR...');
    
    // Evaluate in page to click the button and wait for store to finish
    await page.evaluate(() => {
      window.useStore.getState().setOcrConfig({ source: 'grok', mode: 'auto' });
      return new Promise(resolve => {
        // Intercept pipeline completion
        const unsubscribe = window.useStore.subscribe((state, prevState) => {
          if (prevState.isProcessing && !state.isProcessing && state.bubbles.length > 0) {
            unsubscribe();
            resolve(state.bubbles);
          }
        });
        
        // Find Run OCR button
        const buttons = Array.from(document.querySelectorAll('button'));
        const runOcrBtn = buttons.find(b => b.textContent.includes('Run OCR') || b.title === 'Run OCR' || b.innerHTML.includes('Scan'));
        if (runOcrBtn) {
          runOcrBtn.click();
        } else {
          // fallback if FloatingToolbar uses icon only
          // Just call the store function directly to simulate click
          if (window.useStore.getState().useLegacyEngine) {
            window.useStore.getState().legacyActions.runOcr();
          } else {
            window.useStore.getState().runOcrPipeline();
          }
        }
      });
    });

    console.log('[+] OCR complete. Waiting for DOM to settle...');
    await page.waitForTimeout(1000);

    // Get bubbles from Zustand
    const bubbles = await page.evaluate(() => window.useStore.getState().bubbles);
    bubbleCount = bubbles.length;

    // Take screenshot
    const screenshotPath = path.resolve(__dirname, 'restoration_proof.jpg');
    await page.screenshot({ path: screenshotPath, fullPage: false });
    console.log(`[+] Saved screenshot to ${screenshotPath}`);

    // Save JSON output
    const jsonPath = path.resolve(__dirname, 'restored_bubbles.json');
    fs.writeFileSync(jsonPath, JSON.stringify(bubbles, null, 2));
    console.log(`[+] Saved restored bubbles to ${jsonPath}`);
    
    console.log(`\n=== RESULTS ===`);
    console.log(`Bubble Count: ${bubbleCount}`);
    
  } catch (err) {
    console.error('Test failed:', err);
  } finally {
    await browser.close();
  }
}

testRestoration();
