import fs from 'fs';
import path from 'path';
import { chromium } from 'playwright';

const ARTIFACTS_PATH = 'C:/Users/ELITE/.gemini/antigravity-ide/brain/1dc5a2f4-94d6-4e75-b8e9-a58320ed6fef';

function getIoU(box1, box2) {
  const xLeft = Math.max(box1.x0, box2.x0);
  const yTop = Math.max(box1.y0, box2.y0);
  const xRight = Math.min(box1.x1, box2.x1);
  const yBottom = Math.min(box1.y1, box2.y1);

  if (xRight < xLeft || yBottom < yTop) {
    return 0.0;
  }

  const intersectionArea = (xRight - xLeft) * (yBottom - yTop);
  const box1Area = (box1.x1 - box1.x0) * (box1.y1 - box1.y0);
  const box2Area = (box2.x1 - box2.x0) * (box2.y1 - box2.y0);

  return intersectionArea / (box1Area + box2Area - intersectionArea);
}

function mergeOverlappingBoxes(regions, iouThreshold = 0.3) {
  const merged = [];
  const used = new Set();

  for (let i = 0; i < regions.length; i++) {
    if (used.has(i)) continue;
    
    let currentBox = { ...regions[i] };
    used.add(i);

    for (let j = i + 1; j < regions.length; j++) {
      if (used.has(j)) continue;
      
      const iou = getIoU(currentBox, regions[j]);
      if (iou > iouThreshold) {
        currentBox.x0 = Math.min(currentBox.x0, regions[j].x0);
        currentBox.y0 = Math.min(currentBox.y0, regions[j].y0);
        currentBox.x1 = Math.max(currentBox.x1, regions[j].x1);
        currentBox.y1 = Math.max(currentBox.y1, regions[j].y1);
        used.add(j);
      }
    }
    merged.push(currentBox);
  }
  return merged;
}

async function runDetection(provider, base64Image) {
  const res = await fetch('http://127.0.0.1:3001/api/detect-bubbles', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ image: base64Image, provider })
  });
  if (!res.ok) {
    console.error(`Detection failed: ${await res.text()}`);
    return null;
  }
  return await res.json();
}

async function generateOverlay(filename, regions, base64Image) {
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
          border: 3px solid #ff00ff;
          background: rgba(255, 0, 255, 0.2);
          pointer-events: none;
        }
        .label {
          position: absolute;
          top: -20px;
          left: 0;
          background: #ff00ff;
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
            <div class="label">${i+1}: chunk_${r.chunkIndex !== undefined ? r.chunkIndex : 'full'}</div>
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
  
  const savePath = path.join(ARTIFACTS_PATH, filename);
  await page.screenshot({ path: savePath, fullPage: true });
  await browser.close();
  console.log(`Saved overlay to ${savePath}`);
}

(async () => {
  const filePath = 'C:/Users/ELITE/Desktop/ocr/tests/fixtures/base.jpg';
  const imageBuf = fs.readFileSync(filePath);
  const base64Image = 'data:image/jpeg;base64,' + imageBuf.toString('base64');
  
  console.log('Generating chunks via Playwright...');
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.setContent(`<img id="bg" src="${base64Image}" onload="window.imageLoaded = true;" />`);
  await page.waitForFunction(() => window.imageLoaded === true);
  
  const dims = await page.evaluate(() => {
    const img = document.getElementById('bg');
    return { width: img.naturalWidth, height: img.naturalHeight };
  });
  
  console.log(`Original image dimensions: ${dims.width} x ${dims.height}`);

  const CHUNK_HEIGHT = 1000;
  const OVERLAP = 200;
  const STRIDE = CHUNK_HEIGHT - OVERLAP;

  const chunks = [];
  for (let y = 0; y < dims.height; y += STRIDE) {
    const height = Math.min(CHUNK_HEIGHT, dims.height - y);
    const chunkData = await page.evaluate(({ y, height, width }) => {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      const img = document.getElementById('bg');
      ctx.drawImage(img, 0, y, width, height, 0, 0, width, height);
      return canvas.toDataURL('image/png'); // Using PNG for lossless export
    }, { y, height, width: dims.width });
    chunks.push({ y, data: chunkData, index: chunks.length });
    
    if (y + height >= dims.height) break;
  }
  
  console.log(`Generated ${chunks.length} chunks.`);
  await browser.close();

  // Baseline Full Page
  console.log('\n--- 1. Running Full-Page Detection (Baseline) ---');
  const fullPageStart = Date.now();
  const fullPageRes = await runDetection('gemini', base64Image);
  const fullPageTime = Date.now() - fullPageStart;
  if (fullPageRes) {
    fs.writeFileSync(path.join(ARTIFACTS_PATH, 'fullpage_raw_response.json'), JSON.stringify(fullPageRes, null, 2));
    await generateOverlay('debug_overlay_fullpage.png', fullPageRes.regions, base64Image);
  }

  // Chunked Evaluation
  console.log('\n--- 2. Running Chunked Detection ---');
  let allMappedRegions = [];
  let chunkTimes = [];
  let chunkCounts = [];
  let zeroDetections = 0;

  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    console.log(`Processing Chunk ${i+1}/${chunks.length}... (offset y=${chunk.y})`);
    
    const chunkStart = Date.now();
    const res = await runDetection('gemini', chunk.data);
    chunkTimes.push(Date.now() - chunkStart);

    if (res && res.regions) {
      fs.writeFileSync(path.join(ARTIFACTS_PATH, `chunk_${String(i).padStart(2, '0')}_raw_response.json`), JSON.stringify(res, null, 2));
      
      const regionsCount = res.regions.length;
      chunkCounts.push(regionsCount);
      if (regionsCount === 0) zeroDetections++;

      const mapped = res.regions.map(r => ({
        x0: r.x0,
        y0: r.y0 + chunk.y,
        x1: r.x1,
        y1: r.y1 + chunk.y,
        type: r.type,
        preview: r.preview,
        chunkIndex: i
      }));
      allMappedRegions.push(...mapped);
    } else {
      chunkCounts.push(0);
      zeroDetections++;
    }
  }

  const mergedRegions = mergeOverlappingBoxes(allMappedRegions, 0.3);
  await generateOverlay('debug_overlay_chunked.png', mergedRegions, base64Image);

  // Metrics
  const totalChunkTime = chunkTimes.reduce((a, b) => a + b, 0);
  const maxChunkDetections = Math.max(...chunkCounts);
  const avgChunkDetections = (chunkCounts.reduce((a, b) => a + b, 0) / chunks.length).toFixed(1);

  console.log('\n=======================================');
  console.log('       A/B EVALUATION RESULTS');
  console.log('=======================================');
  console.log(`Full-Page Time: ${fullPageTime}ms`);
  console.log(`Chunked Time: ${totalChunkTime}ms\n`);

  console.log('--- RECALL METRICS ---');
  console.log(`Full-Page Regions: ${fullPageRes ? fullPageRes.total_detected : 0}`);
  console.log(`Chunked Total (Before Merge): ${allMappedRegions.length}`);
  console.log(`Chunked Total (After Merge): ${mergedRegions.length}\n`);

  console.log('--- CHUNK METRICS ---');
  console.log(`Total Chunks: ${chunks.length}`);
  console.log(`Largest Chunk Detections: ${maxChunkDetections}`);
  console.log(`Avg Detections per Chunk: ${avgChunkDetections}`);
  console.log(`Chunks with Zero Detections: ${zeroDetections}`);

})();
