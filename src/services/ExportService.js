import { getBubbleExportContainerStyle, getBubbleTextStyle, getBubbleSfxStyle } from '../utils/bubbleStyleUtils.js';
import { authFetch, API_BASE } from '../auth/authApi.js';

// Cache for base64-encoded font data to avoid re-fetching
const fontDataCache = new Map();

/**
 * Fetches a font file and returns a base64-encoded @font-face CSS rule.
 * Results are cached so each font is only fetched once per session.
 */
async function getBase64FontFace(fontFamily, fontStyle = 'normal', fontWeight = 'normal') {
  const cacheKey = `${fontFamily}__${fontStyle}__${fontWeight}`;
  if (fontDataCache.has(cacheKey)) return fontDataCache.get(cacheKey);

  // Try common font file paths
  const styleSuffix = fontStyle === 'italic' ? '-Italic' : '';
  const candidates = [
    `/fonts/${fontFamily}${styleSuffix}.woff2`,
    `/fonts/${fontFamily}${styleSuffix}.ttf`,
    `/fonts/${fontFamily}.woff2`,
    `/fonts/${fontFamily}.ttf`,
  ];

  for (const url of candidates) {
    try {
      const resp = await fetch(url);
      if (!resp.ok) continue;
      const blob = await resp.blob();
      const base64 = await new Promise((resolve) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result);
        reader.readAsDataURL(blob);
      });
      const format = url.endsWith('.woff2') ? 'woff2' : 'truetype';
      const css = `@font-face { font-family: '${fontFamily}'; src: url(${base64}) format('${format}'); font-style: ${fontStyle}; font-weight: ${fontWeight}; }`;
      fontDataCache.set(cacheKey, css);
      return css;
    } catch (e) {
      // try next candidate
    }
  }

  // Also try the backend font API
  try {
    const resp = await authFetch('/api/fonts');
    if (resp.ok) {
      const { fonts } = await resp.json();
      const match = fonts.find(f => f.name === fontFamily);
      if (match) {
        const fontResp = await authFetch(match.url);
        if (fontResp.ok) {
          const blob = await fontResp.blob();
          const base64 = await new Promise((resolve) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(reader.result);
            reader.readAsDataURL(blob);
          });
          const css = `@font-face { font-family: '${fontFamily}'; src: url(${base64}) format('${match.format || 'truetype'}'); font-style: ${fontStyle}; font-weight: ${fontWeight}; }`;
          fontDataCache.set(cacheKey, css);
          return css;
        }
      }
    }
  } catch (e) {
    // ignore
  }

  fontDataCache.set(cacheKey, ''); // cache miss — don't retry
  return '';
}

/**
 * Collects all unique fonts used by the given bubbles and returns
 * a combined CSS string with embedded base64 @font-face rules.
 */
async function buildEmbeddedFontCss(bubbles) {
  const seen = new Set();
  const requests = [];

  for (const bubble of bubbles) {
    const family = bubble.fontFamily || 'CCMightyMouth';
    const style = bubble.fontStyle || 'normal';
    const weight = bubble.fontWeight || 'normal';
    const key = `${family}__${style}__${weight}`;
    if (!seen.has(key)) {
      seen.add(key);
      requests.push(getBase64FontFace(family, style, weight));
    }
  }

  const results = await Promise.all(requests);
  return results.filter(Boolean).join('\n');
}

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

export const ExportService = {
  /**
   * Generates a composite image of a single page and triggers download.
   * @param {File|Blob} imageBlob - The original or cleaned image.
   * @param {Array} bubbles - Array of bubble objects.
   * @param {Function} onProgress - Progress callback.
   * @param {AbortSignal} signal - Abort signal.
   */
  async exportSinglePage(imageBlob, bubbles, onProgress, signal) {
    if (!imageBlob) {
      throw new Error("No image available for export.");
    }
    
    onProgress(10, 'Loading image...');
    
    const imgUrl = URL.createObjectURL(imageBlob);
    
    return new Promise((resolve, reject) => {
      const img = new Image();
      
      const checkAbort = () => {
        if (signal && signal.aborted) {
          resolve();
          return true;
        }
        return false;
      };

      if (checkAbort()) return;

      img.onload = async () => {
        if (checkAbort()) return;
        URL.revokeObjectURL(imgUrl);
        
        onProgress(30, 'Embedding fonts...');
        if (typeof document !== 'undefined' && document.fonts) {
          await document.fonts.ready;
        }
        // Build base64-encoded @font-face CSS for embedding inside SVG data URLs
        const embeddedFontCss = await buildEmbeddedFontCss(bubbles);
        
        onProgress(40, 'Rendering image...');
        
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        
        // 1. Draw base image
        ctx.drawImage(img, 0, 0);

        // In the new architecture, bubbles coordinates are relative to natural image dimensions.
        // Therefore, scaleX and scaleY are 1.
        const scaleX = 1;
        const scaleY = 1;

        onProgress(60, 'Rendering text...');
        
        // 2. Draw Bubbles via SVG serialization
        const drawBubbleSvg = (bubble, scaleX, scaleY) => {
          return new Promise((resolve) => {
            const text = bubble.translatedText || bubble.originalText || "";
            if (!text.trim() && bubble.type !== 'sfx') return resolve();

            const w = (bubble.bbox.x1 - bubble.bbox.x0) * scaleX;
            const h = (bubble.bbox.y1 - bubble.bbox.y0) * scaleY;
            const x = bubble.bbox.x0 * scaleX;
            const y = bubble.bbox.y0 * scaleY;

            let innerHtml = '';

            if (bubble.type === 'sfx') {
              const sfx = getBubbleSfxStyle(bubble);
              const lines = text ? text.split('\n') : [];
              const tspanHtml = lines.map((line, i) => {
                const fSize = parseFloat(sfx.fontSize) || 24;
                const dy = i === 0 ? `-${(lines.length - 1) * sfx.lineHeight * fSize / 2}px` : `${sfx.lineHeight}em`;
                return `<tspan x="50%" dy="${dy}">${escapeHtml(line)}</tspan>`;
              }).join('');

              innerHtml = `
                <svg width="100%" height="100%" style="overflow:visible;transform:rotate(${sfx.rotation}deg);opacity:${sfx.opacity};">
                  <defs>
                    <filter id="shadow-${bubble.id}">
                      <feDropShadow dx="${sfx.shadowOffsetX}" dy="${sfx.shadowOffsetY}" stdDeviation="${sfx.shadowBlur}" flood-color="${sfx.shadowColor}" />
                    </filter>
                  </defs>
                  <text 
                    x="50%" 
                    y="50%" 
                    dominant-baseline="middle" 
                    text-anchor="middle"
                    font-family="${escapeHtml(sfx.fontFamily)}"
                    font-size="${sfx.fontSize}px"
                    font-weight="${sfx.fontWeight}"
                    font-style="${sfx.fontStyle}"
                    letter-spacing="${sfx.letterSpacing}px"
                    fill="${sfx.textColor}"
                    stroke="${sfx.strokeColor}"
                    stroke-width="${sfx.strokeWidth}"
                    stroke-linejoin="round"
                    filter="url(#shadow-${bubble.id})"
                  >
                    ${tspanHtml}
                  </text>
                </svg>
              `;
            } else {
              const containerStyle = getBubbleExportContainerStyle(bubble);
              const textStyle = getBubbleTextStyle(bubble, scaleY);
              
              const containerStr = styleObjToStr(containerStyle);
              const textStr = styleObjToStr(textStyle);
              
              // IMPORTANT: No whitespace/indentation inside the template!
              // white-space:pre-wrap would preserve template indentation as visible spaces.
              innerHtml = `<div xmlns="http://www.w3.org/1999/xhtml" style="${containerStr}"><div style="${textStr}">${escapeHtml(text)}</div></div>`;
            }

            const svgStr = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${embeddedFontCss ? `<style>${embeddedFontCss}</style>` : ''}<foreignObject width="100%" height="100%">${innerHtml}</foreignObject></svg>`;

            const bimg = new Image();
            bimg.onload = () => {
              ctx.drawImage(bimg, x, y);
              resolve();
            };
            bimg.onerror = () => {
              console.error('Failed to render bubble SVG to canvas', bubble);
              resolve(); 
            };
            bimg.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgStr.trim());
          });
        };

        for (const bubble of bubbles) {
          if (checkAbort()) break;
          await drawBubbleSvg(bubble, scaleX, scaleY);
        }
        
        onProgress(90, 'Preparing download...');
        
        // Use toBlob instead of toDataURL to prevent browser UI freezing for large images
        canvas.toBlob((blob) => {
          if (checkAbort()) return;
          
          if (!blob) {
            reject(new Error("Failed to generate image blob."));
            return;
          }
          
          const finalUrl = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = finalUrl;
          a.download = `lensocr_export_${Date.now()}.png`;
          a.click();
          
          if (typeof window !== 'undefined') window.__exportedBlob = blob; // test hook
          
          // Cleanup
          setTimeout(() => URL.revokeObjectURL(finalUrl), 1000);
          resolve();
        }, 'image/png');
      };
      
      img.onerror = () => {
        URL.revokeObjectURL(imgUrl);
        reject(new Error("Failed to load image for export."));
      };
      
      img.src = imgUrl;
    });
  }
};
