const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const page = await context.newPage();
  page.setDefaultTimeout(300000);
  page.setDefaultNavigationTimeout(300000);

  page.on('console', msg => console.log('BROWSER LOG:', msg.text()));
  page.on('pageerror', err => console.log('BROWSER ERROR:', err.message));

  console.log('Navigating to app...');
  await page.goto('http://localhost:5173');

  console.log('Uploading test image...');
  // The input is visually hidden but we can set the files directly
  const fileInput = await page.locator('input[type="file"]').first();
  await fileInput.setInputFiles('C:\\Users\\ELITE\\Downloads\\01 (4).jpg');

  console.log('Waiting for image to load...');
  await page.waitForSelector('img[alt="Webtoon"]', { state: 'visible', timeout: 10000 });
  await page.waitForTimeout(1000); // Let image scale settle

  // Intercept translation API to mock backend response and avoid 'Out of credits' 502 errors
  page.on('request', request => console.log('>>', request.method(), request.url()));
  await page.route(/\/api\/(translate\/batch|ollama\/status)/, async route => {
    const request = route.request();
    console.log('Intercepted translation request:', request.method(), request.url());
    
    const headers = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type'
    };

    if (request.method() === 'OPTIONS') {
      await route.fulfill({ status: 200, headers });
      return;
    }

    if (request.url().includes('/api/ollama/status')) {
      await route.fulfill({
        status: 200,
        headers,
        contentType: 'application/json',
        body: JSON.stringify({ running: true, models: ["llama3.2", "llama3:latest", "llama3"] })
      });
      return;
    }

    if (request.url().includes('/api/grok/status') || request.url().includes('/api/openrouter/status')) {
      await route.fulfill({
        status: 200,
        headers,
        contentType: 'application/json',
        body: JSON.stringify({ configured: true, valid: true })
      });
      return;
    }

    const postData = JSON.parse(request.postData() || '{}');
    const mockTranslations = [];
    if (postData.prompt) {
      // Extract IDs from prompt (e.g., "[ID: 123456789]")
      const idMatches = [...postData.prompt.matchAll(/\[ID:\s*(\d+)\]/g)];
      idMatches.forEach((match, idx) => {
        mockTranslations.push({ id: match[1], translation: `Mocked E2E Translation ${idx + 1}` });
      });
    }
    await route.fulfill({
      status: 200,
      headers,
      contentType: 'application/json',
      body: JSON.stringify({ translatedText: JSON.stringify({ translations: mockTranslations }) })
    });
  });

  console.log('Triggering OCR...');
  await page.locator('button:has-text("👁 OCR")').click();
  
  console.log('Waiting for OCR to finish (this may take 1-2 minutes)...');
  await page.waitForFunction(() => {
    return window.useStore && window.useStore.getState().bubbles.length > 0;
  }, { timeout: 300000 });

  await page.waitForTimeout(2000); // Give DOM a moment to render bubbles

  console.log('Triggering Translation...');
  await page.locator('button:has-text("A文 Translate")').click();

  // Wait for translation to finish by checking if the review cards have the mocked translation text
  console.log('Waiting for translation to finish...');
  await page.waitForFunction(() => {
    return Array.from(document.querySelectorAll('.bubble-review-card textarea'))
      .some(t => t.value.includes('Mocked E2E Translation'));
  }, { timeout: 300000 });

  console.log('Triggering Export...');
  await page.locator('button:has-text("💾 Export")').click();

  await page.waitForTimeout(2000); // Give export modal a moment

  // 1. Sidebar expanded & 5. Full workspace view
  console.log('Capturing: Sidebar Expanded / Full Workspace');
  await page.screenshot({ path: 'C:\\Users\\ELITE\\.gemini\\antigravity-ide\\brain\\1dc5a2f4-94d6-4e75-b8e9-a58320ed6fef\\sidebar_expanded.png' });

  // 2. Sidebar collapsed
  console.log('Capturing: Sidebar Collapsed');
  await page.locator('button:has-text("Collapse Sidebar")').click();
  await page.waitForTimeout(500); // wait for transition
  await page.screenshot({ path: 'C:\\Users\\ELITE\\.gemini\\antigravity-ide\\brain\\1dc5a2f4-94d6-4e75-b8e9-a58320ed6fef\\sidebar_collapsed.png' });
  
  // Expand it back
  await page.locator('button:has-text("Expand")').click();
  await page.waitForTimeout(500);

  // 3. Bubble Navigation
  console.log('Capturing: Bubble Navigation');
  // Press Right Arrow twice
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(300);
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(500); // wait for zoomToElement animation
  await page.screenshot({ path: 'C:\\Users\\ELITE\\.gemini\\antigravity-ide\\brain\\1dc5a2f4-94d6-4e75-b8e9-a58320ed6fef\\bubble_navigation.png' });

  // 4. Minimap
  console.log('Capturing: Minimap');
  // Zoom out slightly to show Minimap clearly
  await page.keyboard.press('r'); // reset zoom
  await page.waitForTimeout(500);
  // Hover or click minimap to ensure it's visible, but it should be visible by default
  await page.screenshot({ path: 'C:\\Users\\ELITE\\.gemini\\antigravity-ide\\brain\\1dc5a2f4-94d6-4e75-b8e9-a58320ed6fef\\minimap.png' });

  await browser.close();
  console.log('Screenshots captured successfully.');
})();
