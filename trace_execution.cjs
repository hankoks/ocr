const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

async function traceExecution() {
  console.log('--- OCR TRACE TEST ---');
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();

  page.on('console', async msg => {
    const text = msg.text();
    if (text.includes('[RUNTIME TRACE]') || text.includes('LensOCR') || text.includes('GrokOCR')) {
      console.log(`[BROWSER] ${text}`);
    }
  });

  try {
    await page.goto('http://localhost:5173', { waitUntil: 'networkidle' });
    console.log('[+] App loaded.');

    const fileInput = await page.$('input[type="file"]');
    const dummyPath = path.resolve(__dirname, 'tests', 'fixtures', 'base.jpg');
    
    console.log('[+] Uploading base.jpg...');
    await fileInput.setInputFiles(dummyPath);
    await page.waitForTimeout(2000); // wait for image to load

    console.log('[+] Clicking Run OCR...');
    
    await page.evaluate(() => {
      return new Promise(resolve => {
        // Intercept when bubbles are created (the end of the pipeline)
        const unsubscribe = window.useStore.subscribe((state, prevState) => {
          if (prevState.isProcessing && !state.isProcessing && state.bubbles.length > 0) {
            unsubscribe();
            resolve();
          }
        });
        
        // Find Run OCR button
        const buttons = Array.from(document.querySelectorAll('button'));
        const runOcrBtn = buttons.find(b => b.textContent.includes('Run OCR') || b.title === 'Run OCR');
        if (runOcrBtn) {
          runOcrBtn.click();
        }
      });
    });

    console.log('[+] OCR complete. Waiting for DOM to settle...');
    await page.waitForTimeout(1000);

  } catch (err) {
    console.error('Test failed:', err);
  } finally {
    await browser.close();
  }
}

traceExecution();
