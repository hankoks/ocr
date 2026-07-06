const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  
  await page.goto('http://localhost:5173', { waitUntil: 'networkidle' });
  
  await page.evaluate(() => {
    // Reveal the panel
    document.getElementById('step-1-body').classList.remove('hidden');
    document.getElementById('progress-card').classList.add('hidden');
    
    // We need to trigger React to mount ReviewTextPanel
    // Let's trigger a fake upload via handleImageUpload if it exists
    if (window.handleImageUpload) {
       const file = new File([''], 'test.jpg', { type: 'image/jpeg' });
       window.handleImageUpload(file);
    }
    
    // Wait a tick, then inject OCR data
    setTimeout(() => {
      const mockBubble = {
        id: 1,
        type: "sfx",
        text: "???",
        originalText: "???",
        preview: "???",
        ocrStatus: "ok",
        ocrIssues: [],
        needsReview: false,
        reviewed: false,
        skipTranslation: false,
        manuallyAdded: false,
        manuallyEdited: false,
        bbox: { x0: 249, y0: 3886, x1: 554, y1: 4043 },
        text_bbox: { x0: 249, y0: 3886, x1: 554, y1: 4043 },
        text_lines: ["???"],
        text_alignment: "center",
        reading_direction: "horizontal"
      };

      if (window.createBubblesFromOCR) {
        window.createBubblesFromOCR({
          text: "???",
          preGroupedBubbles: [mockBubble]
        });
      }
    }, 500);
  });

  await new Promise(r => setTimeout(r, 2000));
  
  const html = await page.evaluate(() => {
    const portal = document.getElementById('results-react-portal');
    return portal ? portal.innerHTML : 'No portal found';
  });
  
  console.log("REACT PORTAL HTML:");
  console.log(html);

  await browser.close();
})();
