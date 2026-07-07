import React, { useRef, useEffect, useState } from 'react';
import useStore from '../../store.js';

export default function WebtoonMinimap({ transformState, transformMethods, imageRef, containerRef }) {
  const { bubbles, selectedBubbleId } = useStore();
  const mapRef = useRef(null);
  
  // Calculate aspect ratios and coordinates safely
  const imgWidth = imageRef.current?.clientWidth || 1000;
  const imgHeight = imageRef.current?.clientHeight || 3000;
  
  const mapWidth = 120; // Fixed minimap width
  const mapHeight = (imgHeight / imgWidth) * mapWidth;
  const mapScale = mapWidth / imgWidth;

  const { positionX = 0, positionY = 0, scale = 1 } = transformState || {};
  
  // Calculate the current viewport rectangle relative to the image
  const containerW = containerRef.current?.clientWidth || 800;
  const containerH = containerRef.current?.clientHeight || 600;

  // Viewport in image coordinates
  const viewX = -positionX / scale;
  const viewY = -positionY / scale;
  const viewW = containerW / scale;
  const viewH = containerH / scale;

  const handleMapClick = (e) => {
    if (!mapRef.current) return;
    const rect = mapRef.current.getBoundingClientRect();
    const clickY = e.clientY - rect.top;
    
    // Map click Y back to image Y
    const targetImgY = clickY / mapScale;
    
    // We want the clicked point to be in the vertical center of the screen
    const targetScale = scale; // keep current scale
    const newPosY = -(targetImgY * targetScale - containerH / 2);
    
    // Clamp
    const minPosY = containerH - (imgHeight * targetScale);
    const clampedY = Math.min(0, Math.max(minPosY, newPosY));

    transformMethods.setTransform(positionX, clampedY, targetScale, 300, "easeOut");
  };

  return (
    <div style={{
      position: 'absolute',
      right: '24px',
      top: '50%',
      transform: 'translateY(-50%)',
      width: `${mapWidth}px`,
      maxHeight: '60vh', // Prevent huge minimaps for very long images
      background: 'rgba(0,0,0,0.8)',
      border: '1px solid #444',
      borderRadius: '8px',
      overflow: 'hidden',
      zIndex: 100,
      cursor: 'pointer'
    }} onClick={handleMapClick}>
      
      <div 
        ref={mapRef}
        style={{ 
          position: 'relative', 
          width: '100%', 
          height: `${mapHeight}px`,
          maxHeight: '60vh', 
          background: '#222' 
        }}
      >
        {/* Draw Bubbles (Only in single mode for now, or active page) */}
        {useStore.getState().viewMode === 'single' && bubbles.map(b => {
          const isSelected = b.id === selectedBubbleId;
          return (
            <div 
              key={`map-b-${b.id}`}
              style={{
                position: 'absolute',
                left: (b.bbox?.x0 || b.x || 0) * mapScale,
                top: (b.bbox?.y0 || b.y || 0) * mapScale,
                width: ((b.bbox?.x1 || 100) - (b.bbox?.x0 || 0)) * mapScale,
                height: ((b.bbox?.y1 || 50) - (b.bbox?.y0 || 0)) * mapScale,
                background: isSelected ? '#7857ff' : 'rgba(255,255,255,0.4)',
                boxShadow: isSelected ? '0 0 4px #7857ff' : 'none',
                borderRadius: '2px'
              }}
            />
          );
        })}

        {/* Viewport Indicator */}
        <div style={{
          position: 'absolute',
          left: Math.max(0, viewX * mapScale),
          top: Math.max(0, viewY * mapScale),
          width: Math.min(mapWidth, viewW * mapScale),
          height: viewH * mapScale,
          border: '2px solid rgba(0, 212, 170, 0.8)',
          background: 'rgba(0, 212, 170, 0.1)',
          pointerEvents: 'none',
          boxSizing: 'border-box'
        }} />
      </div>
    </div>
  );
}
