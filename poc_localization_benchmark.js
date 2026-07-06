import fs from 'fs';
import path from 'path';
import { Jimp } from 'jimp';
import { createWorker } from 'tesseract.js';
import { detectRegions } from './backend/services/onnxService.js';

const ARTIFACTS_PATH = 'C:/Users/ELITE/.gemini/antigravity-ide/brain/1dc5a2f4-94d6-4e75-b8e9-a58320ed6fef';
const QWEN_JSON_PATH = 'debug_enhanced_prompt_response.json';
const IMG_PATH = 'tests/fixtures/base.jpg';

function drawRect(image, x, y, w, h, color, thickness = 2) {
  const x1 = Math.max(0, Math.floor(x));
  const y1 = Math.max(0, Math.floor(y));
  const x2 = Math.min(image.bitmap.width - 1, Math.floor(x + w));
  const y2 = Math.min(image.bitmap.height - 1, Math.floor(y + h));
  
  for (let t = 0; t < thickness; t++) {
    for (let px = x1; px <= x2; px++) {
      if (y1 + t < image.bitmap.height) image.setPixelColor(color, px, y1 + t);
      if (y2 - t >= 0) image.setPixelColor(color, px, y2 - t);
    }
    for (let py = y1; py <= y2; py++) {
      if (x1 + t < image.bitmap.width) image.setPixelColor(color, x1 + t, py);
      if (x2 - t >= 0) image.setPixelColor(color, x2 - t, py);
    }
  }
}

async function run() {
  console.log(`Loading Image: ${IMG_PATH}`);
  const img = await Jimp.read(IMG_PATH);
  const origW = img.bitmap.width;
  const TILE_H = 1000;
  const numSlices = Math.ceil(img.bitmap.height / TILE_H);
  const cols = Math.ceil(Math.sqrt(numSlices));

  console.log('Loading Qwen JSON...');
  const qwenData = JSON.parse(fs.readFileSync(QWEN_JSON_PATH, 'utf8'));
  const rawRegions = qwenData.regions || [];
  
  // Un-map coordinates
  const regions = rawRegions.map(r => {
      const gx = r.x || 0;
      const gy = r.y || 0;
      const col = Math.floor(gx / origW);
      const row = Math.floor(gy / TILE_H);
      const sliceIdx = row * cols + col;
      
      const origX = gx % origW;
      const origY = sliceIdx * TILE_H + (gy % TILE_H);
      return {
        ...r,
        x0: origX,
        y0: origY,
        x1: origX + r.width,
        y1: origY + r.height
      };
  });
  
  console.log('Initializing Tesseract worker...');
  const worker = await createWorker('kor');
  await worker.setParameters({
    tessedit_pageseg_mode: '11', // Sparse text
  });
  
  const testRegions = regions.slice(0, 5);
  
  // We'll create a vertical contact sheet of all 5 tests
  const sheet = new Jimp({ width: 1200, height: testRegions.length * 400, color: 0xFFFFFFFF });
  let currentY = 0;
  
  for (let i = 0; i < testRegions.length; i++) {
    const r = testRegions[i];
    const rw = r.x1 - r.x0;
    const rh = r.y1 - r.y0;
    
    console.log(`\n--- Region ${i + 1} (${r.type}) ---`);
    console.log(`Size: ${rw}x${rh}`);
    
    // 1. Crop original bbox
    let crop = img.clone().crop({ x: r.x0, y: r.y0, w: rw, h: rh });
    
    // Create a debug canvas for this crop (scaled up for visibility)
    // We'll put Tesseract on the left, ONNX on the right
    const canvasW = Math.max(300, rw) + 40;
    const canvasH = Math.max(300, rh) + 40;
    
    const tessCanvas = new Jimp({ width: canvasW, height: canvasH, color: 0xFFFFFFFF });
    const onnxCanvas = new Jimp({ width: canvasW, height: canvasH, color: 0xFFFFFFFF });
    
    tessCanvas.composite(crop, 20, 20);
    onnxCanvas.composite(crop, 20, 20);
    
    // 2. Preprocess for Tesseract (Grayscale + Scale 2x + Pad)
    // Tesseract needs higher resolution and clear binarization
    const tessImg = crop.clone()
      .greyscale()
      .contrast(0.2) // increase contrast
      .resize({ w: rw * 2, h: rh * 2 });
      
    // Pad with white
    const paddedTess = new Jimp({ width: tessImg.bitmap.width + 40, height: tessImg.bitmap.height + 40, color: 0xFFFFFFFF });
    paddedTess.composite(tessImg, 20, 20);
    
    const tessBuf = await paddedTess.getBuffer('image/jpeg');
    fs.writeFileSync(`tests/fixtures/debug_tess_crop_${i}.jpg`, tessBuf); // save intermediate to check
    
    const tessStart = Date.now();
    const { data } = await worker.recognize(tessBuf);
    const tessTime = Date.now() - tessStart;
    
    if (data.words && data.words.length > 0) {
      // Find min/max box
      let minX = 9999, minY = 9999, maxX = 0, maxY = 0;
      data.words.forEach(word => {
        if (word.bbox.x0 < minX) minX = word.bbox.x0;
        if (word.bbox.y0 < minY) minY = word.bbox.y0;
        if (word.bbox.x1 > maxX) maxX = word.bbox.x1;
        if (word.bbox.y1 > maxY) maxY = word.bbox.y1;
      });
      
      // Map back to our unpadded/unscaled canvas space
      const tw = (maxX - minX) / 2;
      const th = (maxY - minY) / 2;
      const tx = ((minX - 20) / 2) + 20; // +20 is canvas padding
      const ty = ((minY - 20) / 2) + 20;
      
      console.log(`Tesseract Found: x=${tx-20}, y=${ty-20}, w=${tw}, h=${th} (${tessTime}ms)`);
      drawRect(tessCanvas, tx, ty, tw, th, 0xFF0000FF, 3); // RED
    } else {
      console.log(`Tesseract: No text found (${tessTime}ms)`);
    }
    
    // 3. ONNX Crop-Guided
    const cropBuf = await crop.getBuffer('image/jpeg');
    const onnxStart = Date.now();
    // Use threshold 0.1 to be extremely permissive since it's just a crop
    const onnxRes = await detectRegions(cropBuf, { threshold: 0.15 }); 
    const onnxTime = Date.now() - onnxStart;
    
    if (onnxRes.textRegions.length > 0) {
      // Combine all text boxes found in the crop
      let minX = 9999, minY = 9999, maxX = 0, maxY = 0;
      onnxRes.textRegions.forEach(t => {
        if (t.x < minX) minX = t.x;
        if (t.y < minY) minY = t.y;
        if (t.x + t.w > maxX) maxX = t.x + t.w;
        if (t.y + t.h > maxY) maxY = t.y + t.h;
      });
      
      console.log(`ONNX Found: x=${minX}, y=${minY}, w=${maxX-minX}, h=${maxY-minY} (${onnxTime}ms)`);
      // draw green rect
      drawRect(onnxCanvas, minX + 20, minY + 20, maxX - minX, maxY - minY, 0x00FF00FF, 3); // GREEN
    } else {
      console.log(`ONNX: No text found (${onnxTime}ms)`);
    }
    
    // Compose
    sheet.composite(tessCanvas, 50, currentY + 20);
    sheet.composite(onnxCanvas, 600, currentY + 20);
    currentY += canvasH + 20;
  }
  
  await worker.terminate();
  
  const sheetPath = path.join(ARTIFACTS_PATH, 'localization_benchmark.jpg');
  await sheet.write(sheetPath);
  console.log(`\nBenchmark complete. Saved to ${sheetPath}`);
  console.log('Left = Tesseract (RED) | Right = ONNX Crop-Guided (GREEN)');
}

run().catch(console.error);
