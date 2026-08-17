import { processSfxTranslation } from './backend/routes/sfxRoutes.js';
import { Jimp } from 'jimp';
import process from 'process';
import fs from 'fs';

process.loadEnvFile('.env');
process.env.DEBUG_SFX = 'true';
process.env.SFX_TEMPLATE_MARGIN = '40';

async function runRealPageTest() {
  console.log(`\\n--- Real Page SFX Test 2 (DEBUG_SFX=true) ---`);
  
  const pageImgPath = 'backend/projects/e4cf575b-6385-480d-ad56-3e5c70ed6e73/pages/page001/original.jpg';
  const pageImg = await Jimp.read(pageImgPath);
  const buffer = await pageImg.getBuffer('image/jpeg');
  const pageDataUrl = `data:image/jpeg;base64,${buffer.toString('base64')}`;
  
  const sfxRegions = [
    { id: 'real_sfx_1', x: 149, y: 10929, width: 515, height: 493, padding: 20 }
  ];

  const payload = {
    pageImage: pageDataUrl,
    sfxRegions,
    targetLang: 'English'
  };

  try {
    await processSfxTranslation(payload, (pct, msg) => {});
    console.log(`\\nPipeline completed successfully!`);
  } catch (err) {
    console.error(`Pipeline error:`, err);
  }
}

runRealPageTest().catch(console.error);
