import fs from 'fs';
import path from 'path';
import { Jimp } from 'jimp';
import { callGrok, buildVisionUserMessage } from './backend/services/grokService.js';
import { BubbleDetectionSchema } from './backend/schemas/aiSchemas.js';

async function runFullPageTest() {
  const imgPath = 'C:/Users/ELITE/Desktop/ocr/tests/fixtures/base.jpg';
  const img = await Jimp.read(imgPath);
  
  // Simulate Frontend Canvas Resizing (Max 1000px)
  if (img.bitmap.height > 1000 || img.bitmap.width > 1000) {
    if (img.bitmap.height > img.bitmap.width) {
      img.resize({ h: 1000 });
    } else {
      img.resize({ w: 1000 });
    }
  }

  const resizedBuffer = await img.getBuffer('image/jpeg');
  const imageBase64 = 'data:image/jpeg;base64,' + resizedBuffer.toString('base64');

  console.log('--- Step 1: Detect Regions (Grok 4.3) ---');
  const detectStart = Date.now();
  
  const systemPrompt = `You are a manga/manhwa text region detector.
Your task is to identify ALL regions containing text in the provided comic page image.
This includes speech bubbles, thought bubbles, narration boxes, sound effects, and any other text.

You MUST respond with a valid JSON object containing a single key "regions" which maps to an array of objects.

Each region object must have these exact keys:
- "x": number (left edge, in pixels from the left of the image)
- "y": number (top edge, in pixels from the top of the image)
- "width": number (width of the text region in pixels)  
- "height": number (height of the text region in pixels)
- "type": string (one of: "speech", "thought", "narration", "sfx", "text")
- "preview": string (first few characters of text you can see, or empty string)

Be thorough — find ALL text regions, even small ones.
Estimate coordinates as accurately as possible. Do NOT hallucinate repetitive grids.
If no text regions exist, return {"regions": []}`;

  const userMessage = buildVisionUserMessage(
    'Detect all text regions in this manga/manhwa page. Return a JSON array of bounding boxes.',
    imageBase64
  );

  let regions = [];
  try {
    const result = await callGrok(
      [{ role: 'system', content: systemPrompt }, userMessage],
      { model: 'x-ai/grok-4.3', temperature: 0.3, maxTokens: 4096, responseFormat: { type: 'json_object' } }
    );
    
    let jsonStr = result.trim();
    if (jsonStr.startsWith('\`\`\`')) {
      jsonStr = jsonStr.replace(/^\`\`\`(?:json)?\n?/i, '').replace(/\n?\`\`\`$/i, '');
    }
    const rawResponse = JSON.parse(jsonStr);
    regions = BubbleDetectionSchema.parse(rawResponse.regions || []);
  } catch (err) {
    console.error('Detection failed:', err.message);
    return;
  }

  const detectionTime = Date.now() - detectStart;
  console.log(`Detected ${regions.length} regions in ${detectionTime}ms.`);
  console.log('Regions:', JSON.stringify(regions, null, 2));

  console.log('\n--- Step 2: OCR Regions (Qwen 2.5 VL 72b Instruct) ---');
  let successCount = 0;
  let ocrTotalTime = 0;
  const ocrResults = [];

  for (let i = 0; i < regions.length; i++) {
    const r = regions[i];
    // Add 10% padding to crop to match frontend behavior
    const padX = Math.floor(r.width * 0.1);
    const padY = Math.floor(r.height * 0.1);
    
    const cropX = Math.max(0, r.x - padX);
    const cropY = Math.max(0, r.y - padY);
    const cropW = Math.max(1, Math.min(img.bitmap.width - cropX, r.width + padX * 2));
    const cropH = Math.max(1, Math.min(img.bitmap.height - cropY, r.height + padY * 2));

    const cropped = img.clone().crop({ x: cropX, y: cropY, w: cropW, h: cropH });
    cropped.write(`crop_${i}.jpg`, () => {});
    const buffer = await cropped.getBuffer('image/jpeg');
    const croppedBase64 = 'data:image/jpeg;base64,' + buffer.toString('base64');

    const ocrSystemPrompt = `You are an expert OCR engine for manga/manhwa/webtoon speech bubbles.
Your task is to extract text from the provided image with perfect accuracy.

Rules:
- Return ONLY the raw text found in the image, nothing else
- Preserve line breaks as they appear in the bubble
- Do NOT translate the text
- Do NOT add any explanation, labels, or commentary
- If the image contains no readable text, return exactly: [NO_TEXT]
- Handle stylized fonts, vertical text, and handwritten text
- For Korean text, be especially careful with similar-looking characters`;

    const ocrUserMessage = buildVisionUserMessage(
      `Extract all text from this speech bubble image. The text is in Korean.\n\nReturn only the raw extracted text.`,
      croppedBase64
    );

    const startOcr = Date.now();
    try {
      const ocrResult = await callGrok(
        [{ role: 'system', content: ocrSystemPrompt }, ocrUserMessage],
        { model: 'qwen/qwen2.5-vl-72b-instruct', temperature: 0, maxTokens: 1024 }
      );
      
      let text = ocrResult.trim();
      if (text.startsWith('\`\`\`')) {
        text = text.replace(/^\`\`\`(?:text)?\s*/i, '').replace(/\s*\`\`\`\s*$/, '');
      }

      const timeTaken = Date.now() - startOcr;
      ocrTotalTime += timeTaken;
      
      if (text !== '[NO_TEXT]' && text.length > 0) {
        successCount++;
        ocrResults.push({ id: i + 1, type: r.type, text: text, time: timeTaken });
      } else {
        ocrResults.push({ id: i + 1, type: r.type, text: '[FAILED/NO_TEXT]', time: timeTaken });
      }

    } catch (e) {
      console.error(`Region ${i + 1} OCR Failed:`, e.message);
      ocrResults.push({ id: i + 1, type: r.type, text: '[ERROR]', time: Date.now() - startOcr });
    }
  }

  console.log('\n--- Final Results ---');
  console.log(`Total Detected Regions: ${regions.length}`);
  console.log(`OCR Success Rate: ${((successCount / regions.length) * 100).toFixed(1)}% (${successCount}/${regions.length})`);
  console.log(`Total Processing Time: ${(detectionTime + ocrTotalTime) / 1000}s`);
  
  console.log('\n--- Extraction Samples ---');
  ocrResults.forEach(res => {
    console.log(`\nRegion ${res.id} (${res.type}) [${res.time}ms]:\n${res.text}`);
  });
}

runFullPageTest();
