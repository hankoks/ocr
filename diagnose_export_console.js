// ============================================================
// PASTE THIS INTO YOUR BROWSER CONSOLE while viewing a project
// with text bubbles visible in the editor.
// ============================================================

(async function diagnoseExportVsEditor() {
  const report = {};
  
  // ---- 1. Get bubble data from Zustand store ----
  const state = window.useStore?.getState?.();
  if (!state || !state.bubbles || state.bubbles.length === 0) {
    console.error('❌ No bubbles found in store. Load a project first.');
    return;
  }
  
  // Find first non-sfx bubble with text
  const bubble = state.bubbles.find(b => 
    b.type !== 'sfx' && (b.translatedText || b.originalText)?.trim().length > 3
  );
  if (!bubble) {
    console.error('❌ No text bubble found with content.');
    return;
  }
  
  const bubbleIdx = state.bubbles.indexOf(bubble);
  const text = bubble.translatedText || bubble.originalText;
  console.log(`📋 Analyzing bubble #${bubbleIdx}: "${text.substring(0, 60)}..."`);
  
  // ---- 2. Find this bubble's editor DOM element ----
  const overlays = document.querySelectorAll('.react-bubble-overlay');
  let editorContainer = overlays[bubbleIdx];
  let editorTextDiv = null;
  
  if (editorContainer) {
    // Find the text div child (not badge, not resize handle)
    for (const child of editorContainer.children) {
      if (child.tagName === 'DIV' && child.style.fontSize && child.style.whiteSpace === 'pre-wrap') {
        editorTextDiv = child;
        break;
      }
    }
  }
  
  if (!editorTextDiv) {
    // Try harder - look for any div with the text content
    for (const overlay of overlays) {
      for (const child of overlay.children) {
        if (child.textContent?.includes(text.substring(0, 20))) {
          editorContainer = overlay;
          editorTextDiv = child;
          break;
        }
      }
      if (editorTextDiv) break;
    }
  }
  
  if (!editorTextDiv) {
    console.error('❌ Could not find editor text element in DOM. Are bubbles visible?');
    console.log('   Overlays found:', overlays.length);
    return;
  }
  
  // ---- 3. Measure EDITOR computed styles ----
  const ecs = getComputedStyle(editorContainer);
  const ets = getComputedStyle(editorTextDiv);
  
  report.editor = {
    container_width: ecs.width,
    container_height: ecs.height,
    container_boxSizing: ecs.boxSizing,
    container_display: ecs.display,
    container_padding: ecs.padding,
    text_width: ets.width,
    text_height: ets.height,
    text_fontSize: ets.fontSize,
    text_fontFamily: ets.fontFamily,
    text_fontWeight: ets.fontWeight,
    text_fontStyle: ets.fontStyle,
    text_lineHeight: ets.lineHeight,
    text_letterSpacing: ets.letterSpacing,
    text_whiteSpace: ets.whiteSpace,
    text_wordBreak: ets.wordBreak,
    text_overflowWrap: ets.overflowWrap,
    text_padding: ets.padding,
    text_boxSizing: ets.boxSizing,
    text_webkitTextStroke: ets.webkitTextStrokeWidth + ' ' + ets.webkitTextStrokeColor,
    text_offsetWidth: editorTextDiv.offsetWidth,
    text_clientWidth: editorTextDiv.clientWidth,
    text_scrollWidth: editorTextDiv.scrollWidth,
    text_scrollHeight: editorTextDiv.scrollHeight,
  };
  
  // ---- 4. What ExportService would compute ----
  const legacy = bubble.typography || {};
  const expFontSize = bubble.fontSize ?? legacy.fontSize ?? 16;
  const expFontFamily = bubble.fontFamily ?? legacy.fontFamily ?? 'inherit';
  const expFontWeight = bubble.fontWeight ?? (legacy.bold ? '800' : 'normal');
  const expFontStyle = bubble.fontStyle ?? (legacy.italic ? 'italic' : 'normal');
  const expColor = bubble.color ?? legacy.color ?? '#fff';
  const expStrokeColor = bubble.strokeColor ?? legacy.outlineColor ?? null;
  const expStrokeWidth = bubble.strokeWidth ?? legacy.outlineWidth ?? 0;
  const expTextAlign = bubble.textAlign ?? legacy.textAlign ?? 'center';
  const expLetterSpacing = bubble.letterSpacing ?? legacy.letterSpacing ?? 0;
  const lhRaw = bubble.lineHeight ?? legacy.lineHeight ?? 1.15;
  const expLineHeight = parseFloat(lhRaw) || 1.15;
  const pT = bubble.paddingTop !== undefined ? bubble.paddingTop : 4;
  const pR = bubble.paddingRight !== undefined ? bubble.paddingRight : 4;
  const pB = bubble.paddingBottom !== undefined ? bubble.paddingBottom : 4;
  const pL = bubble.paddingLeft !== undefined ? bubble.paddingLeft : 4;
  const bboxW = bubble.bbox.x1 - bubble.bbox.x0;
  const bboxH = bubble.bbox.y1 - bubble.bbox.y0;
  
  report.bubbleData = {
    fontSize_raw: bubble.fontSize,
    autoFitText: bubble.autoFitText,
    bbox: `${bboxW.toFixed(1)} x ${bboxH.toFixed(1)}`,
  };
  
  report.exportWouldUse = {
    svgWidth: bboxW,
    svgHeight: bboxH,
    fontSize: `${expFontSize}px`,
    fontFamily: expFontFamily,
    fontWeight: expFontWeight,
    fontStyle: expFontStyle,
    lineHeight: expLineHeight,
    letterSpacing: expLetterSpacing === 'normal' ? 'normal' : `${expLetterSpacing}px`,
    padding: `${pT}px ${pR}px ${pB}px ${pL}px`,
    webkitTextStroke: expStrokeWidth ? `${expStrokeWidth}px ${expStrokeColor || '#000'}` : 'none',
  };
  
  // ---- 5. Create MOCK export container and measure ----
  // Replicate ExportService foreignObject HTML exactly
  const escapeHtml = (unsafe) => {
    if (!unsafe) return '';
    return String(unsafe).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#039;");
  };
  const styleObjToStr = (style) => {
    return Object.entries(style).map(([k, v]) => {
      let cssKey = k.replace(/([A-Z])/g, '-$1').toLowerCase();
      if (cssKey.startsWith('webkit-') || cssKey.startsWith('moz-')) cssKey = `-${cssKey}`;
      return `${cssKey}:${v}`;
    }).join(';');
  };
  
  // This is exactly what getBubbleExportContainerStyle returns
  const exportContainerStyle = {
    width: '100%',
    height: '100%',
    display: 'flex',
    alignItems: bubble.verticalAlign === 'top' ? 'flex-start' : (bubble.verticalAlign === 'bottom' ? 'flex-end' : 'center'),
    justifyContent: 'center',
    opacity: bubble.opacity !== undefined ? bubble.opacity : 1,
    transform: `rotate(${bubble.rotation || 0}deg)`,
    boxSizing: 'border-box',
  };
  
  // This is exactly what getBubbleTextStyle returns with scale=1
  const exportTextStyle = {
    color: expColor,
    fontSize: `${expFontSize}px`,
    fontFamily: expFontFamily,
    fontWeight: expFontWeight,
    fontStyle: expFontStyle,
    textAlign: expTextAlign,
    letterSpacing: expLetterSpacing === 'normal' ? 'normal' : `${expLetterSpacing}px`,
    lineHeight: expLineHeight,
    textDecoration: bubble.textDecoration || 'none',
    pointerEvents: 'none',
    textShadow: expStrokeColor ? 'none' : `0px 1px 2px rgba(0,0,0,0.8)`,
    WebkitTextStroke: expStrokeWidth ? `${expStrokeWidth}px ${expStrokeColor || '#000'}` : (expStrokeColor ? `2px ${expStrokeColor}` : 'none'),
    paddingTop: `${pT}px`,
    paddingBottom: `${pB}px`,
    paddingLeft: `${pL}px`,
    paddingRight: `${pR}px`,
    width: '100%',
    boxSizing: 'border-box',
    whiteSpace: 'pre-wrap',
    wordBreak: 'break-word',
  };
  
  const containerStr = styleObjToStr(exportContainerStyle);
  const textStr = styleObjToStr(exportTextStyle);
  
  // Create an off-screen mock that simulates the foreignObject environment
  const mockWrapper = document.createElement('div');
  mockWrapper.style.cssText = `position:fixed;top:-9999px;left:-9999px;width:${bboxW}px;height:${bboxH}px;overflow:hidden;visibility:hidden;`;
  const mockContainer = document.createElement('div');
  mockContainer.style.cssText = containerStr;
  const mockText = document.createElement('div');
  mockText.style.cssText = textStr;
  mockText.textContent = text;
  mockContainer.appendChild(mockText);
  mockWrapper.appendChild(mockContainer);
  document.body.appendChild(mockWrapper);
  
  // Wait for layout
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  
  const mcs = getComputedStyle(mockContainer);
  const mts = getComputedStyle(mockText);
  
  report.exportMock = {
    container_width: mcs.width,
    container_height: mcs.height,
    container_boxSizing: mcs.boxSizing,
    container_display: mcs.display,
    container_padding: mcs.padding,
    text_width: mts.width,
    text_height: mts.height,
    text_fontSize: mts.fontSize,
    text_fontFamily: mts.fontFamily,
    text_fontWeight: mts.fontWeight,
    text_fontStyle: mts.fontStyle,
    text_lineHeight: mts.lineHeight,
    text_letterSpacing: mts.letterSpacing,
    text_whiteSpace: mts.whiteSpace,
    text_wordBreak: mts.wordBreak,
    text_overflowWrap: mts.overflowWrap,
    text_padding: mts.padding,
    text_boxSizing: mts.boxSizing,
    text_webkitTextStroke: mts.webkitTextStrokeWidth + ' ' + mts.webkitTextStrokeColor,
    text_offsetWidth: mockText.offsetWidth,
    text_clientWidth: mockText.clientWidth,
    text_scrollWidth: mockText.scrollWidth,
    text_scrollHeight: mockText.scrollHeight,
  };
  
  // Cleanup
  document.body.removeChild(mockWrapper);
  
  // ---- 6. DIFF ----
  console.log('\n%c════════════════════════════════════════════════════════', 'color: #00d4aa; font-weight: bold');
  console.log('%c  EXPORT vs EDITOR DIAGNOSTIC REPORT', 'color: #00d4aa; font-size: 16px; font-weight: bold');
  console.log('%c════════════════════════════════════════════════════════', 'color: #00d4aa; font-weight: bold');
  
  console.log('\n%c📦 BUBBLE DATA', 'color: #ff0; font-weight: bold');
  console.table(report.bubbleData);
  
  console.log('\n%c🔑 CRITICAL: What Export Would Use vs Editor', 'color: #f44; font-weight: bold; font-size: 14px');
  
  const editorFontSize = parseFloat(report.editor.text_fontSize);
  const exportFontSize = expFontSize;
  const editorContainerW = parseFloat(report.editor.container_width);
  const exportContainerW = bboxW;
  const editorLineHeight = report.editor.text_lineHeight;
  const exportLineHeight = report.exportMock.text_lineHeight;
  const editorTextWidth = parseFloat(report.editor.text_width);
  const exportTextWidth = parseFloat(report.exportMock.text_width);
  
  const diffs = [];
  
  if (Math.abs(editorFontSize - exportFontSize) > 0.1) {
    diffs.push({ property: 'font-size', editor: report.editor.text_fontSize, export: `${exportFontSize}px`, verdict: '❌ MISMATCH' });
  } else {
    diffs.push({ property: 'font-size', editor: report.editor.text_fontSize, export: `${exportFontSize}px`, verdict: '✅ Match' });
  }
  
  if (Math.abs(editorContainerW - exportContainerW) > 0.5) {
    diffs.push({ property: 'container width', editor: report.editor.container_width, export: `${exportContainerW}px`, verdict: '❌ MISMATCH' });
  } else {
    diffs.push({ property: 'container width', editor: report.editor.container_width, export: `${exportContainerW}px`, verdict: '✅ Match' });
  }
  
  if (Math.abs(editorTextWidth - exportTextWidth) > 0.5) {
    diffs.push({ property: 'text div width', editor: report.editor.text_width, export: report.exportMock.text_width, verdict: '❌ MISMATCH' });
  } else {
    diffs.push({ property: 'text div width', editor: report.editor.text_width, export: report.exportMock.text_width, verdict: '✅ Match' });
  }
  
  if (editorLineHeight !== exportLineHeight) {
    diffs.push({ property: 'line-height', editor: editorLineHeight, export: exportLineHeight, verdict: '❌ MISMATCH' });
  } else {
    diffs.push({ property: 'line-height', editor: editorLineHeight, export: exportLineHeight, verdict: '✅ Match' });
  }
  
  if (report.editor.text_fontFamily !== report.exportMock.text_fontFamily) {
    diffs.push({ property: 'font-family', editor: report.editor.text_fontFamily, export: report.exportMock.text_fontFamily, verdict: '❌ MISMATCH' });
  } else {
    diffs.push({ property: 'font-family', editor: report.editor.text_fontFamily, export: report.exportMock.text_fontFamily, verdict: '✅ Match' });
  }
  
  if (report.editor.text_padding !== report.exportMock.text_padding) {
    diffs.push({ property: 'padding', editor: report.editor.text_padding, export: report.exportMock.text_padding, verdict: '❌ MISMATCH' });
  } else {
    diffs.push({ property: 'padding', editor: report.editor.text_padding, export: report.exportMock.text_padding, verdict: '✅ Match' });
  }
  
  if (report.editor.text_webkitTextStroke !== report.exportMock.text_webkitTextStroke) {
    diffs.push({ property: '-webkit-text-stroke', editor: report.editor.text_webkitTextStroke, export: report.exportMock.text_webkitTextStroke, verdict: '❌ MISMATCH' });
  } else {
    diffs.push({ property: '-webkit-text-stroke', editor: report.editor.text_webkitTextStroke, export: report.exportMock.text_webkitTextStroke, verdict: '✅ Match' });
  }
  
  if (report.editor.text_letterSpacing !== report.exportMock.text_letterSpacing) {
    diffs.push({ property: 'letter-spacing', editor: report.editor.text_letterSpacing, export: report.exportMock.text_letterSpacing, verdict: '❌ MISMATCH' });
  } else {
    diffs.push({ property: 'letter-spacing', editor: report.editor.text_letterSpacing, export: report.exportMock.text_letterSpacing, verdict: '✅ Match' });
  }
  
  console.table(diffs);
  
  console.log('\n%c📏 FULL EDITOR VALUES', 'color: #7857ff; font-weight: bold');
  console.table(report.editor);
  
  console.log('\n%c📏 FULL EXPORT MOCK VALUES', 'color: #ff8c00; font-weight: bold');
  console.table(report.exportMock);
  
  console.log('\n%c📐 WHAT EXPORT SERVICE WOULD COMPUTE', 'color: #ff8c00; font-weight: bold');
  console.table(report.exportWouldUse);
  
  // ---- 7. Special warnings ----
  if (bubble.fontSize === null || bubble.fontSize === undefined) {
    console.log('\n%c⚠️  WARNING: bubble.fontSize is NULL/undefined!', 'color: #f44; font-size: 14px; font-weight: bold');
    console.log('%c   getBubbleTextStyle falls back to 16px.', 'color: #f44');
    console.log('%c   But the editor DOM shows fontSize=' + report.editor.text_fontSize, 'color: #f44');
    console.log('%c   If these differ, auto-fit is computing a size the export doesn\'t know about!', 'color: #f44');
  }
  
  if (bubble.autoFitText !== false) {
    console.log('\n%c⚠️  autoFitText is ENABLED but:', 'color: #ff0; font-size: 14px; font-weight: bold');
    console.log('%c   - BubbleOverlay.jsx has NO auto-fit logic (no useEffect/useRef to shrink text)', 'color: #ff0');
    console.log('%c   - ExportService.js has NO auto-fit logic', 'color: #ff0');
    console.log('%c   - fitTextToBubble() in main.js is only used for legacy manual bubbles', 'color: #ff0');
    console.log('%c   → The "Auto Fit" toggle may be a dead feature in the React pipeline!', 'color: #ff0');
  }
  
  console.log('\n%c════════════════════════════════════════════════════════', 'color: #00d4aa; font-weight: bold');
  
  return report;
})();
