import { Router } from 'express';
import { callGrok, buildVisionUserMessage } from '../services/grokService.js';
import { callToriiAutoClean } from '../services/toriiService.js';
import { BubbleDetectionSchema } from '../schemas/aiSchemas.js';
import { Jimp } from 'jimp';

const router = Router();

// GROK VISION OCR ÔÇö Extract text from bubble crop images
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

// BUBBLE DETECTION ÔÇö Find text regions in full page
router.post('/detect-bubbles', async (req, res) => {
  const { image, provider } = req.body;
  if (!image) return res.status(400).json({ error: 'Image data URL is required.' });

  const activeProvider = provider || process.env.VISION_DETECTOR_PROVIDER || 'grok';
  
  // Calculate Payload Size
  const base64Data = image.split(',')[1];
  const payloadSizeBytes = Buffer.from(base64Data, 'base64').length;

  try {
    const result = await processDetectBubbles(image, provider);
    return res.json(result);
  } catch (err) {
    console.error('[OCRRoutes] Error:', err.message);
    return res.status(502).json({ error: err.message, raw: err.raw });
  }
});

// Extracted logic for reuse in Job Queue
export async function processDetectBubbles(image, provider, onProgress = () => {}) {
  const activeProvider = provider || process.env.VISION_DETECTOR_PROVIDER || 'grok';
  
  const base64Data = image.split(',')[1];

  onProgress(20, 'Tiling image for AI detection...');

  // 1. GRID TILER FOR TALL WEBTOONS
    // Qwen struggles with extreme aspect ratios (e.g. 1:15). We slice the image into 1000px blocks
    // and tile them into a roughly square grid (e.g. 3200x4000) for perfect bounding box accuracy.
    const buffer = Buffer.from(base64Data, 'base64');
    const jimpImage = await Jimp.read(buffer);
    const origW = jimpImage.bitmap.width;
    const origH = jimpImage.bitmap.height;
    
    const TILE_H = 1000;
    const numSlices = Math.ceil(origH / TILE_H);
    const cols = Math.ceil(Math.sqrt(numSlices));
    const rows = Math.ceil(numSlices / cols);
    let gridW = cols * origW;
    let gridH = rows * TILE_H;
    
    // Qwen2.5-VL providers may require image dimensions aligned to the model patch size (28).
    // We pad the composed grid to avoid provider-side processor failures.
    // Padding is applied only to the outer canvas and does not affect coordinate reconstruction.
    gridW = Math.ceil(gridW / 28) * 28;
    gridH = Math.ceil(gridH / 28) * 28;
    
    const grid = new Jimp({ width: gridW, height: gridH, color: 0xFFFFFFFF });
    for (let i = 0; i < numSlices; i++) {
      const yOffset = i * TILE_H;
      const h = Math.min(TILE_H, origH - yOffset);
      const slice = jimpImage.clone().crop({ x: 0, y: yOffset, w: origW, h: h });
      const col = i % cols;
      const row = Math.floor(i / cols);
      grid.composite(slice, col * origW, row * TILE_H);
    }
    
    const gridBuffer = await grid.getBuffer('image/jpeg');
    const gridDataUrl = `data:image/jpeg;base64,${gridBuffer.toString('base64')}`;

    // 2. COMBINED SINGLE-PASS PROMPT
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

Rules for OCR:
- Return ONLY the raw text found in the image.
- Preserve line breaks as they appear in the bubble.
- Do NOT translate the text.
- Be especially careful with similar-looking characters in Korean/Japanese.

Be thorough ÔÇö find ALL text regions, even small ones.
Estimate coordinates as accurately as possible. Do NOT hallucinate repetitive grids.
If no text regions exist, return {"regions": []}`;

    const userMessage = buildVisionUserMessage(
      'Detect all text regions in this manga/manhwa page and extract the text. Return a JSON array of bounding boxes.',
      gridDataUrl
    );

    const startTime = Date.now();
    
    const model = process.env.OCR_VISION_MODEL || 'qwen/qwen2.5-vl-72b-instruct';
    
    onProgress(50, 'AI request: Waiting for vision model inference...');
    
    const result = await callGrok(
      [{ role: 'system', content: systemPrompt }, userMessage],
      { model, temperature: 0, maxTokens: 16384, responseFormat: { type: 'json_object' } }
    );
    const detectionTime = Date.now() - startTime;

    onProgress(80, 'Parsing AI response...');

    // Parse JSON from response
    let regions = [];
    try {

      let jsonStr = result.trim();
      if (jsonStr.startsWith('```')) {
        jsonStr = jsonStr.replace(/^```(?:json)?\n?/i, '').replace(/\n?```$/i, '');
      }

      let rawResponse;
      try {
        rawResponse = JSON.parse(jsonStr);
      } catch (jsonErr) {
        console.error('[OCRRoutes] JSON.parse() FAILED:', jsonErr.message);
        
        // Attempt truncation recovery: try to close the JSON gracefully
        let recovered = false;
        
        // Strategy: find the last complete object (ends with '}') and close the array + object
        const lastCloseBrace = jsonStr.lastIndexOf('}');
        if (lastCloseBrace > 0) {
          const truncated = jsonStr.substring(0, lastCloseBrace + 1) + ']}';
          try {
            rawResponse = JSON.parse(truncated);
            recovered = true;
          } catch (_) {
            console.error('[OCRRoutes] Truncation recovery also failed.');
          }
        }
        
        if (!recovered) {
          // Save the raw failed response for debugging
          import('fs').then(fs => {
            fs.writeFileSync(`debug_failed_raw_response_${activeProvider}.txt`, result);
          }).catch(() => {});
          
          const errorObj = new Error('Model returned invalid JSON for bubble detection.');
          errorObj.raw = result.substring(0, 500);
          throw errorObj;
        }
      }
      
      // DEBUG: Save the raw detector response to disk
      import('fs').then(fs => {
        fs.writeFileSync(`debug_raw_detector_response_${activeProvider}.json`, JSON.stringify({ ...rawResponse, detection_time_ms: detectionTime }, null, 2));
      }).catch(err => console.error('Failed to save debug files:', err));

      const rawRegions = rawResponse.regions || [];
      if (rawRegions.length > 0) {
      }

      // Validate with Zod
      regions = BubbleDetectionSchema.parse(rawRegions);
    } catch (parseErr) {
      console.error('[OCRRoutes] Zod validation FAILED.');
      console.error('[OCRRoutes] Validation error:', parseErr.message);
      if (parseErr.issues) {
        console.error('[OCRRoutes] Zod issues:', JSON.stringify(parseErr.issues, null, 2));
      }
      
      // Save the failed response for debugging
      import('fs').then(fs => {
        fs.writeFileSync(`debug_failed_raw_response_${activeProvider}.txt`, result);
      }).catch(() => {});
      
      const errorObj = new Error('Model returned invalid JSON for bubble detection.');
      errorObj.raw = result.substring(0, 1000);
      throw errorObj;
    }

    // Un-map grid coordinates back to original image
    const normalized = regions.map(r => {
      const gx = r.x || 0;
      const gy = r.y || 0;
      const gw = r.width || 100;
      const gh = r.height || 50;

      // Determine which slice this region belongs to
      const col = Math.floor(gx / origW);
      const row = Math.floor(gy / TILE_H);
      const sliceIdx = row * cols + col;
      
      // Calculate original coordinates for the outer bubble
      const origX = gx % origW;
      const origY = sliceIdx * TILE_H + (gy % TILE_H);

      const mappedRegion = {
        x0: Math.round(origX),
        y0: Math.round(origY),
        x1: Math.round(origX + gw),
        y1: Math.round(origY + gh),
        type: r.type || 'speech',
        preview: r.preview || '',
        text: r.text || '',
        text_lines: r.text_lines || [],
        text_alignment: r.text_alignment || 'center',
        reading_direction: r.reading_direction || 'horizontal'
      };

      // If text_bbox is provided, unmap it too
      if (r.text_bbox) {
        const tx = r.text_bbox.x;
        const ty = r.text_bbox.y;
        const tw = r.text_bbox.width;
        const th = r.text_bbox.height;
        
        const tcol = Math.floor(tx / origW);
        const trow = Math.floor(ty / TILE_H);
        const tSliceIdx = trow * cols + tcol;
        
        const tOrigX = tx % origW;
        const tOrigY = tSliceIdx * TILE_H + (ty % TILE_H);
        
        mappedRegion.text_bbox = {
          x0: Math.round(tOrigX),
          y0: Math.round(tOrigY),
          x1: Math.round(tOrigX + tw),
          y1: Math.round(tOrigY + th)
        };
      } else {
        // Fallback to outer box
        mappedRegion.text_bbox = {
          x0: mappedRegion.x0,
          y0: mappedRegion.y0,
          x1: mappedRegion.x1,
          y1: mappedRegion.y1
        };
      }

      return mappedRegion;
    });

    
    // Save normalized response
    import('fs').then(fs => {
      fs.writeFileSync(`debug_normalized_response_${activeProvider}.json`, JSON.stringify(normalized, null, 2));
    }).catch(() => {});

    onProgress(95, 'Saving results...');
    return { regions: normalized, total_detected: normalized.length, detection_time_ms: detectionTime, provider: activeProvider };
}

router.post('/torii/auto-clean', async (req, res) => {
  const { image } = req.body;
  if (!image) return res.status(400).json({ error: 'Image data URL is required.' });

  try {
    const result = await callToriiAutoClean(image);
    return res.json(result);
  } catch (err) {
    console.error('[OCRRoutes] Torii error:', err.message);
    // Determine status code based on error message mapping
    const status = err.message.includes('not configured') ? 500 :
                   err.message.includes('timed out') ? 504 : 502;
    return res.status(status).json({ error: err.message });
  }
});

export default router;
