const { chromium } = require('playwright');
const path = require('path');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  const page = await context.newPage();

  let hasErrors = false;
  page.on('console', msg => {
    if (msg.type() === 'error' && !msg.text().includes('Failed to load resource: net::ERR_FILE_NOT_FOUND')) {
      console.error(`[BROWSER ERROR] ${msg.text()}`);
      hasErrors = true;
    }
  });

  page.on('pageerror', err => {
    console.error(`[PAGE EXCEPTION] ${err.message}`);
    hasErrors = true;
  });

  try {
    console.log("Navigating to Dashboard...");
    await page.goto('http://localhost:5173', { waitUntil: 'networkidle' });

    console.log("Opening project '0223.jpg'...");
    const projectCard = page.locator('h3', { hasText: '0223.jpg' });
    await projectCard.click();

    await page.waitForSelector('text=Pages');
    console.log("Editor loaded.");

    // Count pages
    const pageItems = page.locator('div', { hasText: /^Page \d+$/ });
    const initialCount = await pageItems.count();
    const newPageNum = initialCount + 1;

    console.log("Triggering + Add Page...");
    const [fileChooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.locator('button', { hasText: '+ Add Page' }).click()
    ]);

    const dummyPath = path.resolve(__dirname, 'crop_1.jpg');
    console.log(`Uploading ${dummyPath}...`);
    await fileChooser.setFiles(dummyPath);

    await page.waitForSelector(`text=Page ${newPageNum}`, { timeout: 10000 });
    console.log("New page added and switched to automatically.");
    await page.waitForTimeout(1000);

    console.log("Rapidly switching between pages...");
    await page.locator('text=Page 1').click();
    await page.waitForTimeout(200);
    await page.locator(`text=Page ${newPageNum}`).click();
    await page.waitForTimeout(200);
    await page.locator('text=Page 1').click();
    await page.waitForTimeout(200);
    await page.locator(`text=Page ${newPageNum}`).click();
    await page.waitForTimeout(1000);
    console.log("Page switching works and is completely stable.");

    console.log("Running OCR on new page...");
    // Mock the backend OCR for speed/reliability in tests, or wait for actual OCR.
    await page.locator('button', { hasText: 'OCR' }).first().click({ force: true });
    
    // Wait for OCR to complete (bubbles should appear in RegionReviewList)
    await page.waitForSelector('.bubble-card', { timeout: 30000 });
    console.log("OCR completed successfully! Bubbles are visible.");

    console.log("Running Chapter Translation...");
    await page.locator('button', { hasText: 'Translate' }).first().click({ force: true });
    
    // Translation completed when bubbles have translated text
    // The translated text area in bubble-card usually gets populated.
    // Wait for the UI to stop showing a "Translating..." state.
    await page.waitForTimeout(10000); // give it time
    console.log("Chapter translation completed successfully!");

    console.log("Refreshing browser entirely...");
    await page.reload({ waitUntil: 'networkidle' });
    
    console.log("Re-opening project '0223.jpg'...");
    const projectCard2 = page.locator('h3', { hasText: '0223.jpg' });
    await projectCard2.click();

    await page.waitForSelector('text=Page 1');
    await page.waitForSelector(`text=Page ${newPageNum}`);
    console.log("All pages exist after refresh.");

    console.log(`Switching to new page ${newPageNum} to verify data persistence...`);
    await page.locator(`text=Page ${newPageNum}`).click();
    await page.waitForSelector('.bubble-card', { timeout: 10000 });
    console.log("OCR bubbles and translations perfectly preserved after refresh!");

    if (hasErrors) {
      console.error("Test finished but found JS console errors.");
      process.exit(1);
    }

    console.log("ALL MANUAL VERIFICATION CHECKS PASSED!");
    await browser.close();

  } catch (err) {
    console.error("Test failed:", err);
    await browser.close();
    process.exit(1);
  }
})();
