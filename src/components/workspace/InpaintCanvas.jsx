import React, { useRef, useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import useStore from '../../store.js';
import { authFetch } from '../../auth/authApi.js';

/**
 * InpaintCanvas — A brush overlay for painting inpaint masks.
 * 
 * Renders a transparent canvas on top of the page image.
 * User paints red strokes to mark areas for inpainting.
 * On "Apply", sends image + mask to the backend IOPaint proxy.
 */
export default function InpaintCanvas({ pageId }) {
  const canvasRef = useRef(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [hasStrokes, setHasStrokes] = useState(false);
  const [isApplying, setIsApplying] = useState(false);
  const [cursorPos, setCursorPos] = useState(null);

  const brushSize = useStore(state => state.brushSize);
  const setBrushSize = useStore(state => state.setBrushSize);
  const setBrushMode = useStore(state => state.setBrushMode);
  const setCurrentFile = useStore(state => state.setCurrentFile);

  // Initialize canvas to match parent size
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const parent = canvas.parentElement;
    if (!parent) return;

    // Match canvas pixel dimensions to the displayed image
    const img = parent.querySelector('img');
    if (img) {
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
    } else {
      canvas.width = parent.offsetWidth;
      canvas.height = parent.offsetHeight;
    }

    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }, [pageId]);

  // Escape key exits brush mode
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setBrushMode(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [setBrushMode]);

  // Scroll wheel adjusts brush size
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const handleWheel = (e) => {
      e.preventDefault();
      const delta = e.deltaY > 0 ? -3 : 3;
      setBrushSize(brushSize + delta);
    };

    canvas.addEventListener('wheel', handleWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', handleWheel);
  }, [brushSize, setBrushSize]);

  const getCanvasCoords = useCallback((e) => {
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const zoomLevel = window.zoomLevel || 1;
    // Map from screen coordinates to canvas pixel coordinates
    const scaleX = canvas.width / (rect.width);
    const scaleY = canvas.height / (rect.height);
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY
    };
  }, []);

  const drawDot = useCallback((ctx, x, y) => {
    ctx.beginPath();
    ctx.arc(x, y, brushSize, 0, Math.PI * 2);
    ctx.fill();
  }, [brushSize]);

  const handlePointerDown = useCallback((e) => {
    e.stopPropagation();
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    const { x, y } = getCanvasCoords(e);

    ctx.fillStyle = 'rgba(255, 60, 60, 0.5)';
    ctx.strokeStyle = 'rgba(255, 60, 60, 0.5)';
    ctx.lineWidth = brushSize * 2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.beginPath();
    ctx.moveTo(x, y);
    drawDot(ctx, x, y);

    setIsDrawing(true);
    setHasStrokes(true);
    canvas.setPointerCapture(e.pointerId);
  }, [brushSize, getCanvasCoords, drawDot]);

  const handlePointerMove = useCallback((e) => {
    const { x, y } = getCanvasCoords(e);
    setCursorPos({ x: e.clientX, y: e.clientY });

    if (!isDrawing) return;
    e.stopPropagation();

    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    ctx.lineTo(x, y);
    ctx.stroke();
    drawDot(ctx, x, y);
  }, [isDrawing, getCanvasCoords, drawDot]);

  const handlePointerUp = useCallback((e) => {
    e.stopPropagation();
    setIsDrawing(false);
  }, []);

  const handleClear = () => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasStrokes(false);
  };

  const handleCancel = () => {
    setBrushMode(false);
  };

  const [statusMsg, setStatusMsg] = useState('');

  const handleApply = async () => {
    const canvas = canvasRef.current;
    if (!canvas || !hasStrokes) return;

    setIsApplying(true);
    setStatusMsg('Preparing image...');

    try {
      // 1. Get the current page image as JPEG base64 (MUCH smaller than PNG for photos)

      const state = useStore.getState();
      const imgEl = canvas.parentElement?.querySelector('img');
      if (!imgEl || !imgEl.complete || imgEl.naturalWidth === 0) {
        throw new Error('Could not extract page image.');
      }
      const width = imgEl.naturalWidth;
      const height = imgEl.naturalHeight;

      setStatusMsg('Analyzing painted regions...');

      // 2. Find bounding boxes of brush strokes
      const maskCtx = canvas.getContext('2d');
      const imgData = maskCtx.getImageData(0, 0, width, height).data;
      
      const BLOCK_SIZE = 64;
      const cols = Math.ceil(width / BLOCK_SIZE);
      const rows = Math.ceil(height / BLOCK_SIZE);
      const grid = new Uint8Array(cols * rows);

      for (let y = 0; y < height; y += 4) {
        for (let x = 0; x < width; x += 4) {
          const alpha = imgData[(y * width + x) * 4 + 3];
          if (alpha > 0) {
            grid[Math.floor(y / BLOCK_SIZE) * cols + Math.floor(x / BLOCK_SIZE)] = 1;
          }
        }
      }

      const visited = new Uint8Array(cols * rows);
      const clusters = [];
      for (let i = 0; i < cols * rows; i++) {
        if (grid[i] === 1 && visited[i] === 0) {
          const q = [i];
          visited[i] = 1;
          let minX = (i % cols), maxX = minX;
          let minY = Math.floor(i / cols), maxY = minY;
          
          let head = 0;
          while (head < q.length) {
            const curr = q[head++];
            const cx = curr % cols;
            const cy = Math.floor(curr / cols);
            minX = Math.min(minX, cx);
            maxX = Math.max(maxX, cx);
            minY = Math.min(minY, cy);
            maxY = Math.max(maxY, cy);
            
            for (let dy = -1; dy <= 1; dy++) {
              for (let dx = -1; dx <= 1; dx++) {
                const nx = cx + dx;
                const ny = cy + dy;
                if (nx >= 0 && nx < cols && ny >= 0 && ny < rows) {
                  const ni = ny * cols + nx;
                  if (grid[ni] === 1 && visited[ni] === 0) {
                    visited[ni] = 1;
                    q.push(ni);
                  }
                }
              }
            }
          }
          clusters.push({
            x: minX * BLOCK_SIZE,
            y: minY * BLOCK_SIZE,
            width: (maxX - minX + 1) * BLOCK_SIZE,
            height: (maxY - minY + 1) * BLOCK_SIZE
          });
        }
      }

      if (clusters.length === 0) {
        throw new Error('No painted regions found.');
      }

      // 3. Add dynamic padding and merge overlapping boxes
      const boxes = clusters.map(c => {
        let pad = Math.max(40, Math.min(c.width, c.height) * 0.5);
        pad = Math.min(pad, 256);
        
        let x1 = Math.max(0, c.x - pad);
        let y1 = Math.max(0, c.y - pad);
        let x2 = Math.min(width, c.x + c.width + pad);
        let y2 = Math.min(height, c.y + c.height + pad);
        
        const cx = (x1 + x2) / 2;
        const cy = (y1 + y2) / 2;
        if (x2 - x1 < 128) {
          x1 = Math.max(0, cx - 64);
          x2 = Math.min(width, cx + 64);
        }
        if (y2 - y1 < 128) {
          y1 = Math.max(0, cy - 64);
          y2 = Math.min(height, cy + 64);
        }
        return { x1: Math.floor(x1), y1: Math.floor(y1), x2: Math.floor(x2), y2: Math.floor(y2) };
      });

      let merged = true;
      while (merged) {
        merged = false;
        for (let i = 0; i < boxes.length; i++) {
          for (let j = i + 1; j < boxes.length; j++) {
            const a = boxes[i], b = boxes[j];
            if (a.x1 <= b.x2 && a.x2 >= b.x1 && a.y1 <= b.y2 && a.y2 >= b.y1) {
              boxes[i] = {
                x1: Math.min(a.x1, b.x1),
                y1: Math.min(a.y1, b.y1),
                x2: Math.max(a.x2, b.x2),
                y2: Math.max(a.y2, b.y2),
              };
              boxes.splice(j, 1);
              merged = true;
              break;
            }
          }
          if (merged) break;
        }
      }

      // 4. Create Master Canvas
      const masterCanvas = document.createElement('canvas');
      masterCanvas.width = width;
      masterCanvas.height = height;
      const masterCtx = masterCanvas.getContext('2d');
      masterCtx.drawImage(imgEl, 0, 0);

      // 5. Process each cropped region
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 180000); // 180s total timeout

      for (let i = 0; i < boxes.length; i++) {
        const box = boxes[i];
        const cropX = box.x1;
        const cropY = box.y1;
        const cropW = box.x2 - box.x1;
        const cropH = box.y2 - box.y1;

        setStatusMsg(`Processing region ${i + 1}/${boxes.length}...`);

        const tCanvas = document.createElement('canvas');
        tCanvas.width = cropW;
        tCanvas.height = cropH;
        const tCtx = tCanvas.getContext('2d');
        if (!tCtx) throw new Error('Could not get 2D context.');
        
        // Extract Image Crop
        tCtx.drawImage(imgEl, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);
        const imageBase64 = tCanvas.toDataURL('image/jpeg', 0.85);

        // Extract Mask Crop
        tCtx.clearRect(0, 0, cropW, cropH);
        tCtx.globalCompositeOperation = 'source-over';
        
        // 1. Draw strokes (transparent background)
        tCtx.drawImage(canvas, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);
        
        // 2. Change all drawn pixels to white
        tCtx.globalCompositeOperation = 'source-in';
        tCtx.fillStyle = '#ffffff';
        tCtx.fillRect(0, 0, cropW, cropH);
        
        // 3. Put black background behind the white strokes
        tCtx.globalCompositeOperation = 'destination-over';
        tCtx.fillStyle = '#000000';
        tCtx.fillRect(0, 0, cropW, cropH);
        
        // Reset composite operation to default
        tCtx.globalCompositeOperation = 'source-over';

        const maskBase64 = tCanvas.toDataURL('image/png');

        const payloadMB = ((imageBase64.length + maskBase64.length) / 1024 / 1024).toFixed(2);
        console.log(`[InpaintCanvas] Sending crop ${i+1} (${cropW}x${cropH}, ${payloadMB} MB)...`);

        const response = await authFetch('/api/inpaint/apply', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ image: imageBase64, mask: maskBase64 }),
          signal: controller.signal
        });

        if (!response.ok) {
          clearTimeout(timeout);
          let errMessage = `Inpaint failed on region ${i+1} (HTTP ${response.status})`;
          try {
            const err = await response.json();
            errMessage = err.error || errMessage;
          } catch (e) { /* ignore */ }
          throw new Error(errMessage);
        }

        const data = await response.json();
        if (!data.result) throw new Error(`No result for region ${i+1}.`);

        // Draw returned result onto master canvas
        const resImg = new Image();
        resImg.src = data.result;
        await new Promise((resolve, reject) => {
          resImg.onload = resolve;
          resImg.onerror = reject;
        });
        masterCtx.globalCompositeOperation = 'source-over';
        masterCtx.drawImage(resImg, cropX, cropY, cropW, cropH);
      }
      
      clearTimeout(timeout);
      setStatusMsg('Finalizing image...');

      // 6. Convert master canvas to File
      const blob = await new Promise(resolve => masterCanvas.toBlob(resolve, 'image/png'));
      const file = new File([blob], 'inpainted.png', { type: 'image/png' });
      setCurrentFile(file);

      // 5. Save to backend (same flow as "Replace Cleaned Image")
      // Target THIS canvas's page, not state.currentPageId. In webtoon mode the
      // user brushes whichever page is on screen while currentPageId can point
      // at a different one — the cleaned image then overwrote the wrong page and
      // the brushed page silently kept its original artwork.
      const targetPageId = pageId || state.currentPageId;

      if (state.currentProjectId && targetPageId) {
        setStatusMsg('Saving...');
        const formData = new FormData();
        formData.append('type', 'cleaned');
        formData.append('file', file);

        const uploadRes = await authFetch(`/api/projects/${state.currentProjectId}/pages/${targetPageId}/upload`, {
          method: 'POST',
          body: formData
        });

        if (!uploadRes.ok) {
          throw new Error(`Failed to save cleaned image (HTTP ${uploadRes.status}).`);
        }

        // The backend renames the upload (e.g. "cleaned.png"), so trust its
        // filename rather than the local File's name.
        const { filename: savedName } = await uploadRes.json().catch(() => ({}));

        useStore.setState((draft) => {
          if (draft.pagesCache[targetPageId]) {
            const newCache = { ...draft.pagesCache };
            newCache[targetPageId] = {
              ...newCache[targetPageId],
              state: {
                ...newCache[targetPageId].state,
                currentFile: file,
                // Keep the cached page in sync with what the backend just stored
                // so a later save/reload does not resurrect the original image.
                cleanImage: savedName || newCache[targetPageId].state.cleanImage
              }
            };
            return { pagesCache: newCache };
          }
          return draft;
        });
      }

      // 6. Exit brush mode on success
      handleClear();
      setBrushMode(false);

    } catch (err) {
      console.error('[InpaintCanvas] Apply failed:', err);
      alert('Inpaint failed: ' + err.message);
    } finally {
      setIsApplying(false);
      setStatusMsg('');
    }
  };

  return (
    <>
      {/* Drawing Canvas */}
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          width: '100%',
          height: '100%',
          cursor: 'none',
          touchAction: 'none',
          zIndex: 25,
          pointerEvents: 'auto'
        }}
      />

      {/* Custom Brush Cursor — portaled to body to escape TransformWrapper */}
      {createPortal(
        <>
          {cursorPos && (
            <div
              style={{
                position: 'fixed',
                left: cursorPos.x,
                top: cursorPos.y,
                width: brushSize * 2,
                height: brushSize * 2,
                borderRadius: '50%',
                border: '2px solid rgba(255, 60, 60, 0.8)',
                background: 'rgba(255, 60, 60, 0.15)',
                transform: 'translate(-50%, -50%)',
                pointerEvents: 'none',
                zIndex: 10000
              }}
            />
          )}

          {/* Toolbar */}
          <div style={{
            position: 'fixed',
            bottom: '80px',
            left: '50%',
            transform: 'translateX(-50%)',
            display: 'flex',
            gap: '8px',
            alignItems: 'center',
            background: 'rgba(20, 20, 25, 0.95)',
            border: '1px solid #555',
            padding: '8px 16px',
            borderRadius: '10px',
            boxShadow: '0 4px 20px rgba(0,0,0,0.6)',
            zIndex: 10001
          }}>
            {/* Brush Size */}
            <label style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#aaa', fontSize: '12px' }}>
              🖌 Size
              <input
                type="range"
                min="3"
                max="100"
                value={brushSize}
                onChange={(e) => setBrushSize(Number(e.target.value))}
                style={{ width: '80px', accentColor: '#ff3c3c' }}
              />
              <span style={{ color: '#fff', fontWeight: 'bold', minWidth: '24px' }}>{brushSize}</span>
            </label>

            <div style={{ width: '1px', height: '24px', background: '#444' }} />

            {/* Actions */}
            <button
              onClick={handleClear}
              disabled={!hasStrokes || isApplying}
              className="btn-ghost"
              style={{ padding: '6px 12px', fontSize: '13px' }}
            >
              🗑 Clear
            </button>

            <button
              onClick={handleApply}
              disabled={!hasStrokes || isApplying}
              className="btn-ghost"
              style={{
                padding: '6px 16px',
                fontSize: '13px',
                fontWeight: 'bold',
                color: '#00d4aa',
                border: '1px solid #00d4aa'
              }}
            >
              {isApplying ? `⏳ ${statusMsg || 'Inpainting...'}` : '✓ Apply'}
            </button>

            <button
              onClick={handleCancel}
              disabled={isApplying}
              className="btn-ghost"
              style={{ padding: '6px 12px', fontSize: '13px', color: '#888' }}
            >
              ✕ Cancel
            </button>

            <span style={{ color: '#666', fontSize: '11px', marginLeft: '8px' }}>
              Scroll = brush size · Esc = cancel
            </span>
          </div>
        </>,
        document.body
      )}
    </>
  );
}
