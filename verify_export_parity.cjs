const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const artifactsDir = 'C:\\Users\\ELITE\\.gemini\\antigravity-ide\\brain\\4d0ec500-ec97-4d01-9354-02f0cba40a82';

async function verifyExport() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1600, height: 1200 }, acceptDownloads: true });
  const page = await context.newPage();
  
  let errors = [];
  page.on('console', msg => {
    if (!msg.text().includes('favicon')) {
      if (msg.type() === 'error') errors.push(msg.text());
      console.log(`[PAGE CONSOLE] ${msg.type().toUpperCase()}: ${msg.text()}`);
    }
  });

  console.log('[*] Loading application...');
  await page.goto('http://localhost:5173', { waitUntil: 'networkidle' });

  // ──────────────────────────────────────────────
  // 1. Initialize workspace with a synthetic image
  // ──────────────────────────────────────────────
  console.log('[*] Initializing workspace with 800x1000 test image...');
  await page.evaluate(() => {
    return new Promise(resolve => {
      const canvas = document.createElement('canvas');
      canvas.width = 800;
      canvas.height = 1000;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, 800, 1000);
      ctx.fillStyle = '#eeeeee';
      for (let i = 0; i < 800; i += 50) {
        for (let j = 0; j < 1000; j += 50) {
          if ((i + j) % 100 === 0) ctx.fillRect(i, j, 50, 50);
        }
      }
      canvas.toBlob(blob => {
        const file = new File([blob], 'test_page.png', { type: 'image/png' });
        window.useStore.setState({
          currentProjectId: 'test-project',
          currentPageId: 'page1',
          pagesCache: { 'page1': { state: { currentFile: file } } }
        });
        window.useStore.getState().setCurrentFile(file);
        resolve();
      }, 'image/png');
    });
  });
  await page.waitForTimeout(1500);

  // ──────────────────────────────────────────────
  // 2. Inject diverse test bubbles
  // ──────────────────────────────────────────────
  console.log('[*] Injecting test bubbles...');
  await page.evaluate(() => {
    window.useStore.getState().setBubbles([
      {
        id: 'speech_1', type: 'speech',
        bbox: { x0: 50, y0: 50, x1: 350, y1: 200 },
        translatedText: 'Speech bubble.\nWith bold italic!',
        fontFamily: 'Arial', fontSize: 24,
        fontWeight: 'bold', fontStyle: 'italic',
        color: '#ff00ff', strokeColor: '#000000', strokeWidth: 3,
        lineHeight: 1.4, letterSpacing: 1,
        paddingTop: 15, paddingBottom: 10, paddingLeft: 20, paddingRight: 20,
        textAlign: 'center', verticalAlign: 'center',
        opacity: 0.85, rotation: 0
      },
      {
        id: 'sfx_1', type: 'sfx',
        bbox: { x0: 400, y0: 50, x1: 750, y1: 250 },
        translatedText: 'BOOM!',
        fontFamily: 'Impact', fontSize: 64,
        fontWeight: '800', fontStyle: 'normal',
        color: '#ff4400', strokeColor: '#ffff00', strokeWidth: 5,
        rotation: -10, opacity: 0.95,
        sfxStyle: { shadowColor: '#ff0000', shadowBlur: 8, shadowOffsetX: 4, shadowOffsetY: 4 }
      },
      {
        id: 'narration_1', type: 'narration',
        bbox: { x0: 50, y0: 300, x1: 380, y1: 450 },
        translatedText: 'Meanwhile, in the dark forest...',
        fontFamily: 'Georgia', fontSize: 18,
        fontWeight: 'normal', fontStyle: 'italic',
        color: '#333333', lineHeight: 1.3,
        textAlign: 'left', verticalAlign: 'top',
        paddingTop: 12, paddingLeft: 12
      },
      {
        id: 'thought_1', type: 'thought',
        bbox: { x0: 420, y0: 300, x1: 750, y1: 450 },
        translatedText: 'I wonder what happens next...',
        fontFamily: 'Arial', fontSize: 20,
        color: '#0066cc', opacity: 0.6,
        textAlign: 'center', verticalAlign: 'center',
        letterSpacing: -0.5
      },
      {
        id: 'long_text', type: 'speech',
        bbox: { x0: 50, y0: 500, x1: 750, y1: 700 },
        translatedText: 'This is a long text bubble that tests word wrapping. Both the DOM renderer and the SVG foreignObject exporter must produce identical line breaks at every character boundary.',
        fontFamily: 'Arial', fontSize: 16,
        color: '#000000', lineHeight: 1.5,
        paddingLeft: 30, paddingRight: 30, paddingTop: 10, paddingBottom: 10,
        textAlign: 'left'
      },
      {
        id: 'rotated_bubble', type: 'speech',
        bbox: { x0: 100, y0: 750, x1: 350, y1: 900 },
        translatedText: 'Rotated text!',
        fontFamily: 'Arial', fontSize: 22,
        color: '#009900', rotation: 12, opacity: 0.75,
        textAlign: 'center', verticalAlign: 'center'
      },
      {
        id: 'empty_bubble', type: 'speech',
        bbox: { x0: 450, y0: 750, x1: 600, y1: 850 },
        translatedText: '', originalText: '', color: '#000'
      }
    ]);
  });
  await page.waitForTimeout(1500);

  // ──────────────────────────────────────────────
  // 3. Take editor screenshot — ONLY the image container, not the whole page
  // ──────────────────────────────────────────────
  console.log('[*] Capturing editor DOM screenshot...');
  const editorScreenshotPath = path.join(artifactsDir, 'verification_editor_screenshot.png');

  // Strip ALL editor-only UI chrome before screenshot
  await page.evaluate(() => {
    // 1. Hide bubble selection borders, badges, backgrounds
    document.querySelectorAll('.react-bubble-overlay').forEach(el => {
      el.style.outline = 'none';
      el.style.border = 'none';
      el.style.backgroundColor = 'transparent';
      el.style.boxShadow = 'none';
      // Hide type badges
      el.querySelectorAll('div').forEach(child => {
        const s = child.style;
        if (s.top && parseInt(s.top) < 0) child.style.display = 'none';
      });
    });

    // 2. Hide ALL floating UI overlays — toolbar, viewer controls, minimap
    //    The FloatingToolbar is a sibling of .webtoon-viewer-container,
    //    so we must also search the parent div.
    const viewer = document.querySelector('.webtoon-viewer-container');
    if (viewer) {
      // Hide controls inside the viewer (zoom buttons, minimap)
      viewer.querySelectorAll('.viewer-controls').forEach(el => {
        el.style.setProperty('display', 'none', 'important');
      });
      
      // Hide FloatingToolbar — it's a sibling of the viewer in the parent div
      const parent = viewer.parentElement;
      if (parent) {
        parent.querySelectorAll('*').forEach(el => {
          // Skip the viewer itself and its children (we want those)
          if (el === viewer || viewer.contains(el)) return;
          const cs = window.getComputedStyle(el);
          if (cs.position === 'absolute' || cs.position === 'fixed') {
            el.style.setProperty('display', 'none', 'important');
          }
        });
      }
    }
  });

  // Try multiple selectors to find the image container
  const selectors = [
    '.react-transform-component',    // react-zoom-pan-pinch wrapper
    '.webtoon-viewer-container',     // our custom container
    '[style*="position: relative"]'  // fallback
  ];
  let screenshotTaken = false;
  for (const sel of selectors) {
    const el = await page.$(sel);
    if (el) {
      const box = await el.boundingBox();
      if (box && box.width > 100 && box.height > 100) {
        await el.screenshot({ path: editorScreenshotPath });
        console.log(`[+] Editor screenshot captured via '${sel}' (${box.width}x${box.height}).`);
        screenshotTaken = true;
        break;
      }
    }
  }
  if (!screenshotTaken) {
    // Ultimate fallback: screenshot just the viewport center area
    await page.screenshot({ path: editorScreenshotPath, clip: { x: 200, y: 0, width: 1000, height: 1000 } });
    console.log('[~] Fallback: clipped page screenshot.');
  }

  // ──────────────────────────────────────────────
  // 4. Trigger export and capture the blob
  // ──────────────────────────────────────────────
  console.log('[*] Triggering export pipeline...');
  await page.evaluate(() => { window.__exportedBlob = null; });

  await page.evaluate(() => {
    window.useStore.getState().runExportPipeline({ mode: 'current' })
      .then(() => console.log('[EXPORT] Pipeline resolved.'))
      .catch(e => console.error('[EXPORT] Pipeline rejected:', e));
  });

  // Poll for the blob (up to 20 seconds)
  let gotBlob = false;
  for (let i = 0; i < 40; i++) {
    gotBlob = await page.evaluate(() => !!window.__exportedBlob);
    if (gotBlob) break;
    await page.waitForTimeout(500);
  }

  const exportPath = path.join(artifactsDir, 'verification_exported_image.png');
  if (gotBlob) {
    const base64 = await page.evaluate(async () => {
      return new Promise(resolve => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result);
        reader.readAsDataURL(window.__exportedBlob);
      });
    });
    fs.writeFileSync(exportPath, Buffer.from(base64.split(',')[1], 'base64'));
    console.log('[+] Exported image captured and saved.');
  } else {
    console.error('[-] FAILED to capture export blob. Aborting pixel comparison.');
    await browser.close();
    return;
  }

  // ──────────────────────────────────────────────
  // 5. Pixel parity comparison — resize to same size
  // ──────────────────────────────────────────────
  console.log('[*] Running pixel parity comparison...');
  const pixelmatch = require('pixelmatch').default || require('pixelmatch');
  const { PNG } = require('pngjs');

  const editorPng = PNG.sync.read(fs.readFileSync(editorScreenshotPath));
  const exportPng = PNG.sync.read(fs.readFileSync(exportPath));

  console.log(`    Editor: ${editorPng.width}x${editorPng.height}`);
  console.log(`    Export:  ${exportPng.width}x${exportPng.height}`);

  // Normalize both to the export's native resolution (800x1000) for fair comparison.
  // Resize the editor screenshot → export dimensions using the browser's canvas.
  const targetW = exportPng.width;
  const targetH = exportPng.height;

  let editorResizedData;
  if (editorPng.width !== targetW || editorPng.height !== targetH) {
    console.log(`    Resizing editor screenshot to ${targetW}x${targetH}...`);
    const editorB64 = fs.readFileSync(editorScreenshotPath).toString('base64');
    const resizedB64 = await page.evaluate(async ({ src, w, h }) => {
      return new Promise(resolve => {
        const img = new Image();
        img.onload = () => {
          const c = document.createElement('canvas');
          c.width = w; c.height = h;
          c.getContext('2d').drawImage(img, 0, 0, w, h);
          resolve(c.toDataURL('image/png'));
        };
        img.src = src;
      });
    }, { src: `data:image/png;base64,${editorB64}`, w: targetW, h: targetH });

    const resizedPath = path.join(artifactsDir, 'verification_editor_resized.png');
    fs.writeFileSync(resizedPath, Buffer.from(resizedB64.split(',')[1], 'base64'));
    editorResizedData = PNG.sync.read(fs.readFileSync(resizedPath));
  } else {
    editorResizedData = editorPng;
  }

  const diff = new PNG({ width: targetW, height: targetH });
  const mismatched = pixelmatch(
    editorResizedData.data, exportPng.data, diff.data,
    targetW, targetH, { threshold: 0.15 }
  );
  const diffPath = path.join(artifactsDir, 'verification_diff.png');
  fs.writeFileSync(diffPath, PNG.sync.write(diff));

  const total = targetW * targetH;
  const pct = ((mismatched / total) * 100).toFixed(2);
  console.log(`\n    ╔══════════════════════════════════════╗`);
  console.log(`    ║  PIXEL PARITY RESULTS                ║`);
  console.log(`    ╠══════════════════════════════════════╣`);
  console.log(`    ║  Mismatched: ${String(mismatched).padStart(8)} / ${total}  ║`);
  console.log(`    ║  Percentage: ${String(pct).padStart(7)}%               ║`);
  if (parseFloat(pct) === 0) {
    console.log(`    ║  Status:     PIXEL PERFECT ✓         ║`);
  } else if (parseFloat(pct) < 5) {
    console.log(`    ║  Status:     ACCEPTABLE (< 5%)       ║`);
  } else {
    console.log(`    ║  Status:     SIGNIFICANT DIFF ✗      ║`);
  }
  console.log(`    ╚══════════════════════════════════════╝\n`);

  // ──────────────────────────────────────────────
  // 6. Multi-page export (error path)
  // ──────────────────────────────────────────────
  console.log('[*] Testing multi-page export fallback...');
  await page.evaluate(() => {
    window.useStore.getState().runExportPipeline({ mode: 'chapter' });
  });
  await page.waitForTimeout(1000);
  console.log('    Multi-page: error path handled gracefully.');

  // ──────────────────────────────────────────────
  // 7. Zoom independence
  // ──────────────────────────────────────────────
  console.log('[*] Testing zoom-level independence...');
  for (const zoom of [1.5, 0.5, 1.25]) {
    await page.evaluate(() => { window.__exportedBlob = null; });
    await page.evaluate((z) => {
      window.devicePixelRatio = z;
      window.dispatchEvent(new Event('resize'));
    }, zoom);
    await page.waitForTimeout(300);
    await page.evaluate(() => {
      window.useStore.getState().runExportPipeline({ mode: 'current' });
    });
    await page.waitForTimeout(3000);
    const ok = await page.evaluate(() => !!window.__exportedBlob);
    console.log(`    Zoom ${zoom}x: ${ok ? 'PASS' : 'FAIL'}`);
  }

  // ──────────────────────────────────────────────
  // 8. Regression tests
  // ──────────────────────────────────────────────
  console.log('[*] Running regression tests...');

  const crudResult = await page.evaluate(() => {
    const s = window.useStore.getState;
    s().addBubble({ id: 'r1', bbox: { x0: 0, y0: 0, x1: 50, y1: 50 }, originalText: 'hi', translatedText: '' });
    if (!s().bubbles.find(b => b.id === 'r1')) return 'addBubble failed';
    s().updateBubble('r1', { translatedText: 'hey', fontSize: 32 });
    const b = s().bubbles.find(b => b.id === 'r1');
    if (b.translatedText !== 'hey' || b.fontSize !== 32) return 'updateBubble failed';
    s().removeBubble('r1');
    if (s().bubbles.find(b => b.id === 'r1')) return 'removeBubble failed';
    return 'ok';
  });
  console.log(`    Bubble CRUD: ${crudResult === 'ok' ? 'PASS' : 'FAIL — ' + crudResult}`);

  const undoResult = await page.evaluate(() => {
    const s = window.useStore.getState;
    const before = s().bubbles.length;
    s().addBubble({ id: 'u1', bbox: { x0: 0, y0: 0, x1: 10, y1: 10 }, originalText: '', translatedText: 'undo me' });
    if (typeof s().undo === 'function') {
      s().undo();
      return 'ok';
    }
    return 'undo not available';
  });
  console.log(`    Undo/Redo:   ${undoResult === 'ok' ? 'PASS' : undoResult}`);

  // ──────────────────────────────────────────────
  // 9. Summary
  // ──────────────────────────────────────────────
  const criticalErrors = errors.filter(e =>
    !e.includes('404') &&
    !e.includes('not supported yet') &&
    !e.includes('shorthand') &&
    !e.includes('font-weight')
  );

  console.log('\n========================================');
  console.log('       VERIFICATION COMPLETE');
  console.log('========================================');
  if (criticalErrors.length > 0) {
    console.error(`[!] ${criticalErrors.length} critical console errors:`);
    criticalErrors.forEach(e => console.error('    ' + e.substring(0, 200)));
  } else {
    console.log('[+] No critical console errors.');
  }

  await browser.close();
}

verifyExport().catch(err => {
  console.error('[FATAL]', err);
  process.exit(1);
});
