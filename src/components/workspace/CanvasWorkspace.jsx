import React, { useState, useRef } from 'react';
import useStore from '../../store.js';
import BubbleOverlay from './BubbleOverlay.jsx';

export default function CanvasWorkspace({ pageId }) {
  const bubbles = useStore(state => {
    if (pageId && state.pagesCache[pageId]) {
      return state.pagesCache[pageId].state.bubbles || [];
    }
    return state.bubbles || [];
  });
  const { addBubble, selectedBubbleId, placementModeBubbleId, setPlacementModeBubbleId, moveModeBubbleId, setMoveModeBubbleId, updateBubble } = useStore();
  const [drawingState, setDrawingState] = useState(null);
  const containerRef = useRef(null);
  const ghostRef = useRef(null);
  // Drawing state shape: { startX, startY, currentX, currentY }

  const handlePointerDown = (e) => {
    


    const rect = containerRef.current.getBoundingClientRect();
    const zoomLevel = window.zoomLevel || 1;
    const x = (e.clientX - rect.left) / zoomLevel;
    const y = (e.clientY - rect.top) / zoomLevel;

    if (placementModeBubbleId) {
      updateBubble(placementModeBubbleId, { x, y, locked: true });
      setPlacementModeBubbleId(null);
      return;
    }

    if (moveModeBubbleId) {
      const bubbleToMove = bubbles.find(b => b.id === moveModeBubbleId);
      if (bubbleToMove && bubbleToMove.bbox) {
        const width = bubbleToMove.bbox.x1 - bubbleToMove.bbox.x0;
        const height = bubbleToMove.bbox.y1 - bubbleToMove.bbox.y0;
        const newX0 = x - width / 2;
        const newY0 = y - height / 2;
        updateBubble(moveModeBubbleId, { 
          bbox: { x0: newX0, y0: newY0, x1: newX0 + width, y1: newY0 + height },
          x: undefined, 
          y: undefined 
        });
      }
      // Move mode remains active until user manually cancels
      return;
    }

    // Safeguard: Only start drawing a new region if we clicked directly on the empty workspace
    if (e.target !== containerRef.current) return;

    setDrawingState({
      startX: x,
      startY: y,
      currentX: x,
      currentY: y
    });
  };

  const handlePointerMove = (e) => {
    const rect = containerRef.current.getBoundingClientRect();
    const zoomLevel = window.zoomLevel || 1;
    const x = Math.max(0, Math.min((e.clientX - rect.left) / zoomLevel, rect.width / zoomLevel));
    const y = Math.max(0, Math.min((e.clientY - rect.top) / zoomLevel, rect.height / zoomLevel));
    
    if (moveModeBubbleId && ghostRef.current) {
      const width = ghostRef.current.offsetWidth;
      const height = ghostRef.current.offsetHeight;
      ghostRef.current.style.left = `${x - width / 2}px`;
      ghostRef.current.style.top = `${y - height / 2}px`;
    }

    if (!drawingState) return;
    
    setDrawingState(prev => ({
      ...prev,
      currentX: x,
      currentY: y
    }));
  };

  const handlePointerUp = () => {
    if (!drawingState) return;
    
    const { startX, startY, currentX, currentY } = drawingState;
    setDrawingState(null);

    const x0 = Math.min(startX, currentX);
    const x1 = Math.max(startX, currentX);
    const y0 = Math.min(startY, currentY);
    const y1 = Math.max(startY, currentY);

    // Ignore tiny accidental clicks
    if (x1 - x0 < 10 || y1 - y0 < 10) return;

    const newBubble = {
      id: 'manual_' + Date.now(),
      bbox: { x0, y0, x1, y1 },
      originalText: '',
      translatedText: '',
      sourceType: 'manual_ocr',
      ocrStatus: 'needsReview',
      reviewed: false,
      ocrIssues: [],
      translationCandidates: { ollama: { status: 'idle', text: '' }, gemini: { status: 'idle', text: '' }, polish: { status: 'idle', text: '' }, manual: { status: 'idle', text: '' } }
    };

    addBubble(newBubble);
    
    // Optionally: trigger legacy runManualRegionOCR?
    // The Review Panel has a "Run OCR" button for this!
  };

  return (
    <div 
      ref={containerRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerUp}
      onContextMenu={(e) => {
        if (moveModeBubbleId) {
          e.preventDefault();
          setMoveModeBubbleId(null);
        }
      }}
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        width: '100%',
        height: '100%',
        cursor: (placementModeBubbleId || moveModeBubbleId) ? 'crosshair' : (drawingState ? 'crosshair' : 'default'),
        touchAction: 'none',
        pointerEvents: 'auto',
        zIndex: 20
      }}
    >
      {/* Existing Bubbles */}
      {bubbles.map((bubble, index) => (
        <BubbleOverlay key={bubble.id} id={bubble.id} index={index + 1} pageId={pageId} />
      ))}

      {/* Drawing Preview Rectangle */}
      {drawingState && (
        <div
          style={{
            position: 'absolute',
            left: `${Math.min(drawingState.startX, drawingState.currentX)}px`,
            top: `${Math.min(drawingState.startY, drawingState.currentY)}px`,
            width: `${Math.abs(drawingState.currentX - drawingState.startX)}px`,
            height: `${Math.abs(drawingState.currentY - drawingState.startY)}px`,
            border: '2px dashed #00d4aa',
            backgroundColor: 'rgba(0, 212, 170, 0.1)',
            pointerEvents: 'none'
          }}
        />
      )}

      {/* Move Mode Ghost Preview */}
      {moveModeBubbleId && bubbles.find(b => b.id === moveModeBubbleId)?.bbox && (
        <div
          ref={ghostRef}
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            width: `${bubbles.find(b => b.id === moveModeBubbleId).bbox.x1 - bubbles.find(b => b.id === moveModeBubbleId).bbox.x0}px`,
            height: `${bubbles.find(b => b.id === moveModeBubbleId).bbox.y1 - bubbles.find(b => b.id === moveModeBubbleId).bbox.y0}px`,
            border: '2px dashed rgba(255, 68, 68, 0.8)',
            backgroundColor: 'rgba(255, 68, 68, 0.2)',
            pointerEvents: 'none',
            zIndex: 30
          }}
        >
          <div style={{ position: 'absolute', top: '-40px', left: 0, background: 'rgba(0,0,0,0.8)', color: 'white', padding: '4px 8px', borderRadius: '6px', fontSize: '12px', whiteSpace: 'nowrap', lineHeight: '1.4', boxShadow: '0 2px 8px rgba(0,0,0,0.5)' }}>
            <strong>Move Mode</strong><br/>
            Click to place<br/>
            <span style={{ color: '#aaa' }}>Esc = Cancel</span>
          </div>
        </div>
      )}
    </div>
  );
}
