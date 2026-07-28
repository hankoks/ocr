import { Router } from 'express';
import { callGrok, buildVisionUserMessage } from '../services/grokService.js';
import { callToriiAutoClean } from '../services/toriiService.js';
import { applyInpaint } from '../services/inpaintService.js';
import { BubbleDetectionSchema, BubbleRegionSchema } from '../schemas/aiSchemas.js';
import { Jimp } from 'jimp';
import { jsonrepair } from 'jsonrepair';

const router = Router();

function diceCoefficient(str1, str2) {
  if (!str1 || !str2 || str1.length < 2 || str2.length < 2) return 0;
  let bigrams1 = [];
  for (let i = 0; i < str1.length - 1; i++) bigrams1.push(str1.substring(i, i + 2));
  let bigrams2 = [];
  for (let i = 0; i < str2.length - 1; i++) bigrams2.push(str2.substring(i, i + 2));
  
  let intersection = 0;
  let i = 0, j = 0;
  bigrams1.sort();
  bigrams2.sort();
  while (i < bigrams1.length && j < bigrams2.length) {
    if (bigrams1[i] === bigrams2[j]) {
      intersection++;
      i++;
      j++;
    } else if (bigrams1[i] < bigrams2[j]) {
      i++;
    } else {
      j++;
    }
  }
  return (2.0 * intersection) / (bigrams1.length + bigrams2.length);
}

async function processInParallel(items, concurrencyLimit, asyncFn) {
  const results = new Array(items.length);
  let currentIndex = 0;
  
  const worker = async () => {
    while (currentIndex < items.length) {
      const index = currentIndex++;
      results[index] = await asyncFn(items[index], index);
    }
  };
  
  const workers = Array.from({ length: Math.min(concurrencyLimit, items.length) }, () => worker());
  await Promise.all(workers);
  return results;
}

// GROK VISION OCR — Extract text from bubble crop images
router.post('/grok/ocr', async (req, res) => {
  const { image, language, context } = req.body;
  if (!image) return res.status(400).json({ error: 'Image data URL is required.' });

  try {
    const langHint = language || 'Korean';
    const contextHint = context ? `\nAdditional context: ${context}` : '';

    const systemPrompt = `You are an expert OCR engine for manga/manhwa/webtoon speech bubbles.
Your task is to extract text from the provided image with perfect accuracy.

Rules:
- Return ONLY the raw text found in the image, nothing else
- Preserve line breaks as they appear in the bubble
- Do NOT translate the text
- Do NOT add any explanation, labels, or commentary
- If the image contains no readable text, return exactly: [NO_TEXT]
- Handle stylized fonts, vertical text, and handwritten text
- For ${langHint} text, be especially careful with similar-looking characters`;

    const userMessage = buildVisionUserMessage(
      `Extract all text from this speech bubble image. The text is in ${langHint}.${contextHint}\n\nReturn only the raw extracted text.`,
      image
    );

    const result = await callGrok(
      [{ role: 'system', content: systemPrompt }, userMessage],
      { model: process.env.OCR_VISION_MODEL || 'qwen/qwen2.5-vl-72b-instruct', temperature: 0, maxTokens: 1024 }
    );

    let extractedText = result.trim();
    if (extractedText.startsWith('```')) {
      extractedText = extractedText.replace(/^```(?:text)?\s*/i, '').replace(/\s*```\s*$/, '');
    }

    return res.json({ text: extractedText, confidence: 95, source: 'grok_vision' });
  } catch (err) {
    console.error('[OCRRoutes] Error:', err.message);
    return res.status(502).json({ error: err.message });
  }
});

// BUBBLE DETECTION — Find text regions in full page
router.post('/detect-bubbles', async (req, res) => {
  const { image, provider } = req.body;
  if (!image) return res.status(400).json({ error: 'Image data URL is required.' });

  try {
    const result = await processDetectBubbles(image, provider);
    return res.json(result);
  } catch (err) {
    console.error('[OCRRoutes] Error:', err.message);
    return res.status(502).json({ error: err.message, raw: err.raw });
  }
});

export async function processDetectBubbles(image, provider, onProgress = () => {}) {
  const activeProvider = provider || process.env.VISION_DETECTOR_PROVIDER || 'grok';
  const base64Data = image.split(',')[1];

  onProgress(10, 'Tiling image for AI detection...');

  const buffer = Buffer.from(base64Data, 'base64');
  const jimpImage = await Jimp.read(buffer);
  const origW = jimpImage.bitmap.width;
  const origH = jimpImage.bitmap.height;

  const systemPrompt = `You are a manga/manhwa text region detector AND OCR engine.
Your task is to identify ALL regions containing text in the provided comic page AND extract the text within them.
This includes speech bubbles, thought bubbles, narration boxes, sound effects, and any other text.

You MUST respond with a valid JSON object containing a single key "regions" which maps to an array of objects.

Each region object must have these exact keys:
- "x", "y", "width", "height": numbers (bounding box of the ENTIRE bubble/container, in pixels)
- "text_bbox": object with "x", "y", "width", "height" (tight bounding box of ONLY the text characters, in pixels)
- "type": string (one of: "speech", "thought", "narration", "sfx", "text")
- "text": string (the exact text extracted from this region, preserving line breaks)
- "text_lines": array of strings (the text split into lines as they visually appear)
- "text_alignment": string ("left", "center", "right", or "justify")
- "reading_direction": string ("horizontal" or "vertical")
- "preview": string (first few characters of text you can see)

CRITICAL RULES FOR OCR:
1. Return ONLY the raw text found in the image.
2. Preserve line breaks as they appear in the bubble.
3. Do NOT translate the text.
4. Be especially careful with similar-looking characters in Korean/Japanese.
5. CRITICAL FOR SFX: Do NOT translate Sound Effects (SFX) into English onomatopoeia (e.g. do not output "Boom", "Fwoosh", "Molotov", etc.). You MUST extract the exact native characters (Korean/Japanese) drawn in the image.
6. NEVER generate duplicate empty regions. If a region contains no readable text, return it only if you are confident it is a real speech bubble; otherwise omit duplicate hallucinated regions.
7. ABSOLUTELY NO DUPLICATES: Once you have extracted a text region, DO NOT output it again. NEVER output duplicate array elements for the same speech bubble. Move on to the next distinct bubble.
8. CRITICAL: Do NOT exceed 15 text regions per image slice. If there are more, only return the 15 most prominent regions.

Be thorough — find ALL text regions, even small ones.
Estimate coordinates as accurately as possible. Do NOT hallucinate repetitive grids.
If no valid text regions exist, return {"regions": []}`;

  const model = process.env.OCR_VISION_MODEL || 'qwen/qwen2.5-vl-72b-instruct';

  let allNormalizedRegions = [];
  let totalDetectionTimeMs = 0;
  let totalSlicingTimeMs = 0;
  let totalParsingTimeMs = 0;
  
  const TILE_H = 1000;
  const STEP_Y = 850;
  const numSlices = Math.ceil((origH - TILE_H) / STEP_Y) + 1 > 0 ? Math.ceil((origH - TILE_H) / STEP_Y) + 1 : 1;

  const pipelineStart = Date.now();

  let completedSlices = 0;
  const sliceTasks = Array.from({ length: numSlices }, (_, i) => i);

  const results = await processInParallel(sliceTasks, 5, async (i) => {
    const sliceStart = Date.now();
    const yOffset = i * STEP_Y;
    const h = Math.min(TILE_H, origH - yOffset);

    const slice = jimpImage.clone().crop({ x: 0, y: yOffset, w: origW, h: h });
    const sliceBuffer = await slice.getBuffer('image/jpeg');
    const sliceDataUrl = `data:image/jpeg;base64,${sliceBuffer.toString('base64')}`;
    const slicingTime = Date.now() - sliceStart;

    const userMessage = buildVisionUserMessage(
      'Detect all text regions in this manga/manhwa page and extract the text. Return a JSON array of bounding boxes using absolute pixels.',
      sliceDataUrl
    );

    const startTime = Date.now();
    let resultObj;
    try {
      resultObj = await callGrok(
        [{ role: 'system', content: systemPrompt }, userMessage],
        { 
          model, 
          temperature: 0.1,
          maxTokens: 8192, 
          responseFormat: { type: 'json_object' },
          returnFullResponse: true
        }
      );
    } catch (apiErr) {
      console.error(`[OCRRoutes] API call failed on slice ${i}:`, apiErr);
      throw apiErr;
    }
    const detectionTime = Date.now() - startTime;

    const parseStart = Date.now();
    let jsonStr = resultObj.content.trim();
    if (jsonStr.startsWith('```')) {
      jsonStr = jsonStr.replace(/^```(?:json)?\n?/i, '').replace(/\n?```$/i, '');
    }

    let rawResponse;
    try {
      rawResponse = JSON.parse(jsonStr);
    } catch (jsonErr) {
      try {
        const repaired = jsonrepair(jsonStr);
        rawResponse = JSON.parse(repaired);
      } catch (repairErr) {
        throw new Error(`Model returned invalid JSON on slice ${i} and recovery failed.`);
      }
    }

    const rawRegions = rawResponse.regions || [];
    let validRegions = [];
    
    if (Array.isArray(rawRegions)) {
      for (const region of rawRegions) {
        try {
          const valid = BubbleRegionSchema.parse(region);
          validRegions.push(valid);
        } catch (parseErr) {}
      }
    }

    const normalized = validRegions.map(r => {
      const mappedRegion = {
        x0: Math.round(r.x || 0),
        y0: Math.round((r.y || 0) + yOffset),
        x1: Math.round((r.x || 0) + (r.width || 100)),
        y1: Math.round((r.y || 0) + (r.height || 50) + yOffset),
        type: r.type || 'speech',
        preview: r.preview || '',
        text: r.text || '',
        text_lines: r.text_lines || [],
        text_alignment: r.text_alignment || 'center',
        reading_direction: r.reading_direction || 'horizontal'
      };

      if (r.text_bbox) {
        mappedRegion.text_bbox = {
          x0: Math.round(r.text_bbox.x),
          y0: Math.round(r.text_bbox.y + yOffset),
          x1: Math.round(r.text_bbox.x + r.text_bbox.width),
          y1: Math.round(r.text_bbox.y + r.text_bbox.height + yOffset)
        };
      } else {
        mappedRegion.text_bbox = {
          x0: mappedRegion.x0,
          y0: mappedRegion.y0,
          x1: mappedRegion.x1,
          y1: mappedRegion.y1
        };
      }
      return mappedRegion;
    });

    const parsingTime = Date.now() - parseStart;
    
    completedSlices++;
    onProgress(10 + Math.round((completedSlices / numSlices) * 80), `Processed slice ${completedSlices} of ${numSlices}...`);

    return { normalized, slicingTime, detectionTime, parsingTime };
  });

  for (const res of results) {
    if (res) {
      allNormalizedRegions.push(...res.normalized);
      totalSlicingTimeMs += res.slicingTime;
      totalDetectionTimeMs += res.detectionTime;
      totalParsingTimeMs += res.parsingTime;
    }
  }

  const dedupStart = Date.now();
  const deduplicatedRegions = [];
  
  for (const region of allNormalizedRegions) {
    let isDuplicate = false;

    for (const existing of deduplicatedRegions) {
      const x_left = Math.max(region.x0, existing.x0);
      const y_top = Math.max(region.y0, existing.y0);
      const x_right = Math.min(region.x1, existing.x1);
      const y_bottom = Math.min(region.y1, existing.y1);

      if (x_right < x_left || y_bottom < y_top) continue;

      const intersectionArea = (x_right - x_left) * (y_bottom - y_top);
      const regionArea = (region.x1 - region.x0) * (region.y1 - region.y0);
      const existingArea = (existing.x1 - existing.x0) * (existing.y1 - existing.y0);
      const unionArea = regionArea + existingArea - intersectionArea;

      const iou = intersectionArea / unionArea;
      const ioMin = intersectionArea / Math.min(regionArea, existingArea);

      const clean1 = (region.text || '').replace(/\s+/g, '');
      const clean2 = (existing.text || '').replace(/\s+/g, '');
      const isSubstring = clean1 && clean2 && (clean1.includes(clean2) || clean2.includes(clean1));
      const isFuzzyMatch = diceCoefficient(clean1, clean2) > 0.6;
      const isTextSimilar = isSubstring || isFuzzyMatch;

      if (iou > 0.70 || (ioMin > 0.60 && isTextSimilar)) {
        isDuplicate = true;
        if ((region.text || '').length > (existing.text || '').length) {
           existing.text = region.text;
           existing.text_lines = region.text_lines;
        }
        break;
      }
    }

    if (!isDuplicate) {
      deduplicatedRegions.push(region);
    }
  }
  const totalDedupTimeMs = Date.now() - dedupStart;

  console.log(`\n=== DEBUG DEDUPLICATION ===`);
  console.log(`Total regions BEFORE deduplication: ${allNormalizedRegions.length}`);
  console.log(`Total regions AFTER deduplication: ${deduplicatedRegions.length}`);
  console.log(`Removed ${allNormalizedRegions.length - deduplicatedRegions.length} duplicates.`);
  console.log(`\n=== OCR PIPELINE PROFILING ===`);
  console.log(`Total Slicing Time: ${totalSlicingTimeMs} ms`);
  console.log(`Total Model Inference Time (sum): ${totalDetectionTimeMs} ms`);
  console.log(`Total JSON Parsing & Mapping Time: ${totalParsingTimeMs} ms`);
  console.log(`Total Deduplication Time: ${totalDedupTimeMs} ms`);
  console.log(`Total Overall Wall-Clock Time: ${Date.now() - pipelineStart} ms\n`);

  onProgress(95, 'Saving results...');
  return {
    regions: deduplicatedRegions,
    total_detected: deduplicatedRegions.length,
    detection_time_ms: totalDetectionTimeMs,
    provider: activeProvider
  };
}

router.post('/torii/auto-clean', async (req, res) => {
  const { image } = req.body;
  if (!image) return res.status(400).json({ error: 'Image data URL is required.' });

  try {
    const result = await callToriiAutoClean(image);
    return res.json(result);
  } catch (err) {
    console.error('[OCRRoutes] Torii error:', err.message);
    const status = err.message.includes('not configured') ? 500 :
                   err.message.includes('timed out') ? 504 : 502;
    return res.status(status).json({ error: err.message });
  }
});

router.post('/inpaint/apply', async (req, res) => {
  const { image, mask } = req.body;
  if (!image || !mask) return res.status(400).json({ error: 'Image and mask data URLs are required.' });

  try {
    const result = await applyInpaint(image, mask);
    return res.json({ result });
  } catch (err) {
    console.error('[OCRRoutes] Inpaint error:', err.message);
    const status = err.message.includes('timed out') ? 504 : 502;
    return res.status(status).json({ error: err.message });
  }
});

export default router;
