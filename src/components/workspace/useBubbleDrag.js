import { useState, useCallback, useEffect } from 'react';
import useStore from '../../store.js';

export function useBubbleDrag() {
  const { updateBubble } = useStore();
  const [dragState, setDragState] = useState(null);
  
  // dragState shape: { id: string, startX: number, startY: number, startBbox: {x0, y0, x1, y1}, isResizing: boolean }

  const handlePointerDown = useCallback((e, bubble, isResizing = false) => {
    e.stopPropagation();
    
    if (bubble.locked) return;
    
    setDragState({
      id: bubble.id,
      startX: e.clientX,
      startY: e.clientY,
      startBbox: { ...bubble.bbox },
      startXPos: bubble.x !== undefined ? bubble.x : bubble.bbox.x0,
      startYPos: bubble.y !== undefined ? bubble.y : bubble.bbox.y0,
      isResizing
    });
  }, []);

  const handlePointerMove = useCallback((e) => {
    if (!dragState) return;

    const zoomLevel = window.zoomLevel || 1;
    const dx = (e.clientX - dragState.startX) / zoomLevel;
    const dy = (e.clientY - dragState.startY) / zoomLevel;

    if (dragState.isResizing) {
      const newBbox = { ...dragState.startBbox };
      newBbox.x1 += dx;
      newBbox.y1 += dy;
      if (newBbox.x1 - newBbox.x0 < 20) newBbox.x1 = newBbox.x0 + 20;
      if (newBbox.y1 - newBbox.y0 < 20) newBbox.y1 = newBbox.y0 + 20;
      updateBubble(dragState.id, { bbox: newBbox });
      // Move logic removed in favor of click-to-move feature
    }
  }, [dragState, updateBubble]);

  const handlePointerUp = useCallback(() => {
    if (dragState) {
      // In a real app, we might also snap to grid or re-run Torii inpainting
      setDragState(null);
    }
  }, [dragState]);

  useEffect(() => {
    if (dragState) {
      window.addEventListener('pointermove', handlePointerMove);
      window.addEventListener('pointerup', handlePointerUp);
      return () => {
        window.removeEventListener('pointermove', handlePointerMove);
        window.removeEventListener('pointerup', handlePointerUp);
      };
    }
  }, [dragState, handlePointerMove, handlePointerUp]);

  return { handlePointerDown };
}
