import fs from 'fs';
import { Jimp } from 'jimp';

async function jimpToDataUrl(jimpImg, mime = 'image/png') {
  const buffer = await jimpImg.getBuffer(mime);
  const base64 = buffer.toString('base64');
  return `data:${mime};base64,${base64}`;
}

async function runTest() {
  console.log('[API Test] Generating dummy page...');
  const page = new Jimp({ width: 800, height: 1200, color: 0xFFFFFFFF }); // White page
  const pageDataUrl = await jimpToDataUrl(page, 'image/jpeg');

  const sfxRegions = [
    { id: 'sfx_1', x: 250, y: 350, width: 100, height: 100, padding: 20 }
  ];

  console.log('[API Test] Sending POST /api/sfx/translate-page...');
  const res = await fetch('http://localhost:3002/api/sfx/translate-page', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      pageImage: pageDataUrl,
      sfxRegions,
      targetLang: 'English'
    })
  });

  if (!res.ok) {
    throw new Error(`API failed: ${res.status} ${await res.text()}`);
  }

  const result = await res.json();
  console.log('[API Test] Received response.');
  console.log(' - finalImage exists:', !!result.finalImage);
  
  if (result.finalImage) {
    const finalImgStr = result.finalImage.split(',')[1];
    const finalImg = await Jimp.read(Buffer.from(finalImgStr, 'base64'));
    console.log(` - finalImage dimensions: ${finalImg.bitmap.width}x${finalImg.bitmap.height}`);
    
    // Save it to inspect what the backend actually returned
    await finalImg.write('debug-api-final.jpg');
    console.log(' - Saved debug-api-final.jpg');
  } else {
    console.error(' - MISSING finalImage!');
  }
}

runTest().catch(console.error);
