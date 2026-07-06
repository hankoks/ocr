const { chromium } = require('playwright');
const path = require('path');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  const page = await context.newPage();
  
  page.on('console', msg => {
    if (msg.type() === 'error' || msg.type() === 'warning') {
      console.log(`[${msg.type().toUpperCase()}] ${msg.text()}`);
    } else {
      console.log(`[LOG] ${msg.text()}`);
    }
  });
  
  page.on('pageerror', err => {
    console.log(`[PAGE_ERROR] ${err.message}`);
  });

  await page.goto('http://localhost:5173');
  
  // Wait for the app to load
  await page.waitForSelector('#react-root', { timeout: 10000 });
  
  // Upload
  const fileInput = await page.locator('input[type="file"]').first();
  await fileInput.setInputFiles('C:\\Users\\ELITE\\Downloads\\01 (4).jpg', { force: true });
  
  // Wait for the preview
  await page.waitForSelector('img[alt="Webtoon"]', { state: 'visible', timeout: 10000 });
  await page.waitForTimeout(1000);
  
  // Trigger OCR
  console.log('--- TRIGGERING OCR ---');
  await page.locator('button:has-text("👁 OCR")').click();
  
  // Wait for OCR summary (signals completion) or timeout after 3 minutes
  const startTime = Date.now();
  const maxWait = 180000; // 3 minutes
  
  while (Date.now() - startTime < maxWait) {
    // Check if bubbles were created in Zustand store
    const bubbleCount = await page.evaluate(() => {
      try {
        return window.useStore?.getState()?.bubbles?.length || 0;
      } catch { return -1; }
    });
    
    if (bubbleCount > 0) {
      console.log(`\n=== OCR COMPLETE: ${bubbleCount} bubbles in Zustand store ===`);
      
      // Get bubble details
      const bubbleDetails = await page.evaluate(() => {
        const state = window.useStore.getState();
        return state.bubbles.map((b, i) => ({
          id: b.id,
          index: i,
          originalText: (b.originalText || '').substring(0, 80),
          hasTranslation: !!b.translatedText,
          ocrStatus: b.ocrStatus,
          needsReview: b.needsReview,
          bbox: b.bbox
        }));
      });
      
      console.log('\n=== BUBBLE DETAILS ===');
      console.log(JSON.stringify(bubbleDetails, null, 2));
      
      // Check if RegionReviewList rendered
      const reviewRows = await page.locator('[id^="review-row-"]').count();
      console.log(`\n=== UI VERIFICATION: ${reviewRows} review rows rendered ===`);
      
      // Take screenshot
      await page.screenshot({ path: 'ocr_complete.png', fullPage: false });
      console.log('Screenshot saved: ocr_complete.png');
      break;
    }
    
    await page.waitForTimeout(5000);
    const elapsed = Math.round((Date.now() - startTime) / 1000);
    console.log(`[POLL] ${elapsed}s elapsed, bubbles in store: ${bubbleCount}`);
  }
  
  if (Date.now() - startTime >= maxWait) {
    console.log('=== TIMEOUT: OCR did not complete within 3 minutes ===');
    await page.screenshot({ path: 'ocr_timeout.png', fullPage: false });
  }
  
  await browser.close();
})();
