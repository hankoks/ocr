import React, { useRef, useEffect, useState, useCallback } from 'react';
import useStore from '../../store.js';
import CanvasWorkspace from './CanvasWorkspace.jsx';
import InpaintCanvas from './InpaintCanvas.jsx';
import SFXSelectionOverlay from './SFXSelectionOverlay.jsx';
import SFXAssetOverlay from './SFXAssetOverlay.jsx';
import { useCollaboration } from '../../hooks/useCollaboration.js';

export default function WebtoonPageContainer({ pageId, projectId }) {
  const containerRef = useRef(null);
  const [isVisible, setIsVisible] = useState(false);
  const pageData       = useStore(state => state.pagesCache[pageId]);
  const brushMode      = useStore(state => state.brushMode);
  const sfxSelectMode  = useStore(state => state.sfxSelectMode);
  
  useEffect(() => {
    console.log(`[WebtoonPageContainer] Mounted for page: ${pageId}`);
  }, [pageId]);
  const [imageSrc, setImageSrc] = useState(null);
  const [naturalDims, setNaturalDims] = useState(null);

  // Set up intersection observer for virtualization
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        console.log(`[WebtoonPageContainer] Intersected for page: ${pageId}`);
        setIsVisible(true);
      } else {
        // We keep it visible once loaded for now, or we could unmount CanvasWorkspace to save memory
        // setIsVisible(false);
      }
    }, { rootMargin: '1000px 0px' });

    if (containerRef.current) {
      observer.observe(containerRef.current);
    }
    return () => observer.disconnect();
  }, []);

  // Load the page from the backend when it comes into view
  useEffect(() => {
    if (isVisible && !pageData) {
      useStore.getState().loadPage(pageId);
    }
  }, [isVisible, pageData, pageId]);

  // ObjectURL management
  useEffect(() => {
    if (pageData?.state?.currentFile) {
      const url = URL.createObjectURL(pageData.state.currentFile);
      setImageSrc(url);
      return () => URL.revokeObjectURL(url);
    }
  }, [pageData?.state?.currentFile]);

  const handleImageLoad = useCallback((e) => {
    const img = e.target;
    setNaturalDims({ w: img.naturalWidth, h: img.naturalHeight });
  }, []);

  // Real-time collaboration hook localized to this specific page
  useCollaboration(projectId, pageId, isVisible || !!pageData);

  return (
    <div 
      ref={containerRef} 
      style={{ 
        position: 'relative', 
        // Use max-content so the container perfectly shrink-wraps the image's intrinsic size
        // regardless of React race conditions or browser image caching
        width: imageSrc ? 'max-content' : '800px',
        minHeight: imageSrc ? 'auto' : '1000px',
        marginBottom: '40px',
        background: '#000',
        boxShadow: '0 4px 12px rgba(0,0,0,0.5)'
      }}
      className="webtoon-page-container"
      onMouseEnter={() => {
        useStore.setState({ activeHoverPageId: pageId });
      }}
    >
      {imageSrc ? (
        <>
          <img 
            src={imageSrc} 
            alt={`Page ${pageId}`} 
            style={{ 
              display: 'block', 
              // Render at intrinsic size, bypassing any global CSS max-width rules
              width: 'auto',
              height: 'auto',
              maxWidth: 'none',
            }}
            onLoad={handleImageLoad}
          />
          {/* CanvasWorkspace sits directly on top of the image at natural size.
              Bubble bbox coordinates (in natural image pixels) align perfectly.
              Disable interactions and hide bubbles in brush mode so the user can see the original image underneath clearly. */}
          {/* CanvasWorkspace: hidden and non-interactive in brush mode or SFX mode */}
          <div style={{ 
            pointerEvents: (brushMode || sfxSelectMode) ? 'none' : 'auto', 
            opacity: brushMode ? 0 : 1, 
            transition: 'opacity 0.2s ease-in-out' 
          }}>
            <CanvasWorkspace pageId={pageId} />
          </div>
          {brushMode && <InpaintCanvas pageId={pageId} />}
          {sfxSelectMode && <SFXSelectionOverlay pageId={pageId} naturalDims={naturalDims} />}
          {/* SFX asset overlay — always rendered so placed assets stay visible and draggable */}
          <SFXAssetOverlay pageId={pageId} />
        </>
      ) : (
        <div style={{ padding: '40px', color: '#666', textAlign: 'center' }}>
          Loading page {pageId}...
        </div>
      )}
    </div>
  );
}
