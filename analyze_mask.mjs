import { Jimp } from 'jimp';

async function analyze() {
  const img = await Jimp.read('debug-green-mask-1.png');
  const w = img.bitmap.width;
  const h = img.bitmap.height;
  
  let redPixels = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const r = img.bitmap.data[idx];
      const g = img.bitmap.data[idx + 1];
      const b = img.bitmap.data[idx + 2];
      const a = img.bitmap.data[idx + 3];
      
      if (a > 0 && r > 200 && g < 50 && b < 50) {
        redPixels++;
      }
    }
  }
  
  console.log(`Found ${redPixels} heavily red (previously green) pixels in debug-green-mask-1.png`);
}
analyze();
