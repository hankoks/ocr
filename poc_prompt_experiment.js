import fs from 'fs';
import path from 'path';
import { Jimp } from 'jimp';
import { callGrok, buildVisionUserMessage } from './backend/services/grokService.js';


const IMG_PATH = 'tests/fixtures/base.jpg';
const OUT_PATH = 'debug_enhanced_prompt_response.json';

async function run() {
  console.log(`Loading image from ${IMG_PATH}...`);
  const buffer = fs.readFileSync(IMG_PATH);
  const jimpImage = await Jimp.read(buffer);
  
  const origW = jimpImage.bitmap.width;
  const origH = jimpImage.bitmap.height;
  
  const TILE_H = 1000;
  const numSlices = Math.ceil(origH / TILE_H);
  const cols = Math.ceil(Math.sqrt(numSlices));
  const rows = Math.ceil(numSlices / cols);
  const gridW = cols * origW;
  const gridH = rows * TILE_H;
  
  console.log(`Grid Tiler: Orig ${origW}x${origH} -> ${numSlices} slices -> Grid ${gridW}x${gridH} (${cols}x${rows})`);
  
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

  const enhancedPrompt = `You are a manga/manhwa text region detector AND OCR engine.
Your task is to identify ALL regions containing text in the provided comic page AND extract the text within them.

You MUST respond with a valid JSON object containing a single key "regions" which maps to an array of objects.

Each region object must have these exact keys:
- "x", "y", "width", "height": numbers (bounding box of the ENTIRE bubble/container, in pixels)
- "text_bbox": object with "x", "y", "width", "height". CRITICAL INSTRUCTION: This must be the TIGHTEST possible bounding box touching the absolute visual edges of the text characters. DO NOT hallucinate a standard padding or inset margin. DO NOT simply subtract 10 or 20 pixels from the outer bbox. Look closely at the actual ink of the letters and anchor the coordinates to the visual boundaries of the words.
- "type": string (one of: "speech", "thought", "narration", "sfx", "text")
- "text": string (the exact text extracted from this region, preserving line breaks)
- "text_lines": array of strings
- "text_alignment": string ("left", "center", "right", or "justify")
- "reading_direction": string ("horizontal" or "vertical")
- "preview": string (first few characters of text you can see)

Rules for OCR:
- Return ONLY the raw text found in the image.
- Preserve line breaks as they appear in the bubble.
- Do NOT translate the text.

Be thorough — find ALL text regions, even small ones.
Estimate coordinates as accurately as possible. Do NOT hallucinate repetitive grids.
If no text regions exist, return {"regions": []}`;

  const userMessage = buildVisionUserMessage(
    'Detect all text regions in this manga/manhwa page and extract the text. Return a JSON array of bounding boxes.',
    gridDataUrl
  );

  console.log('Sending request to Qwen with ENHANCED prompt...');
  const startTime = Date.now();
  
  const model = process.env.OCR_VISION_MODEL || 'qwen/qwen2.5-vl-72b-instruct';
  const result = await callGrok(
    [{ role: 'system', content: enhancedPrompt }, userMessage],
    { model, temperature: 0, maxTokens: 16384, responseFormat: { type: 'json_object' } }
  );
  
  console.log(`Qwen responded in ${Date.now() - startTime}ms.`);
  
  let jsonStr = result.trim();
  if (jsonStr.startsWith('```')) {
    jsonStr = jsonStr.replace(/^```(?:json)?\n?/i, '').replace(/\n?```$/i, '');
  }
  
  const rawResponse = JSON.parse(jsonStr);
  fs.writeFileSync(OUT_PATH, JSON.stringify(rawResponse, null, 2));
  console.log(`Saved enhanced output to ${OUT_PATH}`);
  
  // Quick analysis of first few regions
  console.log('\n--- Quick Analysis ---');
  const regions = rawResponse.regions || [];
  for (let i = 0; i < Math.min(5, regions.length); i++) {
    const r = regions[i];
    if (r.text_bbox) {
      const topPadding = r.text_bbox.y - r.y;
      const leftPadding = r.text_bbox.x - r.x;
      console.log(`Region ${i + 1} (${r.type}):`);
      console.log(`  Bbox:      ${r.width}x${r.height}`);
      console.log(`  Text_Bbox: ${r.text_bbox.width}x${r.text_bbox.height}`);
      console.log(`  Padding:   Top=${topPadding}px, Left=${leftPadding}px`);
    }
  }
}

run().catch(console.error);
