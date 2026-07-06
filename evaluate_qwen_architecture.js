import fs from 'fs';
import { Jimp } from 'jimp';
import { callGrok, buildVisionUserMessage } from './backend/services/grokService.js';

// Re-use schemas but we will just manually parse for simplicity in script
async function runBenchmark() {
  const imgPath = 'C:/Users/ELITE/Desktop/ocr/tests/fixtures/base.jpg';
  const img = await Jimp.read(imgPath);
  
  // Resize to max 1000px height for detection (same as frontend)
  const detectImg = img.clone();
  if (detectImg.bitmap.height > 1000 || detectImg.bitmap.width > 1000) {
    if (detectImg.bitmap.height > detectImg.bitmap.width) {
      detectImg.resize({ h: 1000 });
    } else {
      detectImg.resize({ w: 1000 });
    }
  }

  const detectBuffer = await detectImg.getBuffer('image/jpeg');
  const detectBase64 = 'data:image/jpeg;base64,' + detectBuffer.toString('base64');

  const scaleY = img.bitmap.height / detectImg.bitmap.height;
  const scaleX = img.bitmap.width / detectImg.bitmap.width;

  console.log('=============================================');
  console.log(' PIPELINE 1: Gemini (Detect) + Qwen (OCR)');
  console.log('=============================================');

  const p1Start = Date.now();
  let geminiBoxes = [];

  const detectSystemPrompt = `You are a manga/manhwa text region detector.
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

  const detectUserMessage = buildVisionUserMessage(
    'Detect all text regions in this manga/manhwa page. Return a JSON array of bounding boxes.',
    detectBase64
  );

  console.log('--> Step 1a: Running Gemini 2.5 Pro for Detection...');
  try {
    const res = await callGrok(
      [{ role: 'system', content: detectSystemPrompt }, detectUserMessage],
      { model: 'google/gemini-2.5-pro', temperature: 0.3, maxTokens: 4096, responseFormat: { type: 'json_object' } }
    );
    let jsonStr = res.trim().replace(/^```(?:json)?\n?/i, '').replace(/\n?```$/i, '');
    geminiBoxes = JSON.parse(jsonStr).regions || [];
    console.log(`    Detected ${geminiBoxes.length} regions.`);
  } catch (err) {
    console.error('    Gemini Detection Failed:', err.message);
  }

  console.log('--> Step 1b: Running Qwen 2.5 VL 72b for OCR on each cropped region...');
  let p1Success = 0;
  for (let i = 0; i < geminiBoxes.length; i++) {
    const r = geminiBoxes[i];
    
    // Scale coords back to original image size
    const origX = Math.round(r.x * scaleX);
    const origY = Math.round(r.y * scaleY);
    const origW = Math.round(r.width * scaleX);
    const origH = Math.round(r.height * scaleY);

    const padX = Math.floor(origW * 0.1);
    const padY = Math.floor(origH * 0.1);

    const cropX = Math.max(0, origX - padX);
    const cropY = Math.max(0, origY - padY);
    const cropW = Math.max(1, Math.min(img.bitmap.width - cropX, origW + padX * 2));
    const cropH = Math.max(1, Math.min(img.bitmap.height - cropY, origH + padY * 2));

    const cropped = img.clone().crop({ x: cropX, y: cropY, w: cropW, h: cropH });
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

    try {
      const ocrResult = await callGrok(
        [{ role: 'system', content: ocrSystemPrompt }, ocrUserMessage],
        { model: 'qwen/qwen2.5-vl-72b-instruct', temperature: 0, maxTokens: 1024 }
      );
      let text = ocrResult.trim().replace(/^\`\`\`(?:text)?\s*/i, '').replace(/\s*\`\`\`\s*$/, '');
      if (text !== '[NO_TEXT]' && text.length > 0) {
        p1Success++;
      }
    } catch (e) {
      // ignore
    }
  }
  const p1Time = Date.now() - p1Start;
  console.log(`[Pipeline 1 Results] Regions: ${geminiBoxes.length} | OCR Success: ${p1Success}/${geminiBoxes.length} | Total Time: ${p1Time}ms\n`);


  console.log('=============================================');
  console.log(' PIPELINE 2: Qwen 2.5 Single-Pass (Detect + OCR)');
  console.log('=============================================');

  const p2Start = Date.now();
  let qwenCombinedBoxes = [];

  const combinedSystemPrompt = `You are an expert manga/manhwa text detector and OCR engine.
Your task is to identify ALL regions containing text in the provided comic page image, and simultaneously extract the text from each region.

You MUST respond with a valid JSON object containing a single key "regions" which maps to an array of objects.

Each region object must have these exact keys:
- "x": number (left edge, in pixels from the left of the image)
- "y": number (top edge, in pixels from the top of the image)
- "width": number (width of the text region in pixels)  
- "height": number (height of the text region in pixels)
- "type": string (one of: "speech", "thought", "narration", "sfx", "text")
- "text": string (the exact extracted text from the region, preserving line breaks exactly as they appear in the image)

Be thorough — find ALL text regions, even small ones.
Estimate coordinates as accurately as possible. Do NOT hallucinate repetitive grids.
If no text regions exist, return {"regions": []}`;

  const combinedUserMessage = buildVisionUserMessage(
    'Detect all text regions in this manga/manhwa page and extract the exact Korean text for each region. Return a JSON array.',
    detectBase64
  );

  console.log('--> Running Qwen 2.5 VL 72b for Single-Pass Detection & OCR...');
  try {
    const res2 = await callGrok(
      [{ role: 'system', content: combinedSystemPrompt }, combinedUserMessage],
      { model: 'qwen/qwen2.5-vl-72b-instruct', temperature: 0.3, maxTokens: 4096, responseFormat: { type: 'json_object' } }
    );
    let jsonStr2 = res2.trim().replace(/^```(?:json)?\n?/i, '').replace(/\n?```$/i, '');
    qwenCombinedBoxes = JSON.parse(jsonStr2).regions || [];
    console.log(`    Detected & Extracted ${qwenCombinedBoxes.length} regions.`);
  } catch (err) {
    console.error('    Qwen Combined Failed:', err.message);
  }
  
  const p2Time = Date.now() - p2Start;
  
  let p2ValidText = 0;
  qwenCombinedBoxes.forEach(r => {
    if (r.text && r.text !== '' && r.text !== '[NO_TEXT]') p2ValidText++;
  });

  console.log(`[Pipeline 2 Results] Regions: ${qwenCombinedBoxes.length} | Valid Text Extracted: ${p2ValidText}/${qwenCombinedBoxes.length} | Total Time: ${p2Time}ms\n`);

  console.log('=============================================');
  console.log(' COMPARISON SUMMARY');
  console.log('=============================================');
  console.log(`Pipeline 1 (Gemini + Qwen Crops): ${geminiBoxes.length} boxes, ${p1Success} OCR success, ${p1Time}ms`);
  console.log(`Pipeline 2 (Qwen Single-Pass)   : ${qwenCombinedBoxes.length} boxes, ${p2ValidText} OCR success, ${p2Time}ms`);
  
  console.log('\n--- Pipeline 2 Extracted Text Sample ---');
  qwenCombinedBoxes.slice(0, 5).forEach((r, idx) => {
    console.log(`Box ${idx+1} [${r.type}]: ${r.text.replace(/\n/g, '\\n')}`);
  });
}

runBenchmark();
