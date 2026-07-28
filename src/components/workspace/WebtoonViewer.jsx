import React, { useRef } from 'react';
import { TransformWrapper, TransformComponent } from 'react-zoom-pan-pinch';
import useStore from '../../store.js';
import BubbleOverlay from './BubbleOverlay.jsx';
import { useBubbleNavigation } from './useBubbleNavigation.js';
import WebtoonMinimap from './WebtoonMinimap.jsx';
import CanvasWorkspace from './CanvasWorkspace.jsx';

// An inner component is needed to access transformMethods from TransformWrapper's context
// Wait, the easiest way is to create an inner component or pass down methods from the render prop
// BubbleLayer replaced by CanvasWorkspace

import WebtoonPageContainer from './WebtoonPageContainer.jsx';

function NavigationBinder({ transformMethods, containerRef, imageRef }) {
  useBubbleNavigation(transformMethods, containerRef, imageRef);
  return null;
}

export default function WebtoonViewer() {
  const currentProjectId = useStore(state => state.currentProjectId);
  const currentPageId = useStore(state => state.currentPageId);
  const projectMeta = useStore(state => state.projectMeta);
  const viewMode = useStore(state => state.viewMode);
  
  const moveModeBubbleId = useStore(state => state.moveModeBubbleId);
  const placementModeBubbleId = useStore(state => state.placementModeBubbleId);
  const brushMode = useStore(state => state.brushMode);
  const isDrawingSfx = useStore(state => state.isDrawingSfx);
  const cameraState = useStore(state => state.cameraState);
  const setCameraState = useStore(state => state.setCameraState);
  
  const imageRef = useRef(null);
  const containerRef = useRef(null);

  // Determine which pages to render based on viewMode
  const pagesToRender = React.useMemo(() => {
    if (!projectMeta || !projectMeta.pages) {
      return currentPageId ? [currentPageId] : [];
    }
    if (viewMode === 'single') {
      return currentPageId ? [currentPageId] : [];
    }
    return projectMeta.pages; // 'webtoon' mode returns all pages
  }, [viewMode, currentPageId, projectMeta]);

  if (pagesToRender.length === 0) {
    return (
      <div style={{ display: 'flex', height: '100%', alignItems: 'center', justifyContent: 'center', color: '#666' }}>
        No pages to display.
      </div>
    );
  }

  return (
    <div className="webtoon-viewer-container" ref={containerRef} style={{ width: '100%', height: '100%', position: 'relative', overflow: 'hidden', background: '#111' }}>
      <TransformWrapper
        initialScale={cameraState.zoom || 1}
        initialPositionX={cameraState.panX || 0}
        initialPositionY={cameraState.panY || 0}
        minScale={0.1}
        maxScale={10}
        centerOnInit={false}
        centerZoomedOut={false}
        limitToBounds={false}
        wheel={{ step: 0.1 }}
        disabled={!!(moveModeBubbleId || placementModeBubbleId || brushMode || isDrawingSfx)}
        onTransformed={(ref) => {
          console.log("TransformWrapper Transformed to:", ref.state);
          setCameraState({ zoom: ref.state.scale, panX: ref.state.positionX, panY: ref.state.positionY });
        }}
      >
        {({ zoomIn, zoomOut, resetTransform, setTransform, zoomToElement, state }) => {
          window.zoomLevel = state.scale;
          return (
          <>
            <div className="viewer-controls" style={{ position: 'absolute', top: 10, right: 10, zIndex: 100, display: 'flex', gap: '8px', background: 'rgba(0,0,0,0.5)', padding: '4px', borderRadius: '4px' }}>
              <button className="btn-ghost" onClick={() => zoomIn()}>+</button>
              <button className="btn-ghost" onClick={() => zoomOut()}>-</button>
              <button className="btn-ghost" onClick={() => resetTransform()}>Reset</button>
            </div>
            
            <TransformComponent wrapperStyle={{ width: '100%', height: '100%' }}>
              <div ref={imageRef} style={{ position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'center', width: '100%' }}>
                {pagesToRender.map((pid, idx) => (
                  <WebtoonPageContainer 
                    key={pid} 
                    pageId={pid} 
                    projectId={currentProjectId}
                  />
                ))}
              </div>
            </TransformComponent>
            
            <NavigationBinder 
              transformMethods={{ zoomIn, zoomOut, resetTransform, setTransform, zoomToElement }} 
              containerRef={containerRef} 
              imageRef={imageRef} 
            />

            {viewMode === 'webtoon' && (
              <WebtoonMinimap 
                transformState={state} 
                transformMethods={{ setTransform }} 
                imageRef={imageRef} 
                containerRef={containerRef} 
              />
            )}
          </>
          );
        }}
      </TransformWrapper>
    </div>
  );
}
