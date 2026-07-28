import React, { useState, useRef, useEffect } from 'react';
import useStore from '../../store.js';

const SFX_COLOR       = '#ff6b2b';   // orange — distinct from OCR green (#00d4aa)
const SFX_BG_ALPHA    = 'rgba(255, 107, 43, 0.12)';
const SFX_LABEL_BG    = 'rgba(255, 107, 43, 0.85)';
const PREVIEW_COLOR   = 'rgba(255, 107, 43, 0.25)';

/**
 * SFXSelectionOverlay
 *
 * Renders on top of the page image when sfxSelectMode is active.
 * Allows the user to draw rectangles that become SFX regions.
 * Existing regions are shown as persistent labeled boxes.
 *
 * Coordinates are in natural image pixels (same space as bubble bboxes).
 *
 * @prop {string} pageId      - which page we're operating on
 * @prop {{ w, h }} naturalDims - natural image dimensions from the <img> element
 */
export default function SFXSelectionOverlay({ pageId, naturalDims }) {
  const sfxRegions        = useStore(s => s.sfxRegions);
  const addSfxRegion      = useStore(s => s.addSfxRegion);
  const removeSfxRegion   = useStore(s => s.removeSfxRegion);
  const setIsDrawingSfx   = useStore(s => s.setIsDrawingSfx);

  const containerRef = useRef(null);
  const [drawing, setDrawing] = useState(null); // { startX, startY, currentX, currentY }

  useEffect(() => {
    return () => setIsDrawingSfx(false); // Cleanup on unmount
  }, [setIsDrawingSfx]);

  // ── Pointer handlers ──────────────────────────────────────────────────────

  const toImageCoords = (clientX, clientY) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    const zoomLevel = window.zoomLevel || 1;
    return {
      x: (clientX - rect.left) / zoomLevel,
      y: (clientY - rect.top)  / zoomLevel,
    };
  };

  const handlePointerDown = (e) => {
    // Only start drawing on the overlay background, not on a region box, and only with primary button (left click)
    if (e.target !== containerRef.current || e.button !== 0) return;
    e.preventDefault();
    const { x, y } = toImageCoords(e.clientX, e.clientY);
    setDrawing({ startX: x, startY: y, currentX: x, currentY: y });
    setIsDrawingSfx(true);
    containerRef.current?.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e) => {
    if (!drawing) return;
    e.preventDefault();
    const { x, y } = toImageCoords(e.clientX, e.clientY);
    setDrawing(prev => ({ ...prev, currentX: x, currentY: y }));
  };

  const handlePointerUp = (e) => {
    if (!drawing) return;
    e.preventDefault();
    const { startX, startY, currentX, currentY } = drawing;
    setDrawing(null);
    setIsDrawingSfx(false);

    const x      = Math.min(startX, currentX);
    const y      = Math.min(startY, currentY);
    const width  = Math.abs(currentX - startX);
    const height = Math.abs(currentY - startY);

    // Ignore tiny accidental taps (< 10px in either dimension)
    if (width < 10 || height < 10) return;

    addSfxRegion({ x, y, width, height, pageId });
  };

  // ── Filter regions for this page only ─────────────────────────────────────
  const pageRegions = sfxRegions.filter(r => !r.pageId || r.pageId === pageId);

  // ── Live drawing preview rect ─────────────────────────────────────────────
  const previewRect = drawing ? {
    left:   Math.min(drawing.startX, drawing.currentX),
    top:    Math.min(drawing.startY, drawing.currentY),
    width:  Math.abs(drawing.currentX - drawing.startX),
    height: Math.abs(drawing.currentY - drawing.startY),
  } : null;

  return (
    <div
      ref={containerRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerUp}
      style={{
        position:      'absolute',
        top:           0,
        left:          0,
        width:         '100%',
        height:        '100%',
        cursor:        drawing ? 'crosshair' : 'crosshair',
        touchAction:   'none',
        pointerEvents: 'auto',
        zIndex:        25,  // above CanvasWorkspace (z=20) but below modals
        userSelect:    'none',
      }}
    >
      {/* ── Existing SFX regions ── */}
      {pageRegions.map((region, index) => (
        <div
          key={region.id}
          style={{
            position:     'absolute',
            left:         `${region.x}px`,
            top:          `${region.y}px`,
            width:        `${region.width}px`,
            height:       `${region.height}px`,
            border:       `2px solid ${SFX_COLOR}`,
            background:   SFX_BG_ALPHA,
            pointerEvents: 'none',  // let overlay capture all events
            boxSizing:    'border-box',
          }}
        >
          {/* Label pill */}
          <div style={{
            position:      'absolute',
            top:           '-22px',
            left:          '-1px',
            background:    SFX_LABEL_BG,
            color:         '#fff',
            fontSize:      '11px',
            fontWeight:    'bold',
            padding:       '2px 7px',
            borderRadius:  '4px 4px 0 0',
            whiteSpace:    'nowrap',
            display:       'flex',
            alignItems:    'center',
            gap:           '6px',
            lineHeight:    '18px',
            pointerEvents: 'auto',
          }}>
            🔊 SFX #{index + 1}
            <span
              role="button"
              onClick={(e) => { e.stopPropagation(); removeSfxRegion(region.id); }}
              style={{
                cursor:      'pointer',
                opacity:     0.8,
                fontWeight:  'normal',
                fontSize:    '13px',
                lineHeight:  '1',
                marginLeft:  '2px',
              }}
              title="Remove this SFX region"
            >
              ✕
            </span>
          </div>

          {/* Corner size hint */}
          <div style={{
            position:     'absolute',
            bottom:       '2px',
            right:        '4px',
            fontSize:     '9px',
            color:        SFX_COLOR,
            opacity:      0.8,
            pointerEvents: 'none',
            fontFamily:   'monospace',
          }}>
            {Math.round(region.width)}×{Math.round(region.height)}
          </div>
        </div>
      ))}

      {/* ── Live drawing preview ── */}
      {previewRect && (
        <div style={{
          position:   'absolute',
          left:       `${previewRect.left}px`,
          top:        `${previewRect.top}px`,
          width:      `${previewRect.width}px`,
          height:     `${previewRect.height}px`,
          border:     `2px dashed ${SFX_COLOR}`,
          background: PREVIEW_COLOR,
          pointerEvents: 'none',
        }} />
      )}

      {/* ── Mode indicator banner (top-center, non-blocking) ── */}
      {pageRegions.length === 0 && !drawing && (
        <div style={{
          position:       'absolute',
          top:            '60px',
          left:           '50%',
          transform:      'translateX(-50%)',
          background:     'rgba(255, 107, 43, 0.15)',
          border:         `1px dashed ${SFX_COLOR}`,
          borderRadius:   '8px',
          padding:        '10px 20px',
          color:          SFX_COLOR,
          fontSize:       '13px',
          fontWeight:     '500',
          whiteSpace:     'nowrap',
          pointerEvents:  'none',
          backdropFilter: 'blur(4px)',
        }}>
          🔊 SFX Mode — Draw rectangles over sound effects
        </div>
      )}
    </div>
  );
}
