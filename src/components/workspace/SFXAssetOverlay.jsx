import React, { useRef, useCallback } from 'react';
import useStore from '../../store.js';
import { getSfxAssetFrameStyle, getSfxAssetImageStyle } from '../../utils/sfxAssetStyleUtils.js';

/**
 * SFXAssetOverlay
 *
 * Renders placed translated SFX assets as draggable transparent PNG layers
 * on top of the page image. Each asset can be:
 *   - Dragged to reposition
 *   - Removed via the × button
 *
 * Coordinates are in natural image pixels (same space as bubble bboxes).
 * The overlay fills the parent container (the page image wrapper).
 *
 * @prop {string} pageId - which page to show assets for
 */
export default function SFXAssetOverlay({ pageId }) {
  const sfxAssets    = useStore(s => s.sfxAssets);
  const moveSfxAsset = useStore(s => s.moveSfxAsset);
  const removeSfxAsset = useStore(s => s.removeSfxAsset);

  // Only show assets belonging to this page
  const pageAssets = sfxAssets.filter(a => !a.pageId || a.pageId === pageId);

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
          onRemove={removeSfxAsset}
        />
      ))}
    </div>
  );
}

// ─── Draggable single asset ────────────────────────────────────────────────────

function DraggableAsset({ asset, onMove, onRemove }) {
  const dragState = useRef(null); // { startClientX, startClientY, startX, startY }
  const wrapRef   = useRef(null);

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
