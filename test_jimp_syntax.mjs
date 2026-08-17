import { Jimp } from 'jimp';

async function test() {
  const page = new Jimp({ width: 100, height: 100, color: 0xFF0000FF });
  
  try {
    console.log('Testing crop({x, y, w, h}) syntax...');
    const c1 = page.clone().crop({ x: 10, y: 10, w: 50, h: 50 });
    console.log(`C1 dimensions: ${c1.bitmap.width}x${c1.bitmap.height}`);
  } catch (err) {
    console.error('C1 failed:', err.message);
  }

  try {
    console.log('Testing crop(x, y, w, h) syntax...');
    const c2 = page.clone().crop(10, 10, 50, 50);
    console.log(`C2 dimensions: ${c2.bitmap.width}x${c2.bitmap.height}`);
  } catch (err) {
    console.error('C2 failed:', err.message);
  }

  try {
    console.log('Testing resize({w, h}) syntax...');
    const r1 = page.clone().resize({ w: 50, h: 50 });
    console.log(`R1 dimensions: ${r1.bitmap.width}x${r1.bitmap.height}`);
  } catch (err) {
    console.error('R1 failed:', err.message);
  }

  try {
    console.log('Testing resize(w, h) syntax...');
    const r2 = page.clone().resize(50, 50);
    console.log(`R2 dimensions: ${r2.bitmap.width}x${r2.bitmap.height}`);
  } catch (err) {
    console.error('R2 failed:', err.message);
  }
}
test();
