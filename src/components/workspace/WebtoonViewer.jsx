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

function ViewerInner({ imageSrc, imageRef }) {
  React.useEffect(() => {
    console.log("ViewerInner MOUNTED");
    return () => console.log("ViewerInner UNMOUNTED");
  }, []);

  React.useEffect(() => {
    console.log("ViewerInner imageSrc changed to:", imageSrc);
  }, [imageSrc]);

  return (
    <>
      <img 
        ref={imageRef}
        src={imageSrc} 
        alt="Webtoon" 
        style={{ display: 'block', maxWidth: 'none' }}
        onLoad={(e) => {
          useStore.setState({ imageWidth: e.target.naturalWidth, imageHeight: e.target.naturalHeight });
        }}
      />
      <CanvasWorkspace />
    </>
  );
}

function NavigationBinder({ transformMethods, containerRef, imageRef }) {
  useBubbleNavigation(transformMethods, containerRef, imageRef);
  return null;
}

export default function WebtoonViewer() {
  const currentFile = useStore(state => state.currentFile);
  const moveModeBubbleId = useStore(state => state.moveModeBubbleId);
  const placementModeBubbleId = useStore(state => state.placementModeBubbleId);
  const cameraState = useStore(state => state.cameraState);
  const setCameraState = useStore(state => state.setCameraState);
  const imageRef = useRef(null);
  const containerRef = useRef(null);

  const [imageSrc, setImageSrc] = React.useState(null);

  React.useEffect(() => {
    if (currentFile) {
      const url = URL.createObjectURL(currentFile);
      setImageSrc(url);
      return () => URL.revokeObjectURL(url);
    } else {
      setImageSrc(document.getElementById('image-preview')?.src || null);
    }
  }, [currentFile]);

  if (!imageSrc) {
    return (
      <div style={{ display: 'flex', height: '100%', alignItems: 'center', justifyContent: 'center', color: '#666' }}>
        No image uploaded.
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
        disabled={!!(moveModeBubbleId || placementModeBubbleId)}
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
              <div style={{ position: 'relative' }}>
                <ViewerInner imageSrc={imageSrc} imageRef={imageRef} />
              </div>
            </TransformComponent>
            
            <NavigationBinder 
              transformMethods={{ zoomIn, zoomOut, resetTransform, setTransform, zoomToElement }} 
              containerRef={containerRef} 
              imageRef={imageRef} 
            />

            <WebtoonMinimap 
              transformState={state} 
              transformMethods={{ setTransform }} 
              imageRef={imageRef} 
              containerRef={containerRef} 
            />
          </>
          );
        }}
      </TransformWrapper>
    </div>
  );
}
