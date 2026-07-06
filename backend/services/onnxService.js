import fs from 'fs';
import path from 'path';
import { InferenceSession, Tensor } from 'onnxruntime-node';
import { Jimp } from 'jimp';

const MODEL_PATH = path.resolve('detector.onnx');
const INFERENCE_SIZE = 1024;
const DEFAULT_THRESHOLD = 0.35;
const NMS_IOU_THRESHOLD = 0.4;

let cachedSession = null;

/**
 * Load the ONNX model session (cached after first load).
 */
async function getSession() {
  if (cachedSession) return cachedSession;
  if (!fs.existsSync(MODEL_PATH)) {
    throw new Error(`ONNX model not found at ${MODEL_PATH}. Run poc_onnx.js first to download it.`);
  }
  cachedSession = await InferenceSession.create(MODEL_PATH);
  return cachedSession;
}

// ── Geometry helpers ──────────────────────────────────────────────────────────

function computeIOU(a, b) {
  const xL = Math.max(a.x, b.x);
  const yT = Math.max(a.y, b.y);
  const xR = Math.min(a.x + a.w, b.x + b.w);
  const yB = Math.min(a.y + a.h, b.y + b.h);
  if (xR <= xL || yB <= yT) return 0;
  const inter = (xR - xL) * (yB - yT);
  return inter / (a.w * a.h + b.w * b.h - inter);
}

function nms(boxes, iouThreshold = NMS_IOU_THRESHOLD) {
  boxes.sort((a, b) => b.confidence - a.confidence);
  const keep = [];
  while (boxes.length > 0) {
    const cur = boxes.shift();
    keep.push(cur);
    boxes = boxes.filter(b => computeIOU(cur, b) < iouThreshold);
  }
  return keep;
}

/**
 * Check whether box `inner` is mostly contained inside box `outer`.
 * Returns the fraction of `inner`'s area that lies within `outer`.
 */
function containmentRatio(inner, outer) {
  const xL = Math.max(inner.x, outer.x);
  const yT = Math.max(inner.y, outer.y);
  const xR = Math.min(inner.x + inner.w, outer.x + outer.w);
  const yB = Math.min(inner.y + inner.h, outer.y + outer.h);
  if (xR <= xL || yB <= yT) return 0;
  const inter = (xR - xL) * (yB - yT);
  return inter / (inner.w * inner.h);
}

// ── Core inference ────────────────────────────────────────────────────────────

/**
 * Detect text and bubble regions in a Jimp image.
 *
 * @param {Buffer} imageBuffer  Raw image buffer (JPEG/PNG)
 * @param {object} opts
 * @param {number} opts.threshold  Confidence threshold (default 0.35)
 * @returns {{ textRegions: Array, bubbleRegions: Array, pairedRegions: Array, inferenceTimeMs: number }}
 */
export async function detectRegions(imageBuffer, opts = {}) {
  const session = await getSession();
  const threshold = opts.threshold ?? DEFAULT_THRESHOLD;

  const img = await Jimp.read(imageBuffer);
  const origW = img.bitmap.width;
  const origH = img.bitmap.height;

  // Resize width to 1024 while keeping aspect ratio
  img.resize({ w: INFERENCE_SIZE });
  const scale = origW / INFERENCE_SIZE;
  const scaledH = img.bitmap.height;

  const w = INFERENCE_SIZE;
  const h = INFERENCE_SIZE;

  let rawDetections = [];
  let totalInferenceTime = 0;

  // Sliding‐window chunks (80% overlap)
  const step = Math.floor(h * 0.8);
  for (let startY = 0; startY < scaledH; startY += step) {
    const chunkH = Math.min(h, scaledH - startY);

    // Zero‐padded 1024×1024 tensor
    const floatData = new Float32Array(3 * w * h);
    for (let y = 0; y < chunkH; y++) {
      for (let x = 0; x < w; x++) {
        const idx = ((startY + y) * img.bitmap.width + x) * 4;
        const r = img.bitmap.data[idx]     / 255.0;
        const g = img.bitmap.data[idx + 1] / 255.0;
        const b = img.bitmap.data[idx + 2] / 255.0;
        // BGR channel order (YOLO / OpenCV convention)
        floatData[0 * w * h + y * w + x] = b;
        floatData[1 * w * h + y * w + x] = g;
        floatData[2 * w * h + y * w + x] = r;
      }
    }

    const tensorImages = new Tensor('float32', floatData, [1, 3, h, w]);
    const tensorSizes  = new Tensor('int64', new BigInt64Array([BigInt(h), BigInt(w)]), [1, 2]);

    try {
      const t0 = Date.now();
      const results = await session.run({ images: tensorImages, orig_target_sizes: tensorSizes });
      totalInferenceTime += Date.now() - t0;

      const scores = results.scores.cpuData;
      const boxes  = results.boxes.cpuData;
      const labels = results.labels.cpuData;

      for (let i = 0; i < scores.length; i++) {
        if (scores[i] > threshold) {
          const xmin = boxes[i * 4];
          const ymin = boxes[i * 4 + 1];
          const xmax = boxes[i * 4 + 2];
          const ymax = boxes[i * 4 + 3];

          rawDetections.push({
            // label 0 = text block, label 1 = bubble container
            label: Number(labels[i]),
            confidence: scores[i],
            x: Math.round(xmin * scale),
            y: Math.round((ymin + startY) * scale),
            w: Math.round((xmax - xmin) * scale),
            h: Math.round((ymax - ymin) * scale)
          });
        }
      }
    } catch (e) {
      console.error('[OnnxService] Chunk inference error:', e.message);
    }
  }

  // Separate into text vs bubble, apply NMS independently
  let textDetections   = nms(rawDetections.filter(d => d.label === 0));
  let bubbleDetections = nms(rawDetections.filter(d => d.label === 1));


  // ── Pair each text region with its best enclosing bubble ────────────────
  const pairedRegions = textDetections.map((text, idx) => {
    // Find the bubble that contains the largest portion of this text box
    let bestBubble = null;
    let bestRatio = 0;
    for (const bubble of bubbleDetections) {
      const ratio = containmentRatio(text, bubble);
      if (ratio > bestRatio) {
        bestRatio = ratio;
        bestBubble = bubble;
      }
    }

    const textBbox = {
      x0: text.x,
      y0: text.y,
      x1: text.x + text.w,
      y1: text.y + text.h
    };

    // If we found a bubble that covers ≥30% of the text, use it; otherwise fall back
    const bubbleBbox = (bestBubble && bestRatio >= 0.3) ? {
      x0: bestBubble.x,
      y0: bestBubble.y,
      x1: bestBubble.x + bestBubble.w,
      y1: bestBubble.y + bestBubble.h
    } : { ...textBbox };

    return {
      id: idx,
      confidence: text.confidence,
      text_bbox: textBbox,
      bubble_bbox: bubbleBbox
    };
  });

  return {
    textRegions: textDetections,
    bubbleRegions: bubbleDetections,
    pairedRegions,
    inferenceTimeMs: totalInferenceTime,
    originalWidth: origW,
    originalHeight: origH
  };
}
