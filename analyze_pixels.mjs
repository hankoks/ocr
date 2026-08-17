import { Jimp } from 'jimp';

async function analyze() {
  const img = await Jimp.read('debug-slice-1.png');
  const w = img.bitmap.width;
  const h = img.bitmap.height;
  
  let greenPixels = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const r = img.bitmap.data[idx];
      const g = img.bitmap.data[idx + 1];
      const b = img.bitmap.data[idx + 2];
      
      // Is it mostly green? (The template background was 0x00FF00FF)
      if (g > 150 && r < 50 && b < 50) {
        greenPixels++;
      }
    }
  }
  
  console.log(`Found ${greenPixels} heavily green pixels in debug-slice-1.png`);
  
  const comp = await Jimp.read('debug-region-1-comparison.png');
  console.log(`debug-region-1-comparison.png dimensions: ${comp.bitmap.width}x${comp.bitmap.height}`);
}
analyze();
