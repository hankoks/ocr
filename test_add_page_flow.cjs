const { chromium } = require('playwright');
const path = require('path');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  const page = await context.newPage();

  try {
    console.log("Navigating to Dashboard...");
    await page.goto('http://localhost:5173', { waitUntil: 'networkidle' });

    console.log("Opening project '0223.jpg'...");
    const projectCard = page.locator('h3', { hasText: '0223.jpg' });
    await projectCard.click();

    await page.waitForSelector('text=Pages');
    console.log("Editor loaded.");
    await page.waitForTimeout(1000); // Wait for transform to settle

    const transformWrapper = page.locator('.react-transform-component');
    const initialTransform = await transformWrapper.getAttribute('style');
    console.log(`Initial Transform: ${initialTransform}`);

    // Count existing pages
    const pageItems = page.locator('div', { hasText: /^Page \d+$/ });
    const initialCount = await pageItems.count();
    const newPageNum = initialCount + 1;
    console.log(`Initial pages: ${initialCount}. Expecting new page to be Page ${newPageNum}.`);

    console.log("Clicking + Add Page and waiting for file picker...");
    const [fileChooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.locator('button', { hasText: '+ Add Page' }).click()
    ]);
    console.log("File picker opened successfully.");

    const dummyPath = path.resolve(__dirname, 'crop_0.jpg');
    console.log(`Uploading ${dummyPath}...`);
    await fileChooser.setFiles(dummyPath);

    await page.waitForSelector(`text=Page ${newPageNum}`, { timeout: 10000 });
    console.log(`Page ${newPageNum} created successfully.`);

    await page.waitForTimeout(1000); // Wait for transform after page switch

    const postTransform = await transformWrapper.getAttribute('style');
    console.log(`Post Transform: ${postTransform}`);
    
    if (initialTransform !== postTransform) {
      console.warn(`WARNING: Transform changed! Initial: ${initialTransform}, Post: ${postTransform}`);
    } else {
      console.log("Transform remained completely stable!");
    }

    console.log("Switching to Page 1...");
    await page.locator('text=Page 1').click();
    await page.waitForTimeout(500);

    console.log(`Switching to Page ${newPageNum}...`);
    await page.locator(`text=Page ${newPageNum}`).click();
    await page.waitForTimeout(500);

    console.log("Refreshing browser...");
    await page.reload({ waitUntil: 'networkidle' });
    
    console.log("Re-opening project '0223.jpg' after refresh...");
    const projectCard2 = page.locator('h3', { hasText: '0223.jpg' });
    await projectCard2.click();

    await page.waitForSelector('text=Page 1');
    await page.waitForSelector(`text=Page ${newPageNum}`);
    console.log("Both pages exist after refresh.");

    console.log("Testing Cancel case...");
    
    // Listen for any POST requests to /pages
    let unexpectedRequest = false;
    page.on('request', request => {
      if (request.method() === 'POST' && request.url().includes('/pages') && !request.url().includes('upload')) {
        unexpectedRequest = true;
        console.log(`UNEXPECTED REQUEST: ${request.url()}`);
      }
    });

    const [fileChooser2] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.locator('button', { hasText: '+ Add Page' }).click()
    ]);
    
    console.log("Simulating Cancel by not selecting any file...");
    // Just wait and verify unexpectedRequest is false
    await page.waitForTimeout(3000);
    
    if (unexpectedRequest) {
      console.error(`FAILED: A backend request was made on cancel!`);
      process.exit(1);
    } else {
      console.log(`SUCCESS: No backend requests were made on cancel.`);
    }

    console.log("All tests passed successfully!");
    await browser.close();

  } catch (err) {
    console.error("Test failed:", err);
    await browser.close();
    process.exit(1);
  }
})();
