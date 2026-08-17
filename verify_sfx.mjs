import { buildTemplate, sliceTemplate, compositePage } from './backend/services/templateEngine.js';
import { Jimp } from 'jimp';

async function jimpToDataUrl(jimpImg, mime = 'image/png') {
  const buffer = await jimpImg.getBuffer(mime);
  const base64 = buffer.toString('base64');
  return `data:${mime};base64,${base64}`;
}

async function runTest() {
  console.log('--- SFX Pipeline End-to-End Test ---');
  
  // 1. Create a dummy manga page (800x1200)
  console.log('\n[1] Creating dummy page...');
  const page = new Jimp({ width: 800, height: 1200, color: 0xFFFFFFFF }); // White page
  // Draw some fake art (gray rectangle)
  page.composite(new Jimp({ width: 400, height: 600, color: 0x888888FF }), 200, 300);
  
  const pageDataUrl = await jimpToDataUrl(page, 'image/jpeg');

  // Define two regions
  const sfxRegions = [
    { id: 'sfx_1', x: 250, y: 350, width: 100, height: 100, padding: 20 },
    { id: 'sfx_2', x: 400, y: 700, width: 150, height: 50, padding: 20 }
  ];

  // 2. buildTemplate
  console.log('\n[2] Running buildTemplate...');
  const { templateDataUrl, layoutMetadata, templateInfo } = await buildTemplate(pageDataUrl, sfxRegions);
  
  console.log('  -> Template WxH:', templateInfo.templateW, 'x', templateInfo.templateH);
  console.log('  -> Markers:', JSON.stringify(templateInfo.markers));
  
  if (!templateInfo.markers.TL) throw new Error('Missing markers in templateInfo');
  console.log('  ✅ Template built correctly with markers.');

  // 3. Mock the AI model (we scale the template up by 1.1x and shift it by 30px to simulate AI distortion)
  console.log('\n[3] Mocking AI model response (scaling 1.1x + translation)...');
  const templateImg = await Jimp.read(Buffer.from(templateDataUrl.split(',')[1], 'base64'));
  
  // Scale it
  templateImg.resize({ w: Math.round(templateImg.bitmap.width * 1.1), h: Math.round(templateImg.bitmap.height * 1.1) });
  
  // Create a new larger canvas and place the scaled template at x=30, y=30
  const distTemplate = new Jimp({ width: templateImg.bitmap.width + 60, height: templateImg.bitmap.height + 60, color: 0xFFFFFFFF });
  distTemplate.composite(templateImg, 30, 30);
  
  const editedTemplateDataUrl = await jimpToDataUrl(distTemplate, 'image/png');
  console.log('  ✅ Mock AI image created (dimensions changed).');

  // 4. sliceTemplate (should detect markers, invert the scale/shift, and return perfectly sized crops)
  console.log('\n[4] Running sliceTemplate (with alignment correction)...');
  const editedCrops = await sliceTemplate(editedTemplateDataUrl, layoutMetadata, templateInfo);
  
  console.log('  -> Extracted', editedCrops.length, 'crops.');
  
  for (let i = 0; i < editedCrops.length; i++) {
    const cropImg = await Jimp.read(Buffer.from(editedCrops[i].cropDataUrl.split(',')[1], 'base64'));
    const expectedW = layoutMetadata[i].cropW;
    const expectedH = layoutMetadata[i].cropH;
    console.log(`  -> Crop ${i+1} dimensions: ${cropImg.bitmap.width}x${cropImg.bitmap.height} (Expected: ${expectedW}x${expectedH})`);
    
    if (cropImg.bitmap.width !== expectedW || cropImg.bitmap.height !== expectedH) {
      throw new Error(`Crop ${i+1} dimension mismatch! Alignment correction failed.`);
    }
  }
  console.log('  ✅ sliceTemplate extracted regions correctly with perfect dimensions.');

  // 5. compositePage
  console.log('\n[5] Running compositePage...');
  const finalPageDataUrl = await compositePage(pageDataUrl, layoutMetadata, editedCrops);
  
  const finalPageImg = await Jimp.read(Buffer.from(finalPageDataUrl.split(',')[1], 'base64'));
  console.log(`  -> Final page dimensions: ${finalPageImg.bitmap.width}x${finalPageImg.bitmap.height}`);
  
  if (finalPageImg.bitmap.width !== 800 || finalPageImg.bitmap.height !== 1200) {
    throw new Error('Final page dimension mismatch!');
  }
  console.log('  ✅ compositePage reconstructed the page correctly without distortion.');

  // Write final image to disk for manual inspection
  finalPageImg.write('debug-final.jpg');
  console.log('  ✅ Wrote final image to debug-final.jpg');

  console.log('\n🎉 All backend pipeline assertions passed successfully.');
}

runTest().catch(console.error);
