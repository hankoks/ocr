import React, { useEffect, useState, useRef } from 'react';
import { useRoute, useLocation } from 'wouter';
import useStore from '../../store.js';
import BubbleOverlay from '../workspace/BubbleOverlay.jsx';
import { FontManager } from '../../services/FontManager.js';
import { getSfxAssetFrameStyle, getSfxAssetImageStyle } from '../../utils/sfxAssetStyleUtils.js';

export default function ExportOverlay() {
  const [match, params] = useRoute('/export-overlay/:projectId/:pageId');
  const searchParams = new URLSearchParams(window.location.search);
  const projectId = params?.projectId || searchParams.get('projectId');
  const pageId = params?.pageId || searchParams.get('pageId');

  // Extract scale from query string (e.g., ?scale=2)
  const scale = parseFloat(searchParams.get('scale')) || 1;
  const urlW = parseInt(searchParams.get('w'));
  const urlH = parseInt(searchParams.get('h'));

  // Use injected page data from Puppeteer instead of fetching (bypasses auth issues)
  const [pageData, setPageData] = useState(window.__EXPORT_PAGE_DATA__ || null);
  const [naturalDims, setNaturalDims] = useState((urlW && urlH) ? { w: urlW, h: urlH } : null);
  const [fontsLoaded, setFontsLoaded] = useState(false);
  const [assetsReady, setAssetsReady] = useState(false);
  const containerRef = useRef(null);

  // Placed SFX overlays persisted with the page (see store.savePage).
  // Sorted by zIndex exactly as SFXAssetOverlay does — assets saved before
  // zIndex existed have none, so DOM order decides their stacking and the two
  // renderers must agree on it or the export will not match the editor.
  const sfxAssets = [...(pageData?.sfxAssets || pageData?.data?.sfxAssets || [])]
    .sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0));
  
  useEffect(() => {
    if (!pageData && projectId && pageId) {
      console.log('[ExportOverlay] No pageData injected, fetching from API...');
      fetch(`/api/projects/${projectId}/pages/${pageId}`)
        .then(res => res.json())
        .then(data => {
          if (!data.error) {
            setPageData({ id: pageId, data });
          } else {
            console.error('Failed to fetch page data:', data.error);
          }
        })
        .catch(err => console.error('Fetch error:', err));
    }
  }, [pageData, projectId, pageId]);

  useEffect(() => {
    // Force body to be transparent for Puppeteer overlay capture
    document.documentElement.style.background = 'transparent';
    document.body.style.background = 'transparent';
    const root = document.getElementById('react-root');
    if (root) root.style.background = 'transparent';
    
    // Inject @font-face rules into the DOM
    FontManager.loadFonts().then(() => {
      // Allow BubbleOverlay components to render immediately.
      // This ensures all text elements are in the DOM so the browser knows which fonts to fetch.
      setFontsLoaded(true);
    }).catch(err => {
      console.error('[ExportOverlay] Font loading failed:', err);
      setFontsLoaded(true);
    });
  }, []);

  // Decode every placed SFX asset before signalling readiness. Puppeteer
  // screenshots the moment __EXPORT_READY__ flips, and an <img> that has not
  // finished decoding paints as nothing — the assets would vanish from the
  // exported page.
  useEffect(() => {
    if (!pageData) return;

    const assets = pageData.sfxAssets || pageData.data?.sfxAssets || [];
    if (assets.length === 0) {
      setAssetsReady(true);
      return;
    }

    let cancelled = false;
    Promise.all(assets.map(asset => new Promise(resolve => {
      const img = new Image();
      img.onload = () => resolve();
      img.onerror = () => {
        console.warn(`[ExportOverlay] WARNING: SFX asset "${asset.id}" failed to load!`);
        resolve();
      };
      img.src = asset.png;
    }))).then(() => {
      if (cancelled) return;
      console.log(`[ExportOverlay] ${assets.length} SFX asset(s) decoded.`);
      setAssetsReady(true);
    });

    return () => { cancelled = true; };
  }, [pageData]);

  // Signal Puppeteer when rendering is completely finished
  useEffect(() => {
    if (pageData && fontsLoaded) {
      const bubbles = pageData.bubbles || pageData.data?.bubbles || [];
      const sfxBubbles = bubbles.filter(b => b.type === 'sfx');
      const speechBubbles = bubbles.filter(b => b.type === 'speech' || !b.type);
      
      // Validation: Check if all requested fonts actually loaded
      const requestedFonts = new Set(bubbles.map(b => (b.style || b.sfxStyle)?.fontFamily).filter(Boolean));
      requestedFonts.forEach(font => {
        if (!document.fonts.check(`12px "${font}"`)) {
          console.warn(`[ExportOverlay] WARNING: Font "${font}" failed to load! It will fallback to generic sans-serif.`);
        }
      });
      
      console.log(`[ExportOverlay] Rendering ${bubbles.length} bubbles (${speechBubbles.length} speech, ${sfxBubbles.length} sfx)`);
      sfxBubbles.forEach(b => {
        console.log(`[ExportOverlay] SFX Bubble ID: ${b.id}, text: ${b.translatedText}`);
        console.log(`[ExportOverlay] SFX Style payload:`, JSON.stringify(b.sfxStyle || b.style));
        if (b.id === 'manual_1784831745061' || b.id === 'manual_1784919150373') {
          console.log(`[ExportOverlay] Special debug for ${b.id}:`, JSON.stringify(b, null, 2));
        }
      });
    }

    console.log('[ExportOverlay] Checking readiness:', {
      hasPageData: !!pageData,
      naturalDims,
      fontsLoaded,
      assetsReady,
      sfxAssetCount: sfxAssets.length
    });

    if (pageData && naturalDims && fontsLoaded && assetsReady) {
      console.log('[ExportOverlay] Bubbles rendered! Explicitly waiting for fonts to load...');
      
      const bubbles = pageData.bubbles || pageData.data?.bubbles || [];
      const fontsToLoad = new Set();
      bubbles.forEach(b => {
        const font = b.fontFamily || b.sfxStyle?.fontFamily || b.typography?.fontFamily;
        if (font) fontsToLoad.add(font);
      });

      // Force the browser to download all necessary fonts, even if it hasn't detected them yet
      const promises = Array.from(fontsToLoad).map(font => 
        document.fonts.load(`16px "${font}"`).catch(e => {
          console.warn(`[ExportOverlay] WARNING: Font "${font}" failed to load!`, e);
        })
      );

      Promise.all(promises).then(() => {
        // Double-check with document.fonts.ready just in case
        document.fonts.ready.then(() => {
          console.log('[ExportOverlay] All fonts loaded! Setting window.__EXPORT_READY__');
          // Wait a few frames and a small delay to ensure Chromium finishes painting all SVG filters/gradients
          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              setTimeout(() => {
                window.__EXPORT_READY__ = true;
                console.log('[ExportOverlay] Export ready signal sent!');
              }, 400);
            });
          });
        });
      });
    }
  }, [pageData, naturalDims, fontsLoaded, assetsReady]);

  useEffect(() => {
    if (!naturalDims && pageData?.data) {
       // fallback to page data dimensions if URL params are missing
       setNaturalDims({ w: pageData.data.width || 800, h: pageData.data.height || 1200 });
    }
  }, [naturalDims, pageData]);

  if (!pageData) {
    return null; // Don't render until we have page data injected
  }

  if (!naturalDims) {
    return null; // Don't render until we know the original image dimensions
  }

  // The viewport in Puppeteer will be set to (naturalDims.w * scale) x (naturalDims.h * scale)
  // We use scale() to scale up all SVG coordinates internally while keeping their logical positions intact.
  return (
    <div 
      ref={containerRef}
      style={{
        width: naturalDims.w * scale,
        height: naturalDims.h * scale,
        position: 'relative',
        background: 'transparent', // CRITICAL: Background must be completely transparent
        overflow: 'hidden'
      }}
    >
      <div style={{
        transform: `scale(${scale})`,
        transformOrigin: '0 0',
        width: naturalDims.w,
        height: naturalDims.h,
        position: 'relative'
      }}>
        {/* Render Bubbles using exact same BubbleOverlay as CanvasWorkspace */}
        {(pageData.bubbles || pageData.data?.bubbles)?.map(bubble => {
          return (
            <div key={bubble.id} className="bubble-wrapper-debug" data-type={bubble.type} data-id={bubble.id}>
              <BubbleOverlay id={bubble.id} pageId={pageId} injectedBubble={bubble} isExportMode={true} />
            </div>
          );
        })}

        {/* Placed SFX assets — same geometry as SFXAssetOverlay in the editor,
            minus the drag chrome (outline / remove button / drag handle). */}
        {sfxAssets.map(asset => (
          <div
            key={asset.id}
            className="react-sfx-asset-overlay"
            data-id={asset.id}
            style={getSfxAssetFrameStyle(asset)}
          >
            <img
              src={asset.png}
              alt={`SFX ${asset.id}`}
              draggable={false}
              style={getSfxAssetImageStyle()}
            />
          </div>
        ))}
      </div>
    </div>
  );
}
