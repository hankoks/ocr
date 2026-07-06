const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  await page.goto('http://localhost:5173');
  
  // Wait for the app to load
  await page.waitForTimeout(2000);
  
  // Inject mock image into Zustand
  await page.evaluate(() => {
    // Create a 500x500 white png data URL
    const dataUrl = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAfQAAAH0AQMAAADa3wW1AAAAA1BMVEX///+nxBvIAAAANElEQVR42u3BAQ0AAADCIPunNsc3YAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA8GYYaAAB5K9j0AAAAABJRU5ErkJggg==";
    // Fetch and convert to Blob/File
    fetch(dataUrl)
      .then(res => res.blob())
      .then(blob => {
        const file = new File([blob], 'test.png', { type: 'image/png' });
        window.useStore.setState({ currentFile: file });
      });
  });

  await page.waitForTimeout(1000); // Wait for WebtoonViewer to render

  // Add a manual bubble
  await page.click('button:has-text("Add Text Region")');
  await page.waitForTimeout(500);

  // Read initial transform
  const getTransform = () => page.$eval('.react-transform-component', el => el.style.transform);
  const initialTransform = await getTransform();
  console.log("Initial transform:", initialTransform);

  // Click Move
  await page.click('button:has-text("[ Move ]")');
  await page.waitForTimeout(500);
  
  // Try dragging on the canvas
  const container = await page.$('.webtoon-viewer-container');
  const box = await container.boundingBox();
  
  // Drag from center to bottom-right
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 100, box.y + box.height / 2 + 100, { steps: 10 });
  await page.mouse.up();
  
  await page.waitForTimeout(500);
  
  // Check if transform changed during Move Mode
  const transformAfterDrag = await getTransform();
  console.log("Transform after drag IN Move Mode:", transformAfterDrag);
  if (initialTransform === transformAfterDrag) {
    console.log("SUCCESS: Image did NOT move.");
  } else {
    console.log("FAILED: Image moved!");
  }

  // Try zooming
  console.log("Testing Zoom in Move Mode...");
  await page.mouse.wheel(0, -100);
  await page.waitForTimeout(500);
  const transformAfterZoom = await getTransform();
  console.log("Transform after zoom IN Move Mode:", transformAfterZoom);
  if (transformAfterDrag === transformAfterZoom) {
    console.log("SUCCESS: Zoom is disabled.");
  } else {
    console.log("FAILED: Zoom is active!");
  }

  // Exit Move Mode (Right Click)
  console.log("Exiting Move Mode...");
  await page.mouse.click(box.x + 10, box.y + 10, { button: 'right' });
  await page.waitForTimeout(500);

  // Try dragging again
  console.log("Testing pan outside Move Mode...");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 100, box.y + box.height / 2 + 100, { steps: 10 });
  await page.mouse.up();
  
  await page.waitForTimeout(500);
  const finalTransform = await getTransform();
  console.log("Transform after drag OUTSIDE Move Mode:", finalTransform);
  if (transformAfterZoom !== finalTransform) {
    console.log("SUCCESS: Pan restored.");
  } else {
    console.log("FAILED: Pan did not restore.");
  }
  
  await browser.close();
})();
