const { chromium, firefox, webkit } = require('playwright');

async function testBrowser(browserType) {
  const browser = await browserType.launch();
  const page = await browser.newPage();

  const result = await page.evaluate(async () => {
    return new Promise((resolve) => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 200;
        canvas.height = 100;
        const ctx = canvas.getContext('2d');

        const svgStr = `
          <svg xmlns="http://www.w3.org/2000/svg" width="200" height="100">
            <foreignObject width="100%" height="100%">
              <div xmlns="http://www.w3.org/1999/xhtml" style="color: red; font-family: sans-serif; font-size: 24px;">
                Hello World
              </div>
            </foreignObject>
          </svg>
        `;

        const img = new Image();
        img.onload = () => {
          try {
            ctx.drawImage(img, 0, 0);
            // Check if tainted
            const data = ctx.getImageData(0, 0, 1, 1).data;
            // Check if anything rendered (at least some pixels not 0)
            const fullData = ctx.getImageData(0, 0, 200, 100).data;
            let hasPixels = false;
            for (let i = 0; i < fullData.length; i += 4) {
              if (fullData[i] > 0 || fullData[i+1] > 0 || fullData[i+2] > 0 || fullData[i+3] > 0) {
                hasPixels = true;
                break;
              }
            }
            resolve({ success: true, hasPixels });
          } catch (e) {
            resolve({ success: false, error: 'Tainted or error: ' + e.message });
          }
        };
        img.onerror = (e) => {
          resolve({ success: false, error: 'Image failed to load' });
        };
        img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgStr);
      } catch (e) {
        resolve({ success: false, error: e.message });
      }
    });
  });

  await browser.close();
  return result;
}

(async () => {
  console.log('Testing Chromium...');
  console.log(await testBrowser(chromium));

  console.log('Testing Firefox...');
  console.log(await testBrowser(firefox));

  console.log('Testing WebKit (Safari)...');
  console.log(await testBrowser(webkit));
})();
