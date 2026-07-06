import { useEffect } from 'react';
import useStore from '../../store.js';

export function useBubbleNavigation(transformMethods, containerRef, imageRef) {
  const { bubbles, selectedBubbleId, setSelectedBubbleId, moveModeBubbleId, setMoveModeBubbleId, setPlacementModeBubbleId, removeBubble, updateBubble } = useStore();

  useEffect(() => {
    if (moveModeBubbleId && selectedBubbleId !== moveModeBubbleId) {
      setMoveModeBubbleId(null);
    }
  }, [selectedBubbleId, moveModeBubbleId, setMoveModeBubbleId]);

  useEffect(() => {
    const handleKeyDown = (e) => {
      // Don't intercept if user is typing in an input/textarea
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') {
        if (e.key === 'Enter' && !e.shiftKey) {
          // Enter: Save current edit (blur the input)
          e.preventDefault();
          e.target.blur();
        }
        return;
      }

      if (!bubbles.length) return;

      const currentIndex = bubbles.findIndex(b => b.id === selectedBubbleId);

      const activeBubble = bubbles.find(b => b.id === selectedBubbleId);

      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedBubbleId) {
          e.preventDefault();
          removeBubble(selectedBubbleId);
          setMoveModeBubbleId(null);
        }
      }
      else if (e.key === 'ArrowLeft') {
        if (selectedBubbleId && activeBubble) {
          e.preventDefault();
          if (moveModeBubbleId || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey || !activeBubble) {
            const amount = e.shiftKey ? 10 : 1;
            updateBubble(selectedBubbleId, {
              bbox: { ...activeBubble.bbox, x0: activeBubble.bbox.x0 - amount, x1: activeBubble.bbox.x1 - amount }
            });
          } else {
            const prevIndex = currentIndex > 0 ? currentIndex - 1 : bubbles.length - 1;
            const prevBubble = bubbles[prevIndex];
            setSelectedBubbleId(prevBubble.id);
            centerOnBubble(prevBubble);
          }
        }
      } 
      else if (e.key === 'ArrowRight') {
        if (selectedBubbleId && activeBubble) {
          e.preventDefault();
          if (moveModeBubbleId || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey || !activeBubble) {
            const amount = e.shiftKey ? 10 : 1;
            updateBubble(selectedBubbleId, {
              bbox: { ...activeBubble.bbox, x0: activeBubble.bbox.x0 + amount, x1: activeBubble.bbox.x1 + amount }
            });
          } else {
            const nextIndex = currentIndex >= 0 && currentIndex < bubbles.length - 1 ? currentIndex + 1 : 0;
            const nextBubble = bubbles[nextIndex];
            setSelectedBubbleId(nextBubble.id);
            centerOnBubble(nextBubble);
          }
        }
      }
      else if (e.key === 'ArrowUp') {
        if (selectedBubbleId && activeBubble) {
          e.preventDefault();
          const amount = e.shiftKey ? 10 : 1;
          updateBubble(selectedBubbleId, {
            bbox: { ...activeBubble.bbox, y0: activeBubble.bbox.y0 - amount, y1: activeBubble.bbox.y1 - amount }
          });
        }
      }
      else if (e.key === 'ArrowDown') {
        if (selectedBubbleId && activeBubble) {
          e.preventDefault();
          const amount = e.shiftKey ? 10 : 1;
          updateBubble(selectedBubbleId, {
            bbox: { ...activeBubble.bbox, y0: activeBubble.bbox.y0 + amount, y1: activeBubble.bbox.y1 + amount }
          });
        }
      }
      else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        fitWidth();
      }
      else if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        transformMethods.resetTransform();
      }
      else if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        if (selectedBubbleId && activeBubble) {
          if (activeBubble.locked) return; // Prevent move mode if locked
          setMoveModeBubbleId(moveModeBubbleId === selectedBubbleId ? null : selectedBubbleId);
        }
      }
      else if (e.key === 'Escape') {
        setMoveModeBubbleId(null);
        setPlacementModeBubbleId(null);
      }
      else if (e.key === ' ') {
        e.preventDefault();
        const activeBubble = bubbles.find(b => b.id === selectedBubbleId);
        if (activeBubble) centerOnBubble(activeBubble);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [bubbles, selectedBubbleId, transformMethods]);

  const centerOnBubble = (bubble) => {
    if (!bubble || !transformMethods.setTransform) return;
    
    // Using zoomToElement to jump safely
    const el = document.getElementById(`bubble-${bubble.id}`);
    if (el) {
      transformMethods.zoomToElement(el, 1.5, 200, "easeOut");
    }
    
    // Also scroll the review list to the row. The row will be id="review-row-{id}"
    const rowEl = document.getElementById(`review-row-${bubble.id}`);
    if (rowEl) {
      rowEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  const fitWidth = () => {
    if (!containerRef.current || !imageRef.current) return;
    const containerWidth = containerRef.current.clientWidth;
    const imgWidth = imageRef.current.naturalWidth;
    if (imgWidth && containerWidth) {
      // scale to fit width exactly, reset translation to top
      const scale = containerWidth / imgWidth;
      transformMethods.setTransform(0, 0, scale, 200, "easeOut");
    }
  };

  return { centerOnBubble, fitWidth };
}
