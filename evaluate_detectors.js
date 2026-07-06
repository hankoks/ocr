import fs from 'fs';
import path from 'path';
import { chromium } from 'playwright';

async function runTest(provider, base64Image) {
  console.log(`\n--- Running detection with ${provider.toUpperCase()} ---`);
  const res = await fetch('http://127.0.0.1:3001/api/detect-bubbles', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ image: base64Image, provider })
  });

  if (!res.ok) {
    console.error(`Failed to run ${provider}:`, await res.text());
    return null;
  }

  const data = await res.json();
  console.log(`[${provider}] Detection Time: ${data.detection_time_ms}ms`);
  console.log(`[${provider}] Total Regions: ${data.total_detected}`);
  
  return data;
}

async function generateOverlay(provider, regions, base64Image) {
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
          border: 3px solid ${provider === 'gemini' ? 'blue' : 'red'};
          background: ${provider === 'gemini' ? 'rgba(0, 0, 255, 0.2)' : 'rgba(255, 0, 0, 0.2)'};
          pointer-events: none;
        }
        .label {
          position: absolute;
          top: -20px;
          left: 0;
          background: ${provider === 'gemini' ? 'blue' : 'red'};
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
          <div class="box" style="left: ${r.x0}px; top: ${r.y0}px; width: ${r.x1 - r.x0}px; height: ${r.y1 - r.y0}px;">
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
  
  const dims = await page.evaluate(() => {
    const img = document.getElementById('bg');
    return { width: img.naturalWidth, height: img.naturalHeight };
  });
  
  await page.setViewportSize(dims);
  
  const artifactsPath = 'C:/Users/ELITE/.gemini/antigravity-ide/brain/1dc5a2f4-94d6-4e75-b8e9-a58320ed6fef';
  const savePath = path.join(artifactsPath, `debug_overlay_${provider}.png`);
  
  await page.screenshot({ path: savePath, fullPage: true });
  await browser.close();
  
  console.log(`Saved overlay to ${savePath}`);
}

(async () => {
  const imageBuf = fs.readFileSync('C:/Users/ELITE/Desktop/ocr/tests/fixtures/base.jpg');
  const base64Image = 'data:image/jpeg;base64,' + imageBuf.toString('base64');

  console.log("Starting A/B Evaluation...");

  const grokData = await runTest('grok', base64Image);
  const geminiData = await runTest('gemini', base64Image);

  if (grokData && geminiData) {
    await generateOverlay('grok', grokData.regions, base64Image);
    await generateOverlay('gemini', geminiData.regions, base64Image);

    console.log('\n--- RESULTS SUMMARY ---');
    console.table({
      'Grok 4.3': {
        'Total Regions': grokData.total_detected,
        'Time (ms)': grokData.detection_time_ms
      },
      'Gemini 2.5 Pro': {
        'Total Regions': geminiData.total_detected,
        'Time (ms)': geminiData.detection_time_ms
      }
    });
  }
})();
