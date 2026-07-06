import fs from 'fs';
import path from 'path';
import { Jimp, rgbaToInt } from 'jimp';
import { createWorker } from 'tesseract.js';

const ARTIFACTS_PATH = 'C:/Users/ELITE/.gemini/antigravity-ide/brain/1dc5a2f4-94d6-4e75-b8e9-a58320ed6fef';
const QWEN_JSON_PATH = 'debug_normalized_response_gemini.json';
const IMG_PATH = 'C:/Users/ELITE/Desktop/ocr/tests/fixtures/base.jpg';

// Helper to draw a rectangle on a Jimp image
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

// Simple heuristic auto-trim algorithm
function heuristicTrim(cropImage) {
  const w = cropImage.bitmap.width;
  const h = cropImage.bitmap.height;
  
  // Clone to avoid modifying original
  const gray = cropImage.clone().greyscale();
  
  // Estimate background color by sampling the 4 corners
  const corners = [
    gray.getPixelColor(0, 0),
    gray.getPixelColor(w - 1, 0),
    gray.getPixelColor(0, h - 1),
    gray.getPixelColor(w - 1, h - 1)
  ];
  
  // Assume background is close to the average of corners
  // For Manga, it's usually white (255) or black (0)
  // We'll use a simple intensity threshold.
  // Let's assume white background for speech bubbles
  let minX = w, minY = h, maxX = 0, maxY = 0;
  let found = false;
  
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const intensity = gray.bitmap.data[idx]; // R channel of grayscale
      
      // If pixel is significantly darker than white (e.g. < 200), it's ink
      if (intensity < 200) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
        found = true;
      }
    }
  }
  
  if (!found) return null;
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

async function run() {
  console.log('Loading Qwen JSON...');
  if (!fs.existsSync(QWEN_JSON_PATH)) {
    console.error(`Cannot find ${QWEN_JSON_PATH}. Run detection first.`);
    return;
  }
  
  const qwenData = JSON.parse(fs.readFileSync(QWEN_JSON_PATH, 'utf8'));
  const regions = Array.isArray(qwenData) ? qwenData : (qwenData.regions || []);
  console.log(`Found ${regions.length} regions.`);
  
  console.log(`Loading Image: ${IMG_PATH}`);
  const img = await Jimp.read(IMG_PATH);
  const debugImg = img.clone();
  
  console.log('Initializing Tesseract worker...');
  // We just use 'kor' for now, since we only care about coordinates, language doesn't matter as much,
  // but 'kor' helps it recognize character shapes correctly.
  const worker = await createWorker('kor'); 
  
  // Let's pick up to 5 diverse regions to test (some thought, some speech)
  const testRegions = regions.slice(0, 5);
  
  for (let i = 0; i < testRegions.length; i++) {
    const r = testRegions[i];
    const rw = r.x1 - r.x0;
    const rh = r.y1 - r.y0;
    
    console.log(`\n--- Processing Region ${i + 1} (${r.type}) ---`);
    console.log(`Qwen Bbox: x=${r.x0}, y=${r.y0}, w=${rw}, h=${rh}`);
    
    let qtx = r.x0, qty = r.y0, qtw = rw, qth = rh;
    if (r.text_bbox) {
      qtx = r.text_bbox.x0;
      qty = r.text_bbox.y0;
      qtw = r.text_bbox.x1 - r.text_bbox.x0;
      qth = r.text_bbox.y1 - r.text_bbox.y0;
    }
    console.log(`Qwen Text_Bbox: x=${qtx}, y=${qty}, w=${qtw}, h=${qth}`);
    
    // Draw Qwen's Text_Bbox in BLUE
    drawRect(debugImg, qtx, qty, qtw, qth, 0x0000FFFF, 4);
    
    // Crop the region
    const crop = img.clone().crop({ x: r.x0, y: r.y0, w: rw, h: rh });
    
    // 1. Heuristic Trim
    const trimStart = Date.now();
    const trimRect = heuristicTrim(crop);
    const trimTime = Date.now() - trimStart;
    
    if (trimRect) {
      console.log(`Heuristic Bbox: x=${r.x0 + trimRect.x}, y=${r.y0 + trimRect.y}, w=${trimRect.w}, h=${trimRect.h} (${trimTime}ms)`);
      // Draw Heuristic Trim in GREEN
      drawRect(debugImg, r.x0 + trimRect.x, r.y0 + trimRect.y, trimRect.w, trimRect.h, 0x00FF00FF, 3);
    } else {
      console.log('Heuristic Trim: No ink found.');
    }
    
    // 2. Tesseract Localization
    const tessStart = Date.now();
    const cropBuf = await crop.getBuffer('image/jpeg');
    const { data } = await worker.recognize(cropBuf);
    const tessTime = Date.now() - tessStart;
    
    // Combine word blocks to form the text bounding box
    if (data.words && data.words.length > 0) {
      let minX = rw, minY = rh, maxX = 0, maxY = 0;
      data.words.forEach(word => {
        const bbox = word.bbox; // relative to crop
        if (bbox.x0 < minX) minX = bbox.x0;
        if (bbox.y0 < minY) minY = bbox.y0;
        if (bbox.x1 > maxX) maxX = bbox.x1;
        if (bbox.y1 > maxY) maxY = bbox.y1;
      });
      
      const tw = maxX - minX;
      const th = maxY - minY;
      
      console.log(`Tesseract Bbox: x=${r.x0 + minX}, y=${r.y0 + minY}, w=${tw}, h=${th} (${tessTime}ms)`);
      // Draw Tesseract Box in RED
      drawRect(debugImg, r.x0 + minX, r.y0 + minY, tw, th, 0xFF0000FF, 2);
    } else {
      console.log('Tesseract: No text localized.');
    }
  }
  
  await worker.terminate();
  
  const outPath = path.join(ARTIFACTS_PATH, 'debug_tesseract_comparison.jpg');
  await debugImg.write(outPath);
  console.log(`\nDone! Saved comparison image to ${outPath}`);
  console.log('Legend: BLUE = Qwen text_bbox | GREEN = Heuristic Trim | RED = Tesseract Localization');
}

run().catch(console.error);
