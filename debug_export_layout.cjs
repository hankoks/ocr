const { chromium } = require('playwright');

async function debugLayout() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  const page = await context.newPage();

  page.on('console', msg => console.log(`[BROWSER] ${msg.text()}`));

  await page.goto('http://localhost:5173', { waitUntil: 'networkidle' });

  // 1. Setup workspace with an image
  await page.evaluate(() => {
    return new Promise(resolve => {
      const canvas = document.createElement('canvas');
      canvas.width = 800;
      canvas.height = 1000;
      canvas.toBlob(blob => {
        const file = new File([blob], 'test.png', { type: 'image/png' });
        window.useStore.setState({
          currentProjectId: 'test',
          currentPageId: 'page1',
          pagesCache: { 'page1': { state: { currentFile: file } } }
        });
        window.useStore.getState().setCurrentFile(file);
        resolve();
      });
    });
  });

  await page.waitForTimeout(1000);

  // 2. Inject a test bubble
  await page.evaluate(() => {
    window.useStore.getState().setBubbles([{
      id: 'test_bubble',
      type: 'speech',
      bbox: { x0: 100, y0: 100, x1: 500, y1: 400 }, // w: 400, h: 300
      translatedText: 'This is a test of the line wrapping and dimensions.\nLine 2 is here.',
      fontFamily: 'Comic Sans MS',
      fontSize: 24,
      lineHeight: 1.2,
      paddingTop: 10, paddingBottom: 10, paddingLeft: 20, paddingRight: 20,
      textAlign: 'center',
      verticalAlign: 'center',
      color: '#000000'
    }]);
  });

  await page.waitForTimeout(1000);

  // 3. Extract DOM properties
  const domProps = await page.evaluate(() => {
    const el = document.querySelector('.react-bubble-overlay');
    // Get the actual text div by finding the one that has no 'top' style (badge has top:-24px)
    let inner = null;
    el.querySelectorAll('div').forEach(d => {
      if (!d.style.top && d.style.fontSize) {
        inner = d;
      }
    });
    if (!inner) inner = el.lastElementChild;
    const c1 = window.getComputedStyle(el);
    const c2 = window.getComputedStyle(inner);
    const rect1 = el.getBoundingClientRect();
    const rect2 = inner.getBoundingClientRect();

    return {
      container: {
        width: c1.width, height: c1.height,
        display: c1.display, alignItems: c1.alignItems, justifyContent: c1.justifyContent,
        boxSizing: c1.boxSizing,
        rect: rect1
      },
      textNode: {
        width: c2.width, height: c2.height,
        padding: `${c2.paddingTop} ${c2.paddingRight} ${c2.paddingBottom} ${c2.paddingLeft}`,
        fontSize: c2.fontSize, fontFamily: c2.fontFamily, lineHeight: c2.lineHeight,
        textAlign: c2.textAlign,
        rect: rect2
      }
    };
  });

  // 4. Extract SVG properties (by generating the SVG and appending it to DOM)
  const svgProps = await page.evaluate(() => {
    const bubble = window.useStore.getState().bubbles[0];
    
    // We need the helper functions to match exactly what ExportService does
    const { getBubbleExportContainerStyle, getBubbleTextStyle } = window.bubbleStyleUtils || 
      {
        getBubbleExportContainerStyle: (b) => ({
          width: '100%', height: '100%', display: 'flex',
          alignItems: 'center', justifyContent: 'center', boxSizing: 'border-box'
        }),
        getBubbleTextStyle: (b) => ({
          fontSize: b.fontSize + 'px', fontFamily: '"' + b.fontFamily + '", sans-serif',
          paddingTop: b.paddingTop + 'px', paddingBottom: b.paddingBottom + 'px',
          paddingLeft: b.paddingLeft + 'px', paddingRight: b.paddingRight + 'px',
          width: '100%', boxSizing: 'border-box', textAlign: b.textAlign, lineHeight: b.lineHeight
        })
      };
      
    // Manually reconstruct the ExportService SVG logic to test it
    const escapeHtml = (unsafe) => String(unsafe).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#039;");
    const styleObjToStr = (style) => Object.entries(style).map(([k, v]) => {
      let cssKey = k.replace(/([A-Z])/g, '-$1').toLowerCase();
      return `${cssKey}:${escapeHtml(v)}`;
    }).join(';');
    
    const containerStyle = getBubbleExportContainerStyle(bubble);
    const textStyle = getBubbleTextStyle(bubble, 1);
    const containerStr = styleObjToStr(containerStyle);
    const textStr = styleObjToStr(textStyle);
    const text = bubble.translatedText.replace(/\n/g, '<br/>');
    
    const w = bubble.bbox.x1 - bubble.bbox.x0;
    const h = bubble.bbox.y1 - bubble.bbox.y0;

    const svgStr = `
      <svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" id="test-svg" style="position:absolute; top: 0; left: 0; background: rgba(0,0,0,0.1);">
        <foreignObject width="100%" height="100%">
          <div xmlns="http://www.w3.org/1999/xhtml" style="${containerStr}" id="svg-container">
            <div style="${textStr}" id="svg-text">
              ${text}
            </div>
          </div>
        </foreignObject>
      </svg>
    `;

    document.body.insertAdjacentHTML('beforeend', svgStr);
    
    const container = document.getElementById('svg-container');
    const textNode = document.getElementById('svg-text');
    
    const c1 = window.getComputedStyle(container);
    const c2 = window.getComputedStyle(textNode);
    const rect1 = container.getBoundingClientRect();
    const rect2 = textNode.getBoundingClientRect();

    return {
      container: {
        width: c1.width, height: c1.height,
        display: c1.display, alignItems: c1.alignItems, justifyContent: c1.justifyContent,
        boxSizing: c1.boxSizing,
        rect: rect1
      },
      textNode: {
        width: c2.width, height: c2.height,
        padding: `${c2.paddingTop} ${c2.paddingRight} ${c2.paddingBottom} ${c2.paddingLeft}`,
        fontSize: c2.fontSize, fontFamily: c2.fontFamily, lineHeight: c2.lineHeight,
        textAlign: c2.textAlign,
        rect: rect2
      }
    };
  });

  console.log('\n--- DOM Editor Properties ---');
  console.log(JSON.stringify(domProps, null, 2));

  console.log('\n--- SVG Export Properties ---');
  console.log(JSON.stringify(svgProps, null, 2));

  await browser.close();
}

debugLayout().catch(console.error);
