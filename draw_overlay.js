import fs from 'fs';
import path from 'path';
import { chromium } from 'playwright';

(async () => {
  const jsonRaw = fs.readFileSync('debug_raw_detector_response_v2.json', 'utf8');
  let data;
  try {
    data = JSON.parse(jsonRaw);
  } catch (e) {
    let cleanJson = jsonRaw.trim();
    if (cleanJson.startsWith('```')) {
      cleanJson = cleanJson.replace(/^```(?:json)?\n?/i, '').replace(/\n?```$/i, '');
    }
    data = JSON.parse(cleanJson);
  }
  const regions = data.regions || [];
  
  const base64Image = fs.readFileSync('debug_last_image.txt', 'utf8');
  
  const htmlContent = `
    <!DOCTYPE html>
    <html>
    <head>
      <style>
        body, html { margin: 0; padding: 0; }
        .container { position: relative; display: inline-block; }
        img { display: block; }
        .box {
          position: absolute;
          border: 3px solid red;
          background: rgba(255, 0, 0, 0.2);
          pointer-events: none;
        }
        .label {
          position: absolute;
          top: -20px;
          left: 0;
          background: red;
          color: white;
          font-family: sans-serif;
          font-size: 14px;
          padding: 2px 4px;
          white-space: nowrap;
        }
      </style>
    </head>
    <body>
      <div class="container">
        <img id="bg" src="${base64Image}" onload="window.imageLoaded = true;" />
        ${regions.map((r, i) => `
          <div class="box" style="left: ${r.x}px; top: ${r.y}px; width: ${r.width}px; height: ${r.height}px;">
            <div class="label">${i+1}: ${r.type || 'text'}</div>
          </div>
        `).join('')}
      </div>
    </body>
    </html>
  `;

  const browser = await chromium.launch();
  const page = await browser.newPage();
  
  await page.setContent(htmlContent);
  await page.waitForFunction(() => window.imageLoaded === true);
  
  // Get image dimensions to set viewport size
  const dims = await page.evaluate(() => {
    const img = document.getElementById('bg');
    return { width: img.naturalWidth, height: img.naturalHeight };
  });
  
  await page.setViewportSize(dims);
  
  const artifactsPath = 'C:/Users/ELITE/.gemini/antigravity-ide/brain/1dc5a2f4-94d6-4e75-b8e9-a58320ed6fef';
  
  await page.screenshot({ path: path.join(artifactsPath, 'debug_overlay_v2.png'), fullPage: true });
  await browser.close();
  
  console.log('Saved debug_overlay_v2.png to artifacts directory.');
})();
