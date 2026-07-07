import React, { useRef, useEffect, useState } from 'react';
import useStore from '../../store.js';
import CanvasWorkspace from './CanvasWorkspace.jsx';
import { useCollaboration } from '../../hooks/useCollaboration.js';

export default function WebtoonPageContainer({ pageId, projectId }) {
  const containerRef = useRef(null);
  const [isVisible, setIsVisible] = useState(false);
  const pageData = useStore(state => state.pagesCache[pageId]);
  
  useEffect(() => {
    console.log(`[WebtoonPageContainer] Mounted for page: ${pageId}`);
  }, [pageId]);
  const [imageSrc, setImageSrc] = useState(null);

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

  // Real-time collaboration hook localized to this specific page
  useCollaboration(projectId, pageId, isVisible || !!pageData);

  return (
    <div 
      ref={containerRef} 
      style={{ 
        position: 'relative', 
        width: '100%',
        minHeight: imageSrc ? 'auto' : '1000px', // Placeholder height to ensure scrolling works
        marginBottom: '40px', // Gap between pages
        background: '#000',
        boxShadow: '0 4px 12px rgba(0,0,0,0.5)'
      }}
      className="webtoon-page-container"
      onMouseEnter={() => {
        // When hovering over a page, it becomes the target for undo/redo
        useStore.setState({ activeHoverPageId: pageId });
      }}
    >
      {imageSrc ? (
        <>
          <img 
            src={imageSrc} 
            alt={`Page ${pageId}`} 
            style={{ display: 'block', maxWidth: 'none', width: '100%' }}
            onLoad={(e) => {
              // Optionally store dimensions
            }}
          />
          {/* We pass pageId down so the canvas pulls the isolated state */}
          <CanvasWorkspace pageId={pageId} />
        </>
      ) : (
        <div style={{ padding: '40px', color: '#666', textAlign: 'center' }}>
          Loading page {pageId}...
        </div>
      )}
    </div>
  );
}
