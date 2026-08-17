import { Jimp } from 'jimp';

async function analyze() {
  const img = await Jimp.read('debug-04-after-composite-real_sfx_1.png');
  
  // The pasted region was at pasteX: 109, pasteY: 10889, width: 595, height: 573
  const pasteX = 109;
  const pasteY = 10889;
  const width = 595;
  const height = 573;
  
  // Let's check the pixels on the right edge of the pasted region
  const rightEdgeX = pasteX + width - 1; // 703
  
  let greenCount = 0;
  let blueCount = 0;
  
  for (let y = pasteY; y < pasteY + height; y++) {
    const color = img.getPixelColor(rightEdgeX, y);
    const r = (color >> 24) & 255;
    const g = (color >> 16) & 255;
    const b = (color >> 8) & 255;
    
    // Check if it's green background (0, 255, 0)
    if (g > 200 && r < 50 && b < 50) {
      greenCount++;
    }
    // Check if it's blue marker (0, 0, 255)
    if (b > 200 && r < 50 && g < 50) {
      blueCount++;
    }
  }
  
  console.log(`Right Edge (X=${rightEdgeX}): Green pixels = ${greenCount}, Blue pixels = ${blueCount}`);
  
  // Let's check the bottom edge of the pasted region
  const bottomEdgeY = pasteY + height - 1;
  greenCount = 0;
  blueCount = 0;
  
  for (let x = pasteX; x < pasteX + width; x++) {
    const color = img.getPixelColor(x, bottomEdgeY);
    const r = (color >> 24) & 255;
    const g = (color >> 16) & 255;
    const b = (color >> 8) & 255;
    
    if (g > 200 && r < 50 && b < 50) greenCount++;
    if (b > 200 && r < 50 && g < 50) blueCount++;
  }
  
  console.log(`Bottom Edge (Y=${bottomEdgeY}): Green pixels = ${greenCount}, Blue pixels = ${blueCount}`);
  
  // What about the region itself? Let's search the whole region for green/blue.
  greenCount = 0;
  blueCount = 0;
  for (let y = pasteY; y < pasteY + height; y++) {
    for (let x = pasteX; x < pasteX + width; x++) {
      const color = img.getPixelColor(x, y);
      const r = (color >> 24) & 255;
      const g = (color >> 16) & 255;
      const b = (color >> 8) & 255;
      
      if (g > 200 && r < 50 && b < 50) greenCount++;
      if (b > 200 && r < 50 && g < 50) blueCount++;
    }
  }
  
  console.log(`Entire Region: Green pixels = ${greenCount}, Blue pixels = ${blueCount}`);
}

analyze().catch(console.error);
