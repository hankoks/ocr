import { buildTemplate, sliceTemplate, compositePage, dataUrlToJimp, jimpToDataUrl } from './backend/services/templateEngine.js';
import { callOpenRouterImage } from './backend/services/openRouterService.js';
import { Jimp } from 'jimp';
import process from 'process';

process.loadEnvFile('.env');
process.env.DEBUG_SFX = 'false';

function buildSfxPrompt(targetLang, sfxCount) {
  return `Translate ${sfxCount} regions to ${targetLang}. Preserve exactly.`;
}

async function verifyDiff(origImg, finalImg, regions, pageW, pageH) {
  let diffCount = 0;
  
  // Create a mask of the edited regions (including padding)
  const mask = new Uint8Array(pageW * pageH);
  for (const r of regions) {
    const pad = r.padding ?? 20;
    const x0 = Math.max(0, Math.round(r.x - pad));
    const y0 = Math.max(0, Math.round(r.y - pad));
    const x1 = Math.min(pageW - 1, Math.round(r.x + r.width + pad));
    const y1 = Math.min(pageH - 1, Math.round(r.y + r.height + pad));
    
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        mask[y * pageW + x] = 1;
      }
    }
  }
  
  for (let y = 0; y < pageH; y++) {
    for (let x = 0; x < pageW; x++) {
      if (mask[y * pageW + x] === 1) continue; // inside an edited region
      
      const idx = (y * pageW + x) * 4;
      const r1 = origImg.bitmap.data[idx];
      const g1 = origImg.bitmap.data[idx+1];
      const b1 = origImg.bitmap.data[idx+2];
      
      const r2 = finalImg.bitmap.data[idx];
      const g2 = finalImg.bitmap.data[idx+1];
      const b2 = finalImg.bitmap.data[idx+2];
      
      if (r1 !== r2 || g1 !== g2 || b1 !== b2) {
        diffCount++;
      }
    }
  }
  return diffCount;
}

async function runRegression(sfxCount) {
  console.log(`\\n--- Regression Test: ${sfxCount} SFX ---`);
  
  const pageImgOrig = await Jimp.read('crop_3.jpg');
  const pageImg = pageImgOrig.clone();
  
  // Generate pseudo-regions
  const sfxRegions = [];
  for (let i = 0; i < sfxCount; i++) {
    sfxRegions.push({ id: `${i+1}`, x: 10 + i * 10, y: 10 + i * 20, width: 100, height: 40 });
  }

  // 1. buildTemplate
  const t0 = performance.now();
  const { templateImg, layoutMetadata, templateInfo } = await buildTemplate(pageImg, sfxRegions);
  const t1 = performance.now();
  
  const templateDataUrl = await jimpToDataUrl(templateImg, 'image/png');

  // 2. Gemini
  const t2 = performance.now();
  const prompt = buildSfxPrompt('English', sfxCount);
  const { resultImageDataUrl } = await callOpenRouterImage(
    templateDataUrl, prompt, 'google/gemini-3.1-flash-lite-image', { timeoutMs: 240000 }
  );
  const t3 = performance.now();
  
  const editedTemplateImg = await dataUrlToJimp(resultImageDataUrl);

  // 3. sliceTemplate
  const t4 = performance.now();
  const editedCrops = await sliceTemplate(editedTemplateImg, layoutMetadata, templateInfo);
  const t5 = performance.now();

  // 4. compositePage
  const t6 = performance.now();
  const finalPageImg = await compositePage(pageImg, layoutMetadata, editedCrops);
  const t7 = performance.now();

  // Verify
  const diffCount = await verifyDiff(pageImgOrig, finalPageImg, sfxRegions, pageImg.bitmap.width, pageImg.bitmap.height);
  
  console.log(`[Performance]`);
  console.log(`  Template Size: ${templateImg.bitmap.width}x${templateImg.bitmap.height}`);
  console.log(`  Gemini Size:   ${editedTemplateImg.bitmap.width}x${editedTemplateImg.bitmap.height}`);
  console.log(`  buildTemplate: ${(t1 - t0).toFixed(2)} ms`);
  console.log(`  Gemini:        ${(t3 - t2).toFixed(2)} ms`);
  console.log(`  sliceTemplate: ${(t5 - t4).toFixed(2)} ms`);
  console.log(`  compositePage: ${(t7 - t6).toFixed(2)} ms`);
  console.log(`[Verification]`);
  console.log(`  Differences outside SFX regions: ${diffCount} pixels`);
  
  if (diffCount > 0) throw new Error("Pixels modified outside regions!");
}

async function runAll() {
  await runRegression(1);
  await runRegression(5);
  await runRegression(6);
  console.log('\\nAll tests passed successfully.');
}

runAll().catch(console.error);
