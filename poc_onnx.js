import fs from 'fs';
import path from 'path';
import { InferenceSession, Tensor } from 'onnxruntime-node';
import { Jimp } from 'jimp';

const ARTIFACTS_PATH = 'C:/Users/ELITE/.gemini/antigravity-ide/brain/1dc5a2f4-94d6-4e75-b8e9-a58320ed6fef';
const MODEL_URL = 'https://huggingface.co/ogkalu/comic-text-and-bubble-detector/resolve/main/detector.onnx';
const MODEL_PATH = 'C:/Users/ELITE/Desktop/ocr/detector.onnx';

async function downloadModel() {
  if (fs.existsSync(MODEL_PATH)) {
    console.log('Model already exists locally.');
    return true;
  }
  console.log('Downloading ONNX model...');
  const res = await fetch(MODEL_URL);
  if (!res.ok) {
    console.error(`Failed to download model: ${res.statusText}`);
    return false;
  }
  const buffer = await res.arrayBuffer();
  fs.writeFileSync(MODEL_PATH, Buffer.from(buffer));
  console.log('Model downloaded successfully.');
  return true;
}

function computeIOU(box1, box2) {
  const xLeft = Math.max(box1.x, box2.x);
  const yTop = Math.max(box1.y, box2.y);
  const xRight = Math.min(box1.x + box1.width, box2.x + box2.width);
  const yBottom = Math.min(box1.y + box1.height, box2.y + box2.height);

  if (xRight < xLeft || yBottom < yTop) return 0.0;

  const intersectionArea = (xRight - xLeft) * (yBottom - yTop);
  const box1Area = box1.width * box1.height;
  const box2Area = box2.width * box2.height;
  const iou = intersectionArea / (box1Area + box2Area - intersectionArea);
  return iou;
}

function nonMaxSuppression(boxes, iouThreshold = 0.5) {
  boxes.sort((a, b) => b.confidence - a.confidence);
  const keep = [];
  while (boxes.length > 0) {
    const current = boxes.shift();
    keep.push(current);
    boxes = boxes.filter(b => computeIOU(current, b) < iouThreshold);
  }
  return keep;
}

async function run() {
  const success = await downloadModel();
  if (!success) return;

  console.log('Loading ONNX session...');
  const session = await InferenceSession.create(MODEL_PATH);
  console.log('Model loaded. Inputs:', session.inputNames, 'Outputs:', session.outputNames);

  const imgPath = 'C:/Users/ELITE/Desktop/ocr/tests/fixtures/base.jpg';
  const img = await Jimp.read(imgPath);
  const overlay = await Jimp.read(imgPath); // Keep original for drawing
  
  // Resize image width to 1024 while maintaining aspect ratio
  img.resize({ w: 1024 });
  const scale = overlay.bitmap.width / 1024; // We need to map boxes back to full res
  
  const w = 1024;
  const h = 1024;
  const newHeight = img.bitmap.height;
  
  let detectedRegions = [];
  const THRESHOLD = 0.35;
  let totalInferenceTime = 0;

  console.log(`Image resized to 1024x${newHeight}. Original size ${overlay.bitmap.width}x${overlay.bitmap.height}. Starting chunk inference...`);
  
  const step = Math.floor(h * 0.8);
  for (let startY = 0; startY < newHeight; startY += step) {
    let chunkH = Math.min(h, newHeight - startY);
    
    // Pad to exactly 1024x1024
    const floatData = new Float32Array(3 * w * h);
    for (let y = 0; y < chunkH; y++) {
      for (let x = 0; x < w; x++) {
        const idx = ((Math.floor(startY) + y) * img.bitmap.width + x) * 4;
        const r = img.bitmap.data[idx] / 255.0;
        const g = img.bitmap.data[idx + 1] / 255.0;
        const b = img.bitmap.data[idx + 2] / 255.0;
        
        const meanR = 0.485, meanG = 0.456, meanB = 0.406;
        const stdR = 0.229, stdG = 0.224, stdB = 0.225;
        
        // Use RGB format with ImageNet normalization
        floatData[y * w + x] = (r - meanR) / stdR;
        floatData[w * h + y * w + x] = (g - meanG) / stdG;
        floatData[2 * w * h + y * w + x] = (b - meanB) / stdB;
      }
    }

    const tensorImages = new Tensor('float32', floatData, [1, 3, h, w]);
    const tensorSizes = new Tensor('int64', new BigInt64Array([BigInt(h), BigInt(w)]), [1, 2]);

    try {
      const start = Date.now();
      const results = await session.run({ images: tensorImages, orig_target_sizes: tensorSizes });
      totalInferenceTime += (Date.now() - start);
      
      const scores = results.scores.cpuData;
      const boxes = results.boxes.cpuData;
      const labels = results.labels.cpuData;

      for (let i = 0; i < scores.length; i++) {
        if (scores[i] > THRESHOLD) {
          const xmin = boxes[i * 4];
          const ymin = boxes[i * 4 + 1];
          const xmax = boxes[i * 4 + 2];
          const ymax = boxes[i * 4 + 3];

          detectedRegions.push({
            id: detectedRegions.length,
            type: labels[i] === 0n ? 'text' : (labels[i] === 1n ? 'bubble' : 'other'),
            confidence: scores[i],
            x: xmin * scale,
            y: (ymin + startY) * scale,
            width: (xmax - xmin) * scale,
            height: (ymax - ymin) * scale
          });
        }
      }
    } catch (e) {
      console.error('Chunk error:', e.message);
    }
  }

  // Merge overlaps using NMS
  detectedRegions = nonMaxSuppression(detectedRegions, 0.4);

  console.log(`Total Detected Regions (>0.35): ${detectedRegions.length}`);
  console.log(`Total inference time: ${totalInferenceTime}ms`);

  // Save JSON
  const jsonPath = path.join(ARTIFACTS_PATH, 'onnx_raw_response.json');
  fs.writeFileSync(jsonPath, JSON.stringify({
    time_ms: totalInferenceTime,
    total: detectedRegions.length,
    regions: detectedRegions
  }, null, 2));

  // Draw Overlay
  const color = 0xFF0000FF; // Red
  for (const r of detectedRegions) {
    const x1 = Math.max(0, Math.floor(r.x));
    const y1 = Math.max(0, Math.floor(r.y));
    const x2 = Math.min(overlay.bitmap.width - 1, Math.floor(r.x + r.width));
    const y2 = Math.min(overlay.bitmap.height - 1, Math.floor(r.y + r.height));
    
    const thick = 6;
    for (let t = 0; t < thick; t++) {
      for (let x = x1; x <= x2; x++) {
        if (y1 + t < overlay.bitmap.height) overlay.setPixelColor(color, x, y1 + t);
        if (y2 - t >= 0) overlay.setPixelColor(color, x, y2 - t);
      }
      for (let y = y1; y <= y2; y++) {
        if (x1 + t < overlay.bitmap.width) overlay.setPixelColor(color, x1 + t, y);
        if (x2 - t >= 0) overlay.setPixelColor(color, x2 - t, y);
      }
    }
  }

  const overlayPath = path.join(ARTIFACTS_PATH, 'debug_overlay_onnx.png');
  overlay.write(overlayPath, () => {
    console.log(`Saved overlay to ${overlayPath}`);
  });
}

run();
