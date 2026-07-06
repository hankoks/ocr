const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  
  await page.goto('http://localhost:5173');
  await page.waitForSelector('.webtoon-viewer-container');
  await page.waitForTimeout(1000);

  // Inject the specific bubble that wraps differently
  await page.evaluate(() => {
    window.useStore.getState().setBubbles([{
      id: 'long_text', type: 'speech',
      bbox: { x0: 50, y0: 500, x1: 750, y1: 700 }, // w: 700, h: 200
      translatedText: 'This is a long text bubble that tests word wrapping. Both the DOM renderer and the SVG foreignObject exporter must produce identical line breaks at every character boundary.',
      fontFamily: 'Arial', fontSize: 16,
      color: '#000000', lineHeight: 1.5,
      paddingLeft: 30, paddingRight: 30, paddingTop: 10, paddingBottom: 10,
      textAlign: 'left'
    }]);
  });

  await page.waitForTimeout(1000);

  const diff = await page.evaluate(async () => {
    const el = document.querySelector('.react-bubble-overlay');
    let inner = null;
    el.querySelectorAll('div').forEach(d => {
      if (!d.style.top && d.style.fontSize) inner = d;
    });

    const getStyles = (node) => {
      const computed = window.getComputedStyle(node);
      const props = [
        'width', 'height', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
        'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
        'font-family', 'font-size', 'font-weight', 'line-height',
        'word-break', 'white-space', 'word-wrap', 'overflow-wrap', 'box-sizing',
        'display', 'text-align'
      ];
      const res = {};
      props.forEach(p => res[p] = computed.getPropertyValue(p));
      return res;
    };

    const domStyle = getStyles(inner);

    const bubble = window.useStore.getState().bubbles[0];
    
    // Simulate SVG
    const getBubbleExportContainerStyle = window.__utils__.getBubbleExportContainerStyle;
    const getBubbleTextStyle = window.__utils__.getBubbleTextStyle;
    
    const escapeHtml = (unsafe) => String(unsafe).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#039;");
    const styleObjToStr = (style) => Object.entries(style).map(([k, v]) => {
      let cssKey = k.replace(/([A-Z])/g, '-$1').toLowerCase();
      if (cssKey.startsWith('webkit-') || cssKey.startsWith('moz-')) {
        cssKey = `-${cssKey}`;
      }
      return `${cssKey}:${escapeHtml(v)}`;
    }).join(';');
    
    const containerStyle = getBubbleExportContainerStyle(bubble);
    const textStyle = getBubbleTextStyle(bubble, 1);
    const containerStr = styleObjToStr(containerStyle);
    const textStr = styleObjToStr(textStyle);
    
    const w = 700;
    const h = 200;
    const innerHtml = `
      <div xmlns="http://www.w3.org/1999/xhtml" style="${containerStr}">
        <div class="svg-inner-test" style="${textStr}">
          ${escapeHtml(bubble.translatedText)}
        </div>
      </div>
    `;
    const svgStr = `
      <svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
        <foreignObject width="100%" height="100%">
          ${innerHtml}
        </foreignObject>
      </svg>
    `;
    
    const img = new Image();
    const blob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    
    await new Promise(r => { img.onload = r; img.src = url; });
    
    // To get computed style of SVG, we have to inject it as a DOM node temporarily
    const svgContainer = document.createElement('div');
    svgContainer.innerHTML = svgStr;
    document.body.appendChild(svgContainer);
    const svgInner = svgContainer.querySelector('.svg-inner-test');
    const svgStyle = getStyles(svgInner);
    
    document.body.removeChild(svgContainer);
    
    return { domStyle, svgStyle };
  });

  console.log(JSON.stringify(diff, null, 2));
  await browser.close();
})();
