const { chromium } = require('playwright');
const path = require('path');

async function verify() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  const page = await context.newPage();

  page.on('console', msg => {
    if (msg.type() === 'error') {
      console.log(`[BROWSER ERROR] ${msg.text()}`);
    } else if (msg.text().includes('[RUNTIME TRACE]') || msg.text().includes('[GrokOCR]') || msg.text().includes('[LensOCR]') || msg.text().includes('[PIPELINE')) {
      console.log(`[BROWSER] ${msg.text()}`);
    }
  });

  try {
    await page.goto('http://localhost:5173', { waitUntil: 'networkidle' });

    // Upload Test image
    const fileInput = await page.$('input[type="file"]');
    const dummyPath = path.resolve(__dirname, 'tests/fixtures/base.jpg');
    await fileInput.setInputFiles(dummyPath);
    await page.waitForTimeout(500); 

    console.log('Mocking Grok API...');
    await page.evaluate(() => {
      window.checkGrokStatus = async () => ({ ok: true });
      const originalFetch = window.fetch;
      window.fetch = async (url, options) => {
        if (url.includes('/api/detect-bubbles')) {
          return {
            ok: true,
            json: async () => ({
              regions: [
                { id: 'b1', type: 'speech', text: 'Success!', x0: 50, y0: 50, x1: 200, y1: 150 }
              ]
            })
          };
        }
        return originalFetch(url, options);
      };
    });

    console.log('Clicking Run OCR...');
    await page.waitForFunction(() => !!window.useStore);
    await page.evaluate(() => {
      window.useStore.getState().legacyActions.runOcr();
    });

    console.log('Waiting for OCR to finish (this might take 10-20 seconds depending on GrokVision mock)...');
    
    // We will poll Zustand until it's completed or timeout
    await page.waitForFunction(() => {
      const status = window.useStore.getState().pipelineStatus;
      return status === 'completed' || status === 'error';
    }, { timeout: 30000 });

    const state = await page.evaluate(() => {
      const s = window.useStore.getState();
      return {
        pipelineStatus: s.pipelineStatus,
        isProcessing: s.isProcessing,
        pipelineProgress: s.pipelineProgress,
        bubblesCount: s.bubbles.length,
        hasCurrentFile: !!s.currentFile
      };
    });

    console.log('\n--- ZUSTAND FINAL STATE ---');
    console.log(`pipelineStatus: ${state.pipelineStatus}`);
    console.log(`isProcessing: ${state.isProcessing}`);
    console.log(`pipelineProgress: ${state.pipelineProgress}`);
    console.log(`bubblesCount: ${state.bubblesCount}`);
    console.log(`hasCurrentFile: ${state.hasCurrentFile}`);

    console.log('\n--- UI VERIFICATION ---');
    // Check if ProgressTracker is visible
    const progressVisible = await page.isVisible('.progress-tracker');
    console.log(`ProgressTracker visible: ${progressVisible}`);

    // Check if RegionReviewList is visible
    let listVisible = false;
    try {
      await page.waitForSelector('[id^="review-row-"]', { state: 'attached', timeout: 5000 });
      listVisible = true;
    } catch (e) {
      listVisible = false;
    }
    console.log(`RegionReviewList rendered: ${listVisible}`);

    // Click the first row to expand it
    await page.evaluate(() => {
      const firstRow = document.querySelector('[id^="review-row-"] > div');
      if (firstRow) firstRow.click();
    });
    await page.waitForTimeout(200);

    // Check if Bubble Review controls are visible
    const selectVisible = await page.evaluate(() => {
      const selects = document.querySelectorAll('select');
      const textareas = document.querySelectorAll('textarea');
      return { selects: selects.length, textareas: textareas.length };
    });
    console.log(`Bubble controls visible: ${selectVisible.selects > 0 && selectVisible.textareas > 0} (Selects: ${selectVisible.selects}, Textareas: ${selectVisible.textareas})`);

  } catch (err) {
    console.error('Verification failed:', err);
  } finally {
    await browser.close();
  }
}

verify();
