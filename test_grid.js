const { Jimp } = require('jimp');

async function testGrid() {
  const img = await Jimp.read('C:/Users/ELITE/Desktop/ocr/tests/fixtures/base.jpg'); // 798x4189
  const origW = img.bitmap.width;
  const origH = img.bitmap.height;
  
  const TILE_H = 1000;
  const numSlices = Math.ceil(origH / TILE_H);
  
  // Calculate grid dimensions
  const cols = Math.ceil(Math.sqrt(numSlices));
  const rows = Math.ceil(numSlices / cols);
  
  const gridW = cols * origW;
  const gridH = rows * TILE_H;
  
  console.log(`Original: ${origW}x${origH}, Slices: ${numSlices}, Grid: ${cols}x${rows} (${gridW}x${gridH})`);
  
  const grid = new Jimp({ width: gridW, height: gridH, color: 0xFFFFFFFF });
  
  for (let i = 0; i < numSlices; i++) {
    const yOffset = i * TILE_H;
    const h = Math.min(TILE_H, origH - yOffset);
    
    // In Jimp v1, crop does not modify the original if we clone
    const slice = img.clone().crop({ x: 0, y: yOffset, w: origW, h: h });
    
    const col = i % cols;
    const row = Math.floor(i / cols);
    
    const destX = col * origW;
    const destY = row * TILE_H;
    
    grid.composite(slice, destX, destY);
  }
  
  await grid.write('C:/Users/ELITE/Desktop/ocr/tests/fixtures/grid_test.jpg');
  console.log('Grid written.');
  
  // Test math reversal
  const testBox = { x: 798 + 10, y: 1000 + 50 }; // In slice 3 (col 1, row 1)
  const col = Math.floor(testBox.x / origW);
  const row = Math.floor(testBox.y / TILE_H);
  const sliceIdx = row * cols + col;
  const origX = testBox.x % origW;
  const origY = sliceIdx * TILE_H + (testBox.y % TILE_H);
  
  console.log(`Test Box:`, testBox);
  console.log(`SliceIdx: ${sliceIdx}, Orig: x=${origX}, y=${origY}`);
}

testGrid();
