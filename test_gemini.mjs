import { buildTemplate, sliceTemplate, compositePage } from './backend/services/templateEngine.js';
import { callOpenRouterImage } from './backend/services/openRouterService.js';
import { Jimp } from 'jimp';
import process from 'process';
import fs from 'fs';

process.loadEnvFile('.env');

async function jimpToDataUrl(jimpImg, mime = 'image/jpeg') {
  const buffer = await jimpImg.getBuffer(mime);
  const base64 = buffer.toString('base64');
  return `data:${mime};base64,${base64}`;
}

async function run() {
  console.log('Loading real comic page (crop_3.jpg)...');
  const pageImg = await Jimp.read('crop_3.jpg');
  const pageDataUrl = await jimpToDataUrl(pageImg, 'image/jpeg');

  // Ensure we have a dummy region that fits
  const sfxRegions = [{ id: '1', x: 50, y: 50, width: 200, height: 100 }];

  console.log('Running buildTemplate...');
  const { templateDataUrl, layoutMetadata, templateInfo } = await buildTemplate(pageDataUrl, sfxRegions);

  const templateStr = templateDataUrl.split(',')[1];
  fs.writeFileSync('debug-template.png', Buffer.from(templateStr, 'base64'));
  const tempImg = await Jimp.read(Buffer.from(templateStr, 'base64'));
  console.log(` -> Original template: ${tempImg.bitmap.width}x${tempImg.bitmap.height}`);

  console.log('Calling Gemini...');
  const prompt = "Translate this SFX region to English. ONLY overwrite the text. Keep the same exact layout and size and do NOT add margins. Preserve the green background and blue markers exactly as they are.";
  const sfxModel = process.env.SFX_IMAGE_MODEL || 'google/gemini-3.1-flash-lite-image';
  
  try {
    const { resultImageDataUrl } = await callOpenRouterImage(
      templateDataUrl,
      prompt,
      sfxModel,
      { timeoutMs: 240000 }
    );

    const geminiStr = resultImageDataUrl.split(',')[1];
    fs.writeFileSync('debug-gemini-output.png', Buffer.from(geminiStr, 'base64'));
    const geminiImg = await Jimp.read(Buffer.from(geminiStr, 'base64'));
    console.log(` -> Gemini output: ${geminiImg.bitmap.width}x${geminiImg.bitmap.height}`);

    console.log('Running sliceTemplate...');
    const editedCrops = await sliceTemplate(resultImageDataUrl, layoutMetadata, templateInfo);

    console.log('Running compositePage...');
    const finalImage = await compositePage(pageDataUrl, layoutMetadata, editedCrops);
    const finalImgBuffer = Buffer.from(finalImage.split(',')[1], 'base64');
    const finalJimp = await Jimp.read(finalImgBuffer);
    await finalJimp.write('debug-final-image.jpg');

    console.log('Done! Check debug-template.png, debug-gemini-output.png, and debug-final-image.jpg');
  } catch (err) {
    console.error('Gemini call failed:', err);
  }
}

run().catch(console.error);
