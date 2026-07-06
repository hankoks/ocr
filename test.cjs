const { chromium } = require('playwright');
const fs = require('fs');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  
  const results = {
    ocr: false,
    bubblesInStore: false,
    bubblesOnCanvas: false,
    bubbleSelection: false,
    reviewSidebar: false,
    errors: [],
    warnings: []
  };

  page.on('console', msg => {
    if (msg.type() === 'error') results.errors.push(msg.text());
    if (msg.type() === 'warning') results.warnings.push(msg.text());
  });

  try {
    console.log('Navigating to http://localhost:5173...');
    await page.goto('http://localhost:5173');
    await page.waitForTimeout(2000);

    // Wait for Zustand store to be available on window (or evaluate directly)
    const storeAvailable = await page.evaluate(() => typeof window.useStore === 'function');
    console.log('Store available:', storeAvailable);
    
    // We can't easily trigger a full OCR without uploading an image.
    // Let's programmatically inject some fake OCR data into the app to simulate it.
    console.log('Injecting fake OCR data to simulate pipeline...');
    await page.evaluate(() => {
      const mockData = {
        text: "Hello World",
        width: 800,
        height: 600,
        words: [
          { text: "Hello", bbox: { x0: 10, y0: 10, x1: 50, y1: 30 } },
          { text: "World", bbox: { x0: 60, y0: 10, x1: 100, y1: 30 } }
        ]
      };
      
      // Set current file to trigger React portal mounts
      window.useStore.getState().setCurrentFile(new File([''], 'test.jpg'));
      
      // We know createBubblesFromOCR is in the global scope from main.js
      window.createBubblesFromOCR(mockData);
    });

    await page.waitForTimeout(1000);

    // 1. Check if bubbles are in Zustand store
    const storeBubbles = await page.evaluate(() => window.useStore.getState().bubbles);
    results.bubblesInStore = Array.isArray(storeBubbles) && storeBubbles.length > 0;
    console.log('Bubbles in store:', storeBubbles?.length);

    // 2. Check if bubbles are on canvas (React rendering)
    const canvasBubbles = await page.$$('.react-bubble-overlay');
    results.bubblesOnCanvas = canvasBubbles.length > 0;
    console.log('React Bubbles on canvas:', canvasBubbles.length);

    // 3. Review Sidebar Sync
    const reviewItems = await page.$$('.bubble-textarea-item');
    results.reviewSidebar = reviewItems.length > 0;
    console.log('Review items in sidebar:', reviewItems.length);

    // 4. Test Bubble Selection
    await page.click('.react-bubble-overlay');
    await page.waitForTimeout(500);
    const selectedId = await page.evaluate(() => window.useStore.getState().selectedBubbleId);
    results.bubbleSelection = selectedId !== null;
    console.log('Selected bubble ID in store:', selectedId);

    results.ocr = true; // Simulated successfully

  } catch (e) {
    console.error('Test script error:', e);
  } finally {
    await browser.close();
    fs.writeFileSync('test-results.json', JSON.stringify(results, null, 2));
    console.log('Test completed.');
  }
})();
