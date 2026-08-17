import { buildTemplate, sliceTemplate, compositePage } from './backend/services/templateEngine.js';
import { Jimp } from 'jimp';

async function jimpToDataUrl(jimpImg, mime = 'image/jpeg') {
  const buffer = await jimpImg.getBuffer(mime);
  const base64 = buffer.toString('base64');
  return `data:${mime};base64,${base64}`;
}

async function run() {
  // Create dummy white page
  console.log('Creating dummy page...');
  const page = new Jimp({ width: 800, height: 1200, color: 0xFFFFFFFF });
  const pageDataUrl = await jimpToDataUrl(page, 'image/jpeg');

  const sfxRegions = [{ id: '1', x: 100, y: 100, width: 200, height: 100 }];

  console.log('Running buildTemplate...');
  const { templateDataUrl, layoutMetadata, templateInfo } = await buildTemplate(pageDataUrl, sfxRegions);

  // Mock Gemini output: Just draw a black box on the template to simulate an edit
  console.log('Mocking Gemini output...');
  const tmplImg = await Jimp.read(Buffer.from(templateDataUrl.split(',')[1], 'base64'));
  // Draw a red box in the middle of the crop area
  tmplImg.scan(100, 50, 50, 50, function(x, y, idx) {
    this.bitmap.data[idx + 0] = 255;
    this.bitmap.data[idx + 1] = 0;
    this.bitmap.data[idx + 2] = 0;
    this.bitmap.data[idx + 3] = 255;
  });
  const mockResultDataUrl = await jimpToDataUrl(tmplImg, 'image/png');

  console.log('Running sliceTemplate...');
  const editedCrops = await sliceTemplate(mockResultDataUrl, layoutMetadata, templateInfo);

  console.log('Running compositePage...');
  const finalImage = await compositePage(pageDataUrl, layoutMetadata, editedCrops);

  // Write the outputs for manual inspection
  await tmplImg.write('debug-template.jpg');
  
  const finalImgBuffer = Buffer.from(finalImage.split(',')[1], 'base64');
  const finalJimp = await Jimp.read(finalImgBuffer);
  await finalJimp.write('debug-final-image.jpg');

  console.log('Done! Check debug-template.jpg and debug-final-image.jpg');
}

run().catch(console.error);
