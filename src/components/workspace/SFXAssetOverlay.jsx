import React, { useRef, useCallback } from 'react';
import useStore from '../../store.js';
import { getSfxAssetFrameStyle, getSfxAssetImageStyle } from '../../utils/sfxAssetStyleUtils.js';

/**
 * SFXAssetOverlay
 *
 * Renders placed translated SFX assets as draggable transparent PNG layers
 * on top of the page image. Each asset can be:
 *   - Dragged to reposition
 *   - Resized from the corner grip (hold Shift to keep its aspect ratio)
 *   - Reordered through the layer stack via the ▲ / ▼ buttons
 *   - Removed via the × button
 *
 * Coordinates are in natural image pixels (same space as bubble bboxes).
 * The overlay fills the parent container (the page image wrapper).
 *
 * @prop {string} pageId - which page to show assets for
 */
export default function SFXAssetOverlay({ pageId }) {
  const sfxAssets       = useStore(s => s.sfxAssets);
  const moveSfxAsset    = useStore(s => s.moveSfxAsset);
  const resizeSfxAsset  = useStore(s => s.resizeSfxAsset);
  const reorderSfxAsset = useStore(s => s.reorderSfxAsset);
  const removeSfxAsset  = useStore(s => s.removeSfxAsset);

  // Only show assets belonging to this page, painted bottom-of-stack first.
  // zIndex drives the actual layering; sorting keeps DOM order agreeing with it
  // so assets without an explicit zIndex still stack predictably.
  const pageAssets = sfxAssets
    .filter(a => !a.pageId || a.pageId === pageId)
    .slice()
    .sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0));

  if (pageAssets.length === 0) return null;

  return (
    <div
      style={{
        position:      'absolute',
        top:           0,
        left:          0,
        width:         '100%',
        height:        '100%',
        pointerEvents: 'none',   // container is pass-through; children capture events
        zIndex:        30,       // above SFXSelectionOverlay (z=25)
        userSelect:    'none',
      }}
    >
      {pageAssets.map(asset => (
        <DraggableAsset
          key={asset.id}
          asset={asset}
          onMove={moveSfxAsset}
          onResize={resizeSfxAsset}
          onReorder={reorderSfxAsset}
          onRemove={removeSfxAsset}
        />
      ))}
    </div>
  );
}

// ─── Draggable single asset ────────────────────────────────────────────────────

function DraggableAsset({ asset, onMove, onResize, onReorder, onRemove }) {
  const dragState   = useRef(null); // { startClientX, startClientY, startX, startY }
  const resizeState = useRef(null); // { startClientX, startClientY, startW, startH }
  const wrapRef     = useRef(null);

  const handlePointerDown = useCallback((e) => {
    // Only respond to left-click; ignore right-click and touch on remove button
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();

    dragState.current = {
      startClientX: e.clientX,
      startClientY: e.clientY,
      startX:       asset.x,
      startY:       asset.y,
    };

    wrapRef.current?.setPointerCapture(e.pointerId);
  }, [asset.x, asset.y]);

  const handlePointerMove = useCallback((e) => {
    if (!dragState.current) return;
    e.preventDefault();

    const zoomLevel = window.zoomLevel || 1;
    const dx = (e.clientX - dragState.current.startClientX) / zoomLevel;
    const dy = (e.clientY - dragState.current.startClientY) / zoomLevel;

    onMove(
      asset.id,
      dragState.current.startX + dx,
      dragState.current.startY + dy
    );
  }, [asset.id, onMove]);

  const handlePointerUp = useCallback((e) => {
    if (!dragState.current) return;
    e.preventDefault();
    dragState.current = null;
  }, []);

  // ── Resize (corner grip) ────────────────────────────────────────────────────
  // Kept on its own pointer-capture so a resize drag never reaches the body's
  // move handler and translates the asset at the same time.

  const handleResizeDown = useCallback((e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();

    resizeState.current = {
      startClientX: e.clientX,
      startClientY: e.clientY,
      startW:       asset.width,
      startH:       asset.height,
    };

    e.currentTarget.setPointerCapture(e.pointerId);
  }, [asset.width, asset.height]);

  const handleResizeMove = useCallback((e) => {
    if (!resizeState.current) return;
    e.preventDefault();
    e.stopPropagation();

    const zoomLevel = window.zoomLevel || 1;
    const { startClientX, startClientY, startW, startH } = resizeState.current;
    const dx = (e.clientX - startClientX) / zoomLevel;
    const dy = (e.clientY - startClientY) / zoomLevel;

    let width  = startW + dx;
    let height = startH + dy;

    // Shift locks the original aspect ratio — driven by whichever axis the user
    // pulled further, so the grip keeps up with the pointer in both directions.
    if (e.shiftKey && startW > 0 && startH > 0) {
      const aspect = startW / startH;
      if (Math.abs(dx) > Math.abs(dy)) height = width / aspect;
      else                             width  = height * aspect;
    }

    onResize(asset.id, width, height);
  }, [asset.id, onResize]);

  const handleResizeUp = useCallback((e) => {
    if (!resizeState.current) return;
    e.preventDefault();
    e.stopPropagation();
    resizeState.current = null;
  }, []);

  return (
    <div
      ref={wrapRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerUp}
      style={{
        // Geometry comes from the shared util so the export renders identically.
        ...getSfxAssetFrameStyle(asset),
        // ── Editor-only chrome below (never present in the export) ──
        cursor:        'grab',
        pointerEvents: 'auto',
        touchAction:   'none',
        // Subtle selection ring so the asset is visible without obscuring the art.
        // outline (not border) is used deliberately: it is drawn outside the box
        // and so cannot shift the artwork relative to the exported frame.
        outline:       '1.5px dashed rgba(255,107,43,0.55)',
        outlineOffset: '2px',
        borderRadius:  '2px',
      }}
      title="Drag to reposition SFX asset"
    >
      {/* Transparent PNG artwork */}
      <img
        src={asset.png}
        alt={`SFX ${asset.id}`}
        draggable={false}
        style={getSfxAssetImageStyle()}
      />

      {/* Remove button — top-right corner */}
      <button
        onPointerDown={e => e.stopPropagation()}
        onClick={(e) => { e.stopPropagation(); onRemove(asset.id); }}
        title="Remove this SFX asset"
        style={{
          position:         'absolute',
          top:              '-10px',
          right:            '-10px',
          width:            '20px',
          height:           '20px',
          borderRadius:     '50%',
          background:       'rgba(30,30,30,0.92)',
          border:           '1.5px solid rgba(255,107,43,0.7)',
          color:            '#ff6b2b',
          fontSize:         '11px',
          fontWeight:       'bold',
          lineHeight:       '1',
          cursor:           'pointer',
          display:          'flex',
          alignItems:       'center',
          justifyContent:   'center',
          pointerEvents:    'auto',
          zIndex:           1,
          backdropFilter:   'blur(4px)',
          transition:       'background 0.15s ease, transform 0.1s ease',
        }}
        onMouseEnter={e => { e.currentTarget.style.background = 'rgba(255,107,43,0.85)'; e.currentTarget.style.color = '#fff'; }}
        onMouseLeave={e => { e.currentTarget.style.background = 'rgba(30,30,30,0.92)';  e.currentTarget.style.color = '#ff6b2b'; }}
      >
        ✕
      </button>

      {/* Layer order — top-left, stacked above the artwork */}
      <div
        style={{
          position:      'absolute',
          top:           '-10px',
          left:          '-10px',
          display:       'flex',
          gap:           '2px',
          pointerEvents: 'auto',
          zIndex:        1,
        }}
      >
        <LayerButton
          label="▲"
          title="Bring forward"
          onClick={() => onReorder(asset.id, 'forward')}
        />
        <LayerButton
          label="▼"
          title="Send backward"
          onClick={() => onReorder(asset.id, 'backward')}
        />
      </div>

      {/* Resize grip — bottom-right corner */}
      <div
        onPointerDown={handleResizeDown}
        onPointerMove={handleResizeMove}
        onPointerUp={handleResizeUp}
        onPointerLeave={handleResizeUp}
        title="Drag to resize (hold Shift to keep proportions)"
        style={{
          position:      'absolute',
          right:         '-7px',
          bottom:        '-7px',
          width:         '14px',
          height:        '14px',
          borderRadius:  '3px',
          background:    'rgba(30,30,30,0.92)',
          border:        '1.5px solid rgba(255,107,43,0.7)',
          cursor:        'nwse-resize',
          pointerEvents: 'auto',
          touchAction:   'none',
          zIndex:        1,
        }}
      />

      {/* Drag handle indicator — bottom-left */}
      <div
        style={{
          position:      'absolute',
          bottom:        '3px',
          left:          '4px',
          fontSize:      '9px',
          color:         'rgba(255,107,43,0.7)',
          pointerEvents: 'none',
          lineHeight:    '1',
          fontFamily:    'monospace',
          textShadow:    '0 0 3px rgba(0,0,0,0.8)',
        }}
      >
        ⠿
      </div>
    </div>
  );
}

// ─── Layer-order button ────────────────────────────────────────────────────────

function LayerButton({ label, title, onClick }) {
  return (
    <button
      onPointerDown={e => e.stopPropagation()}
      onClick={(e) => { e.stopPropagation(); onClick(); }}
      title={title}
      style={{
        width:          '18px',
        height:         '18px',
        borderRadius:   '4px',
        background:     'rgba(30,30,30,0.92)',
        border:         '1.5px solid rgba(255,107,43,0.7)',
        color:          '#ff6b2b',
        fontSize:       '9px',
        lineHeight:     '1',
        cursor:         'pointer',
        display:        'flex',
        alignItems:     'center',
        justifyContent: 'center',
        padding:        0,
        backdropFilter: 'blur(4px)',
        transition:     'background 0.15s ease',
      }}
      onMouseEnter={e => { e.currentTarget.style.background = 'rgba(255,107,43,0.85)'; e.currentTarget.style.color = '#fff'; }}
      onMouseLeave={e => { e.currentTarget.style.background = 'rgba(30,30,30,0.92)';  e.currentTarget.style.color = '#ff6b2b'; }}
    >
      {label}
    </button>
  );
}
