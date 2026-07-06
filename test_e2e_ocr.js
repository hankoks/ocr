import fs from 'fs';
import path from 'path';
import { Jimp } from 'jimp';
import { callGrok, buildVisionUserMessage } from './backend/services/grokService.js';

async function runTest() {
  const imgPath = 'C:/Users/ELITE/Desktop/ocr/tests/fixtures/base.jpg';
  const img = await Jimp.read(imgPath);
  
  // Use a hardcoded bounding box that we know has text from base.jpg
  // For example, a speech bubble near y=2238 or y=3887
  const regions = [
    { name: 'Korean Text (Vertical)', x: 65, y: 2238, w: 350, h: 293, lang: 'Korean' },
    { name: 'SFX / Small Text', x: 249, y: 3886, w: 305, h: 157, lang: 'Korean' }
  ];

  const modelsToTest = [
    'qwen/qwen3.7-plus',
    'qwen/qwen3-vl-32b-instruct',
    'qwen/qwen2.5-vl-72b-instruct'
  ];

  console.log('Comparing Qwen OCR Engines...');

  for (const model of modelsToTest) {
    console.log(`\n================================`);
    console.log(`Testing Model: ${model}`);
    console.log(`================================`);
    
    for (const r of regions) {
      const cropped = img.clone().crop({ x: r.x, y: r.y, w: r.w, h: r.h });
      const buffer = await cropped.getBuffer('image/jpeg');
      const base64Image = 'data:image/jpeg;base64,' + buffer.toString('base64');

      const systemPrompt = `You are an expert OCR engine for manga/manhwa/webtoon speech bubbles.
Your task is to extract text from the provided image with perfect accuracy.

Rules:
- Return ONLY the raw text found in the image, nothing else
- Preserve line breaks as they appear in the bubble
- Do NOT translate the text
- Do NOT add any explanation, labels, or commentary
- If the image contains no readable text, return exactly: [NO_TEXT]
- Handle stylized fonts, vertical text, and handwritten text
- For ${r.lang} text, be especially careful with similar-looking characters`;

      const userMessage = buildVisionUserMessage(
        `Extract all text from this speech bubble image. The text is in ${r.lang}.\n\nReturn only the raw extracted text.`,
        base64Image
      );

      const start = Date.now();
      try {
        const result = await callGrok(
          [{ role: 'system', content: systemPrompt }, userMessage],
          { model: model, temperature: 0, maxTokens: 1024 }
        );
        
        let extractedText = result.trim();
        if (extractedText.startsWith('\`\`\`')) {
          extractedText = extractedText.replace(/^\`\`\`(?:text)?\s*/i, '').replace(/\s*\`\`\`\s*$/, '');
        }
        
        console.log(`--- Region: ${r.name} ---`);
        console.log(`Time: ${Date.now() - start}ms`);
        console.log(`Extracted Text:\n${extractedText}\n`);
      } catch (e) {
        console.error(`--- Region: ${r.name} Failed ---`, e.message);
      }
    }
  }
}

runTest();
