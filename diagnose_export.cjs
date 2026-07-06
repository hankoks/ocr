/**
 * Diagnostic script: Measures computed styles in the editor vs the export foreignObject.
 * 
 * Run with: node diagnose_export.cjs
 * 
 * This uses Playwright to:
 * 1. Open the app
 * 2. Load a project with bubbles
 * 3. Measure computed styles of the first text bubble in the editor
 * 4. Create a mock foreignObject SVG (same as ExportService) and measure its computed styles
 * 5. Report the differences
 */
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ headless: false });
  const page = await browser.newPage();
  
  await page.goto('http://localhost:5173', { waitUntil: 'networkidle', timeout: 30000 });
  
  // Wait for the app to fully load
  await page.waitForTimeout(3000);
  
  // The diagnostic will run inside the browser context
  const result = await page.evaluate(async () => {
    const report = {};
    
    // ---- 1. Find the first text bubble overlay in the editor ----
    const overlays = document.querySelectorAll('.react-bubble-overlay');
    if (overlays.length === 0) {
      return { error: 'No bubble overlays found. Make sure a project with bubbles is loaded.' };
    }
    
    // Find the first non-SFX bubble (one with a text div, not an SVG)
    let editorContainer = null;
    let editorTextDiv = null;
    let bubbleIndex = -1;
    
    for (let i = 0; i < overlays.length; i++) {
      const overlay = overlays[i];
      // The text div is the direct child div that has the text content
      // BubbleOverlay renders: <div class="react-bubble-overlay"> <div badge/> <div textStyle>{text}</div> ... </div>
      const children = overlay.children;
      for (let c = 0; c < children.length; c++) {
        const child = children[c];
        if (child.tagName === 'DIV' && child.textContent.trim().length > 5 && !child.classList.contains('status-badge')) {
          // Check if this looks like a text content div (not the badge, not resize handle)
          const cs = getComputedStyle(child);
          if (cs.fontFamily && cs.fontSize) {
            editorContainer = overlay;
            editorTextDiv = child;
            bubbleIndex = i;
            break;
          }
        }
      }
      if (editorTextDiv) break;
    }
    
    if (!editorTextDiv) {
      return { error: 'Could not find a text div inside any bubble overlay. Found ' + overlays.length + ' overlays.' };
    }
    
    // ---- 2. Measure editor computed styles ----
    const editorContainerCS = getComputedStyle(editorContainer);
    const editorTextCS = getComputedStyle(editorTextDiv);
    
    report.bubbleIndex = bubbleIndex;
    report.bubbleText = editorTextDiv.textContent.substring(0, 100);
    
    report.editor = {
      container: {
        width: editorContainerCS.width,
        height: editorContainerCS.height,
        display: editorContainerCS.display,
        justifyContent: editorContainerCS.justifyContent,
        alignItems: editorContainerCS.alignItems,
        boxSizing: editorContainerCS.boxSizing,
        padding: editorContainerCS.padding,
        borderWidth: editorContainerCS.borderWidth,
        position: editorContainerCS.position,
        transform: editorContainerCS.transform,
        offsetWidth: editorContainer.offsetWidth,
        offsetHeight: editorContainer.offsetHeight,
        clientWidth: editorContainer.clientWidth,
        clientHeight: editorContainer.clientHeight,
        scrollWidth: editorContainer.scrollWidth,
        scrollHeight: editorContainer.scrollHeight,
        boundingRect: JSON.parse(JSON.stringify(editorContainer.getBoundingClientRect())),
      },
      textDiv: {
        width: editorTextCS.width,
        height: editorTextCS.height,
        fontSize: editorTextCS.fontSize,
        fontFamily: editorTextCS.fontFamily,
        fontWeight: editorTextCS.fontWeight,
        fontStyle: editorTextCS.fontStyle,
        lineHeight: editorTextCS.lineHeight,
        letterSpacing: editorTextCS.letterSpacing,
        textAlign: editorTextCS.textAlign,
        whiteSpace: editorTextCS.whiteSpace,
        wordBreak: editorTextCS.wordBreak,
        wordWrap: editorTextCS.wordWrap,
        overflowWrap: editorTextCS.overflowWrap,
        padding: editorTextCS.padding,
        paddingLeft: editorTextCS.paddingLeft,
        paddingRight: editorTextCS.paddingRight,
        paddingTop: editorTextCS.paddingTop,
        paddingBottom: editorTextCS.paddingBottom,
        boxSizing: editorTextCS.boxSizing,
        webkitTextStroke: editorTextCS.webkitTextStroke || editorTextCS.WebkitTextStroke || 'N/A',
        offsetWidth: editorTextDiv.offsetWidth,
        offsetHeight: editorTextDiv.offsetHeight,
        clientWidth: editorTextDiv.clientWidth,
        clientHeight: editorTextDiv.clientHeight,
        scrollWidth: editorTextDiv.scrollWidth,
        scrollHeight: editorTextDiv.scrollHeight,
        boundingRect: JSON.parse(JSON.stringify(editorTextDiv.getBoundingClientRect())),
      }
    };
    
    // ---- 3. Get the bubble data from Zustand store ----
    // Access the store to get the bubble data
    let bubble = null;
    try {
      // Try to access zustand store via window.__STORE__ or the internal way
      const storeState = window.useStore?.getState?.() || null;
      if (storeState && storeState.bubbles) {
        bubble = storeState.bubbles[bubbleIndex];
      }
    } catch(e) {}
    
    if (!bubble) {
      // Try to reconstruct from computed styles
      report.storeAccess = 'Could not access Zustand store directly. Will reconstruct from DOM.';
    } else {
      report.bubbleData = {
        id: bubble.id,
        type: bubble.type,
        fontSize: bubble.fontSize,
        fontFamily: bubble.fontFamily,
        autoFitText: bubble.autoFitText,
        lineHeight: bubble.lineHeight,
        letterSpacing: bubble.letterSpacing,
        paddingTop: bubble.paddingTop,
        paddingRight: bubble.paddingRight,
        paddingBottom: bubble.paddingBottom,
        paddingLeft: bubble.paddingLeft,
        bbox: bubble.bbox,
        bboxWidth: bubble.bbox ? (bubble.bbox.x1 - bubble.bbox.x0) : 'N/A',
        bboxHeight: bubble.bbox ? (bubble.bbox.y1 - bubble.bbox.y0) : 'N/A',
        strokeWidth: bubble.strokeWidth,
        strokeColor: bubble.strokeColor,
      };
    }
    
    // ---- 4. Create a mock export foreignObject and measure it ----
    // This replicates ExportService.js logic exactly
    const containerW = parseFloat(editorContainerCS.width);
    const containerH = parseFloat(editorContainerCS.height);
    const text = editorTextDiv.textContent;
    
    // Reconstruct styles the same way ExportService does
    // getBubbleExportContainerStyle
    const exportContainerStyle = {
      width: '100%',
      height: '100%',
      display: 'flex',
      alignItems: editorContainerCS.alignItems, // same vertical align
      justifyContent: 'center',
      opacity: editorContainerCS.opacity,
      boxSizing: 'border-box',
    };
    
    // getBubbleTextStyle - copy from the editor's actual computed values
    // But actually let's replicate what ExportService would produce
    const exportTextStyle = {
      color: editorTextCS.color,
      fontSize: editorTextCS.fontSize, // this is the key question
      fontFamily: editorTextCS.fontFamily,
      fontWeight: editorTextCS.fontWeight,
      fontStyle: editorTextCS.fontStyle,
      textAlign: editorTextCS.textAlign,
      letterSpacing: editorTextCS.letterSpacing,
      lineHeight: editorTextCS.lineHeight,
      textDecoration: editorTextCS.textDecoration,
      pointerEvents: 'none',
      textShadow: editorTextCS.textShadow,
      webkitTextStroke: editorTextCS.webkitTextStroke || editorTextCS.WebkitTextStroke || 'none',
      paddingTop: editorTextCS.paddingTop,
      paddingBottom: editorTextCS.paddingBottom,
      paddingLeft: editorTextCS.paddingLeft,
      paddingRight: editorTextCS.paddingRight,
      width: '100%',
      boxSizing: 'border-box',
      whiteSpace: 'pre-wrap',
      wordBreak: 'break-word',
    };
    
    // Convert style obj to CSS string (same as ExportService)
    const escapeHtml = (unsafe) => {
      if (!unsafe) return '';
      return String(unsafe)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
    };
    
    const styleObjToStr = (style) => {
      return Object.entries(style).map(([k, v]) => {
        let cssKey = k.replace(/([A-Z])/g, '-$1').toLowerCase();
        if (cssKey.startsWith('webkit-') || cssKey.startsWith('moz-')) {
          cssKey = `-${cssKey}`;
        }
        return `${cssKey}:${escapeHtml(v)}`;
      }).join(';');
    };
    
    const containerStr = styleObjToStr(exportContainerStyle);
    const textStr = styleObjToStr(exportTextStyle);
    
    // Build the SVG just like ExportService does
    const svgStr = `
      <svg xmlns="http://www.w3.org/2000/svg" width="${containerW}" height="${containerH}">
        <foreignObject width="100%" height="100%">
          <div xmlns="http://www.w3.org/1999/xhtml" style="${containerStr}">
            <div style="${textStr}">
              ${escapeHtml(text)}
            </div>
          </div>
        </foreignObject>
      </svg>
    `;
    
    report.exportSvgString = svgStr;
    
    // ---- 5. Also try rendering the SVG in an iframe to measure actual layout ----
    // We can't measure foreignObject in a data:image SVG directly.
    // Instead, create a hidden iframe with the same HTML structure as the foreignObject content.
    
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.top = '-9999px';
    iframe.style.left = '-9999px';
    iframe.style.width = containerW + 'px';
    iframe.style.height = containerH + 'px';
    iframe.style.border = 'none';
    iframe.style.visibility = 'hidden';
    document.body.appendChild(iframe);
    
    await new Promise(resolve => {
      iframe.onload = resolve;
      iframe.srcdoc = `<!DOCTYPE html>
        <html>
        <head>
          <style>
            /* No CSS reset - this simulates the SVG foreignObject environment */
            /* The foreignObject HTML context has NO inherited page styles */
          </style>
        </head>
        <body style="margin:0;padding:0;">
          <div id="mock-container" style="width:${containerW}px;height:${containerH}px;position:relative;">
            <div id="export-container" style="${containerStr}">
              <div id="export-text" style="${textStr}">${escapeHtml(text)}</div>
            </div>
          </div>
        </body>
        </html>`;
    });
    
    // Wait for fonts to load in iframe
    await new Promise(resolve => setTimeout(resolve, 1000));
    
    const iframeDoc = iframe.contentDocument;
    const mockContainer = iframeDoc.getElementById('mock-container');
    const exportContainer = iframeDoc.getElementById('export-container');
    const exportText = iframeDoc.getElementById('export-text');
    
    if (exportText) {
      const exportContainerCS = iframe.contentWindow.getComputedStyle(exportContainer);
      const exportTextCS = iframe.contentWindow.getComputedStyle(exportText);
      
      report.exportMock = {
        container: {
          width: exportContainerCS.width,
          height: exportContainerCS.height,
          display: exportContainerCS.display,
          justifyContent: exportContainerCS.justifyContent,
          alignItems: exportContainerCS.alignItems,
          boxSizing: exportContainerCS.boxSizing,
          padding: exportContainerCS.padding,
          offsetWidth: exportContainer.offsetWidth,
          offsetHeight: exportContainer.offsetHeight,
          clientWidth: exportContainer.clientWidth,
          clientHeight: exportContainer.clientHeight,
        },
        textDiv: {
          width: exportTextCS.width,
          height: exportTextCS.height,
          fontSize: exportTextCS.fontSize,
          fontFamily: exportTextCS.fontFamily,
          fontWeight: exportTextCS.fontWeight,
          fontStyle: exportTextCS.fontStyle,
          lineHeight: exportTextCS.lineHeight,
          letterSpacing: exportTextCS.letterSpacing,
          textAlign: exportTextCS.textAlign,
          whiteSpace: exportTextCS.whiteSpace,
          wordBreak: exportTextCS.wordBreak,
          wordWrap: exportTextCS.wordWrap,
          overflowWrap: exportTextCS.overflowWrap,
          padding: exportTextCS.padding,
          paddingLeft: exportTextCS.paddingLeft,
          paddingRight: exportTextCS.paddingRight,
          boxSizing: exportTextCS.boxSizing,
          webkitTextStroke: exportTextCS.webkitTextStroke || exportTextCS.WebkitTextStroke || 'N/A',
          offsetWidth: exportText.offsetWidth,
          offsetHeight: exportText.offsetHeight,
          clientWidth: exportText.clientWidth,
          clientHeight: exportText.clientHeight,
          scrollWidth: exportText.scrollWidth,
          scrollHeight: exportText.scrollHeight,
        },
        renderedText: exportText.textContent.substring(0, 100),
      };
      
      // ---- 6. Check text wrapping in both ----
      // Use Range to measure where each line wraps
      const getLineBreaks = (el) => {
        const text = el.firstChild;
        if (!text || text.nodeType !== 3) return [];
        const range = document.createRange ? document.createRange() : el.ownerDocument.createRange();
        const lines = [];
        let lastTop = -1;
        let currentLine = '';
        for (let i = 0; i < text.textContent.length; i++) {
          range.setStart(text, i);
          range.setEnd(text, i + 1);
          const rect = range.getBoundingClientRect();
          if (rect.top !== lastTop && lastTop !== -1) {
            lines.push(currentLine);
            currentLine = '';
          }
          currentLine += text.textContent[i];
          lastTop = rect.top;
        }
        if (currentLine) lines.push(currentLine);
        return lines;
      };
      
      try {
        report.editor.lineBreaks = getLineBreaks(editorTextDiv);
      } catch(e) {
        report.editor.lineBreaks = 'Error: ' + e.message;
      }
      
      try {
        // Use iframe's document for range
        const getLineBreaksIframe = (el) => {
          const textNode = el.firstChild;
          if (!textNode || textNode.nodeType !== 3) return ['(no text node found)'];
          const range = el.ownerDocument.createRange();
          const lines = [];
          let lastTop = -1;
          let currentLine = '';
          for (let i = 0; i < textNode.textContent.length; i++) {
            range.setStart(textNode, i);
            range.setEnd(textNode, i + 1);
            const rect = range.getBoundingClientRect();
            if (rect.top !== lastTop && lastTop !== -1) {
              lines.push(currentLine);
              currentLine = '';
            }
            currentLine += textNode.textContent[i];
            lastTop = rect.top;
          }
          if (currentLine) lines.push(currentLine);
          return lines;
        };
        report.exportMock.lineBreaks = getLineBreaksIframe(exportText);
      } catch(e) {
        report.exportMock.lineBreaks = 'Error: ' + e.message;
      }
    }
    
    // Cleanup
    document.body.removeChild(iframe);
    
    // ---- 7. NOW test with the ACTUAL ExportService getBubbleTextStyle ----
    // The mock above used the editor's computed values. But ExportService calls
    // getBubbleTextStyle(bubble, scaleY) where scaleY=1.
    // If bubble.fontSize is null, getBubbleTextStyle returns fontSize: "NaNpx" or "16px"?
    // Let's check what getBubbleTextStyle actually produces:
    
    if (bubble) {
      // Manually compute what getBubbleTextStyle would return
      const legacy = bubble.typography || {};
      const fontSize = bubble.fontSize ?? legacy.fontSize ?? 16;
      const fontFamily = bubble.fontFamily ?? legacy.fontFamily ?? 'inherit';
      const lhRaw = bubble.lineHeight ?? legacy.lineHeight ?? 1.15;
      const lineHeight = parseFloat(lhRaw) || 1.15;
      const paddingTop = bubble.paddingTop !== undefined ? bubble.paddingTop : 4;
      const paddingRight = bubble.paddingRight !== undefined ? bubble.paddingRight : 4;
      const paddingBottom = bubble.paddingBottom !== undefined ? bubble.paddingBottom : 4;
      const paddingLeft = bubble.paddingLeft !== undefined ? bubble.paddingLeft : 4;
      const strokeColor = bubble.strokeColor ?? legacy.outlineColor ?? null;
      const strokeWidth = bubble.strokeWidth ?? legacy.outlineWidth ?? 0;
      const letterSpacing = bubble.letterSpacing ?? legacy.letterSpacing ?? 0;
      
      report.exportWouldUse = {
        fontSize_raw: bubble.fontSize,
        fontSize_computed: `${fontSize * 1}px`,
        fontFamily: fontFamily,
        lineHeight: lineHeight,
        padding: `${paddingTop}px ${paddingRight}px ${paddingBottom}px ${paddingLeft}px`,
        webkitTextStroke: strokeWidth ? `${strokeWidth * 1}px ${strokeColor || '#000'}` : (strokeColor ? `${2 * 1}px ${strokeColor}` : 'none'),
        letterSpacing: letterSpacing === 'normal' ? 'normal' : `${letterSpacing * 1}px`,
        bboxWidth: bubble.bbox.x1 - bubble.bbox.x0,
        bboxHeight: bubble.bbox.y1 - bubble.bbox.y0,
        note_fontSize: bubble.fontSize === null ? 
          'WARNING: bubble.fontSize is NULL → falls back to 16px. Auto-fit is NOT applied in export!' :
          `bubble.fontSize = ${bubble.fontSize}`,
        note_autoFit: bubble.autoFitText !== false ? 
          'autoFitText is TRUE but there is NO auto-fit logic in the React BubbleOverlay or ExportService!' :
          'autoFitText is FALSE',
      };
      
      // Compare editor computed fontSize vs what export would use
      report.CRITICAL_COMPARISON = {
        editor_fontSize: editorTextCS.fontSize,
        export_fontSize: `${fontSize * 1}px`,
        editor_containerWidth: editorContainerCS.width,
        export_containerWidth: `${bubble.bbox.x1 - bubble.bbox.x0}px`,
        match_fontSize: editorTextCS.fontSize === `${fontSize * 1}px`,
        match_containerWidth: parseFloat(editorContainerCS.width).toFixed(1) === (bubble.bbox.x1 - bubble.bbox.x0).toFixed(1),
      };
    }
    
    return report;
  });
  
  console.log('\n' + '='.repeat(80));
  console.log('EXPORT vs EDITOR DIAGNOSTIC REPORT');
  console.log('='.repeat(80));
  
  if (result.error) {
    console.log('\n❌ ERROR:', result.error);
    console.log('\nPlease make sure:');
    console.log('  1. The app is running at http://localhost:5173');
    console.log('  2. A project with detected text bubbles is loaded');
    console.log('  3. The bubbles are visible in the editor');
    await browser.close();
    return;
  }
  
  console.log('\n📋 Bubble #' + result.bubbleIndex + ': "' + result.bubbleText + '"');
  
  if (result.bubbleData) {
    console.log('\n--- BUBBLE DATA (from Zustand store) ---');
    console.log(JSON.stringify(result.bubbleData, null, 2));
  }
  
  if (result.storeAccess) {
    console.log('\n⚠️', result.storeAccess);
  }
  
  console.log('\n--- EDITOR: Container ---');
  console.log(JSON.stringify(result.editor.container, null, 2));
  
  console.log('\n--- EDITOR: Text Div ---');
  console.log(JSON.stringify(result.editor.textDiv, null, 2));
  
  if (result.editor.lineBreaks) {
    console.log('\n--- EDITOR: Line Wrapping ---');
    if (Array.isArray(result.editor.lineBreaks)) {
      result.editor.lineBreaks.forEach((line, i) => console.log(`  Line ${i + 1}: "${line}"`));
    } else {
      console.log('  ', result.editor.lineBreaks);
    }
  }
  
  if (result.exportMock) {
    console.log('\n--- EXPORT MOCK: Container ---');
    console.log(JSON.stringify(result.exportMock.container, null, 2));
    
    console.log('\n--- EXPORT MOCK: Text Div ---');
    console.log(JSON.stringify(result.exportMock.textDiv, null, 2));
    
    if (result.exportMock.lineBreaks) {
      console.log('\n--- EXPORT MOCK: Line Wrapping ---');
      if (Array.isArray(result.exportMock.lineBreaks)) {
        result.exportMock.lineBreaks.forEach((line, i) => console.log(`  Line ${i + 1}: "${line}"`));
      } else {
        console.log('  ', result.exportMock.lineBreaks);
      }
    }
  }
  
  if (result.exportWouldUse) {
    console.log('\n--- WHAT EXPORT SERVICE WOULD USE ---');
    console.log(JSON.stringify(result.exportWouldUse, null, 2));
  }
  
  if (result.CRITICAL_COMPARISON) {
    console.log('\n' + '='.repeat(60));
    console.log('🔍 CRITICAL COMPARISON');
    console.log('='.repeat(60));
    const cc = result.CRITICAL_COMPARISON;
    console.log(`  Editor font-size:    ${cc.editor_fontSize}`);
    console.log(`  Export font-size:    ${cc.export_fontSize}`);
    console.log(`  Match?               ${cc.match_fontSize ? '✅' : '❌ MISMATCH!'}`);
    console.log();
    console.log(`  Editor container W:  ${cc.editor_containerWidth}`);
    console.log(`  Export container W:  ${cc.export_containerWidth}`);
    console.log(`  Match?               ${cc.match_containerWidth ? '✅' : '❌ MISMATCH!'}`);
  }
  
  console.log('\n' + '='.repeat(80));
  
  await browser.close();
})();
