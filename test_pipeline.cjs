const { chromium } = require('playwright');
const assert = require('assert');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  const page = await context.newPage();
  
  try {
    console.log('Navigating to app...');
    await page.goto('http://localhost:5173/');
    await page.waitForLoadState('networkidle');

    console.log('Setting up mock project and file...');
    await page.evaluate(async () => {
      const store = window.useStore.getState();
      
      const base64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
      const res = await fetch(`data:image/png;base64,${base64}`);
      const blob = await res.blob();
      const file = new File([blob], 'test.png', { type: 'image/png' });

      store.setCurrentFile(file);
      store.setCurrentProjectId('mock_project');
      store.setCurrentPageId('mock_page');
    });

    console.log('--- CANCEL TEST ---');
    await page.route('http://127.0.0.1:3001/api/detect-bubbles', async (route) => {
      // Hang the request so we can cancel it
    });

    await page.evaluate(() => {
      window.useStore.getState().legacyActions.runOcr();
    });
    
    await page.waitForTimeout(500);

    const stateRunning = await page.evaluate(() => window.useStore.getState());
    
    await page.evaluate((jobId) => {
      window.useStore.getState().cancelPipelineJob(jobId);
    }, stateRunning.pipelineActiveJobId);

    await page.waitForTimeout(1000);
    
    await page.unroute('http://127.0.0.1:3001/api/detect-bubbles');

    console.log('--- FAILURE TEST ---');
    await page.route('http://127.0.0.1:3001/api/detect-bubbles', async (route) => {
      await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'Forced Failure' }) });
    });

    await page.evaluate(() => {
      window.useStore.getState().legacyActions.runOcr();
    });

    await page.waitForTimeout(1000);

    const stateFailed = await page.evaluate(() => window.useStore.getState());
    const failedJob = stateFailed.pipelineJobs[stateFailed.pipelineJobs.length - 1];
    assert.strictEqual(failedJob.status, 'failed', 'Job should be marked failed');

    console.log('--- RETRY TEST ---');
    await page.evaluate((jobId) => {
      window.useStore.getState().retryPipelineJob(jobId);
    }, failedJob.id);

    await page.waitForTimeout(1000);

    const stateRetry = await page.evaluate(() => window.useStore.getState());
    const retryJob = stateRetry.pipelineJobs[stateRetry.pipelineJobs.length - 1];
    
    console.log('Retry Job ID:', retryJob.id, 'Parent Job ID:', retryJob.parentJobId);
    assert.notStrictEqual(retryJob.id, failedJob.id, 'Retry job should have a new ID');
    assert.strictEqual(retryJob.parentJobId, failedJob.id, 'Retry job should have parentJobId set correctly');

    console.log('SUCCESS: All tests passed.');

  } catch (err) {
    console.error('Test Failed:', err);
  } finally {
    await browser.close();
  }
})();
