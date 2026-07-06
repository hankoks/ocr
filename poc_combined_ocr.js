import fs from 'fs';
import path from 'path';
import { chromium } from 'playwright';
const envContent = fs.readFileSync('C:/Users/ELITE/Desktop/ocr/.env', 'utf8');
const keyMatch = envContent.match(/^OPENROUTER_API_KEY=(.*)$/m);
const apiKey = keyMatch ? keyMatch[1].trim() : '';

const ARTIFACTS_PATH = 'C:/Users/ELITE/.gemini/antigravity-ide/brain/1dc5a2f4-94d6-4e75-b8e9-a58320ed6fef';

const systemPrompt = `You are a manga/manhwa text region detector and OCR engine.
Your task is to identify ALL regions containing text in the provided comic page image chunk, and extract the text from them accurately.
This includes speech bubbles, thought bubbles, narration boxes, sound effects (SFX), vertical text, small text, handwritten text, and decorative text.

You MUST respond with a valid JSON object containing exactly these two keys:
1. "regions": an array of region objects.
2. "total_detected": an integer representing the total number of text regions found.

Each region object must have these exact keys:
- "text": string (the exact text extracted from the region, transcribed in its original language, e.g., Korean)
- "type": string (one of: "speech", "thought", "narration", "sfx", "text")
- "x0": number (left edge, in pixels from the left of the chunk image)
- "y0": number (top edge, in pixels from the top of the chunk image)
- "x1": number (right edge, in pixels from the left of the chunk image)
- "y1": number (bottom edge, in pixels from the top of the chunk image)

Estimate coordinates as accurately as possible. Be thorough — find ALL text regions, even small ones.
If no text regions exist, return {"regions": [], "total_detected": 0}`;

async function runCombinedOCR(base64Image) {
  const messages = [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: [
      { type: 'text', text: 'Detect all text regions in this image chunk and extract their text. Return a JSON array.' },
      { type: 'image_url', image_url: { url: base64Image } }
    ]}
  ];

  const res = await fetch(`https://openrouter.ai/api/v1/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model: 'google/gemini-2.5-pro',
      messages,
      temperature: 0.3,
      max_tokens: 4096,
      response_format: { type: 'json_object' }
    })
  });

  if (!res.ok) {
    console.error('Failed API call:', await res.text());
    return null;
  }

  const data = await res.json();
  const content = data.choices[0].message.content;
  let cleanContent = content.trim();
  if (cleanContent.startsWith('```')) {
      cleanContent = cleanContent.replace(/^```(?:json)?\n?/i, '').replace(/\n?```$/i, '');
  }
  return JSON.parse(cleanContent);
}

(async () => {
  const filePath = 'C:/Users/ELITE/Desktop/ocr/tests/fixtures/base.jpg';
  const imageBuf = fs.readFileSync(filePath);
  const base64Image = 'data:image/jpeg;base64,' + imageBuf.toString('base64');
  
  console.log('Generating chunks via Playwright...');
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.setContent(`<img id="bg" src="${base64Image}" onload="window.imageLoaded = true;" />`);
  await page.waitForFunction(() => window.imageLoaded === true);
  
  const dims = await page.evaluate(() => {
    const img = document.getElementById('bg');
    return { width: img.naturalWidth, height: img.naturalHeight };
  });

  const CHUNK_HEIGHT = 1000;
  const OVERLAP = 200;
  const STRIDE = CHUNK_HEIGHT - OVERLAP;

  const chunks = [];
  for (let y = 0; y < dims.height; y += STRIDE) {
    const height = Math.min(CHUNK_HEIGHT, dims.height - y);
    const chunkData = await page.evaluate(({ y, height, width }) => {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      const img = document.getElementById('bg');
      ctx.drawImage(img, 0, y, width, height, 0, 0, width, height);
      return canvas.toDataURL('image/png');
    }, { y, height, width: dims.width });
    chunks.push({ y, data: chunkData, index: chunks.length });
    if (y + height >= dims.height) break;
  }
  await browser.close();

  console.log(`\n--- Running Combined Detection + OCR Proof of Concept ---\n`);
  let totalRegionsFound = 0;
  let chunkCounts = [];

  for (let i = 0; i < chunks.length; i++) {
    console.log(`Evaluating Chunk ${i+1}/${chunks.length}...`);
    const start = Date.now();
    const result = await runCombinedOCR(chunks[i].data);
    const ms = Date.now() - start;

    if (result && result.regions) {
      const count = result.regions.length;
      totalRegionsFound += count;
      chunkCounts.push(count);
      
      const savePath = path.join(ARTIFACTS_PATH, `poc_chunk_${i}_raw_response.json`);
      fs.writeFileSync(savePath, JSON.stringify(result, null, 2));

      console.log(`[Chunk ${i}] Found ${count} regions in ${ms}ms.`);
      if (count > 0) {
        console.log(`[Chunk ${i}] Example Text: "${result.regions[0].text}"`);
      }
    } else {
      console.log(`[Chunk ${i}] Failed to parse or 0 regions found.`);
      chunkCounts.push(0);
    }
  }

  console.log('\n--- POC RESULTS ---');
  console.log(`Total Detected Regions (Unmerged): ${totalRegionsFound}`);
  console.log(`Avg Regions Per Chunk: ${(totalRegionsFound / chunks.length).toFixed(1)}`);
  console.log(`Max Regions in a single chunk: ${Math.max(...chunkCounts)}`);
  console.log(`Chunks with 0 regions: ${chunkCounts.filter(c => c === 0).length}`);

})();
