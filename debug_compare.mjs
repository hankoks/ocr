// Captures ONLY the transparent overlay from export (no base image compositing)
// and also captures a screenshot of the editor for side-by-side comparison.
import puppeteer from 'puppeteer';
import fs from 'fs';
import path from 'path';

const projectId = '7e5c5bd7-e778-42fd-a044-3c5591261c34';
const pageId = 'page001';
const frontendUrl = 'http://localhost:5173';

const PROJECTS_DIR = path.join('backend', 'projects');
const pageJsonPath = path.join(PROJECTS_DIR, projectId, 'pages', pageId, 'page.json');
const pageData = JSON.parse(fs.readFileSync(pageJsonPath, 'utf8'));

const page = {
  id: pageId,
  data: pageData,
  dir: path.join(PROJECTS_DIR, projectId, 'pages', pageId)
};

async function run() {
  const browser = await puppeteer.launch({
    headless: 'new',
    executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-web-security'],
  });

  // ========== 1. Capture the EDITOR view ==========
  console.log('--- Capturing EDITOR view ---');
  const editorPage = await browser.newPage();
  await editorPage.setViewport({ width: 800, height: 2400 });
  
  await editorPage.goto(`${frontendUrl}/`, { waitUntil: 'networkidle2', timeout: 30000 });
  
  // Login
  const loginForm = await editorPage.$('input[type="email"], input[name="email"]');
  if (loginForm) {
    console.log('Logging in...');
    await editorPage.type('input[type="email"], input[name="email"]', 'admin@lensocr.com');
    await editorPage.type('input[type="password"]', 'admin123');
    const submitBtn = await editorPage.$('button[type="submit"]');
    if (submitBtn) await submitBtn.click();
    await editorPage.waitForNavigation({ waitUntil: 'networkidle2', timeout: 15000 }).catch(() => {});
    await new Promise(r => setTimeout(r, 3000));
  }
  
  await new Promise(r => setTimeout(r, 5000));
  
  await editorPage.screenshot({ path: 'debug_editor_view.png', fullPage: true });
  console.log('Editor screenshot saved: debug_editor_view.png');
  
  // ========== 2. Capture the EXPORT OVERLAY ==========
  console.log('--- Capturing EXPORT OVERLAY ---');
  const exportPage = await browser.newPage();
  
  const { createCanvas, loadImage } = await import('canvas');
  const imageName = pageData.originalImage || 'original.png';
  const imagePath = path.join(page.dir, imageName);
  const img = await loadImage(imagePath);
  
  await exportPage.setViewport({ width: img.width, height: img.height, deviceScaleFactor: 1 });
  
  await exportPage.evaluateOnNewDocument((pageDataStr) => {
    window.__EXPORT_PAGE_DATA__ = JSON.parse(pageDataStr);
  }, JSON.stringify(page));
  
  const overlayUrl = `${frontendUrl}/?export-overlay=true&projectId=${projectId}&pageId=${pageId}&scale=1&w=${img.width}&h=${img.height}`;
  
  await exportPage.goto(overlayUrl, { waitUntil: 'networkidle0', timeout: 60000 });
  await exportPage.waitForFunction('window.__EXPORT_READY__ === true', { timeout: 30000 });
  await new Promise(r => setTimeout(r, 2000));
  
  // Overlay with white background to clearly see the rendering
  await exportPage.screenshot({ path: 'debug_overlay_white_bg.png', omitBackground: false });
  console.log('Overlay saved: debug_overlay_white_bg.png');
  
  // Get SFX bubble bounding rects for cropped comparison
  const sfxRects = await exportPage.evaluate(() => {
    const wrappers = document.querySelectorAll('.bubble-wrapper-debug[data-type="sfx"]');
    return Array.from(wrappers).map(w => {
      const bubble = w.querySelector('.react-bubble-overlay');
      if (!bubble) return null;
      const rect = bubble.getBoundingClientRect();
      const id = w.getAttribute('data-id');
      const textNode = bubble.querySelector('text tspan');
      const text = textNode ? textNode.textContent : '???';
      // Get SVG fill attributes
      const svgTexts = bubble.querySelectorAll('text');
      const fills = Array.from(svgTexts).map(t => ({ fill: t.getAttribute('fill'), filter: t.getAttribute('filter'), stroke: t.getAttribute('stroke') }));
      return { id, text, x: rect.x, y: rect.y, w: rect.width, h: rect.height, fills };
    }).filter(Boolean);
  });
  
  console.log('SFX bubble details:', JSON.stringify(sfxRects, null, 2));
  
  // Crop each SFX bubble
  for (const sfx of sfxRects) {
    const pad = 30;
    const fname = `debug_sfx_export_${sfx.text.replace(/[^a-zA-Z0-9]/g, '_')}.png`;
    await exportPage.screenshot({
      path: fname,
      clip: {
        x: Math.max(0, sfx.x - pad),
        y: Math.max(0, sfx.y - pad),
        width: Math.min(sfx.w + pad * 2, img.width),
        height: Math.min(sfx.h + pad * 2, img.height),
      },
      omitBackground: false,
    });
    console.log(`SFX "${sfx.text}" export crop saved: ${fname}`);
  }
  
  // Now crop the same bubbles from the editor
  // First we need to find them in the editor page
  const editorSfxRects = await editorPage.evaluate(() => {
    const overlays = document.querySelectorAll('.react-bubble-overlay');
    return Array.from(overlays).map(bubble => {
      const sfxSvg = bubble.querySelector('svg');
      if (!sfxSvg) return null;
      const rect = bubble.getBoundingClientRect();
      const textNode = bubble.querySelector('text tspan');
      const text = textNode ? textNode.textContent : '???';
      const svgTexts = bubble.querySelectorAll('text');
      const fills = Array.from(svgTexts).map(t => ({ fill: t.getAttribute('fill'), filter: t.getAttribute('filter'), stroke: t.getAttribute('stroke') }));
      return { text, x: rect.x, y: rect.y, w: rect.width, h: rect.height, fills };
    }).filter(Boolean);
  });
  
  console.log('Editor SFX bubble details:', JSON.stringify(editorSfxRects, null, 2));
  
  for (const sfx of editorSfxRects) {
    const pad = 30;
    const fname = `debug_sfx_editor_${sfx.text.replace(/[^a-zA-Z0-9]/g, '_')}.png`;
    await editorPage.screenshot({
      path: fname,
      clip: {
        x: Math.max(0, sfx.x - pad),
        y: Math.max(0, sfx.y - pad),
        width: sfx.w + pad * 2,
        height: sfx.h + pad * 2,
      },
    });
    console.log(`SFX "${sfx.text}" editor crop saved: ${fname}`);
  }
  
  await browser.close();
  console.log('Done!');
}

run().catch(console.error);
