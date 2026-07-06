import React from 'react';
import useStore from '../../store.js';

export default function DetectionOverlay({ bubble, index, isSelected }) {
  const { setSelectedBubbleId } = useStore();

  if (!bubble.bbox) return null;

  const style = {
    position: 'absolute',
    left: `${bubble.bbox.x0}px`,
    top: `${bubble.bbox.y0}px`,
    width: `${bubble.bbox.x1 - bubble.bbox.x0}px`,
    height: `${bubble.bbox.y1 - bubble.bbox.y0}px`,
    border: isSelected ? '3px solid #ff4444' : '2px solid rgba(0, 212, 170, 0.5)',
    backgroundColor: isSelected ? 'rgba(255, 68, 68, 0.2)' : 'rgba(0, 212, 170, 0.1)',
    cursor: 'pointer',
    pointerEvents: 'auto',
    transition: 'all 0.2s ease',
    zIndex: isSelected ? 10 : 1
  };

  const badgeStyle = {
    position: 'absolute',
    top: '-24px',
    left: '-2px',
    background: isSelected ? '#ff4444' : 'rgba(0, 212, 170, 0.9)',
    color: '#fff',
    padding: '2px 6px',
    fontSize: '12px',
    fontWeight: 'bold',
    borderRadius: '4px',
    whiteSpace: 'nowrap',
    boxShadow: '0 2px 4px rgba(0,0,0,0.5)'
  };

  // Capitalize type
  const typeDisplay = bubble.type ? bubble.type.charAt(0).toUpperCase() + bubble.type.slice(1) : 'Unknown';

  return (
    <div 
      style={style}
      onClick={(e) => {
        e.stopPropagation();
        setSelectedBubbleId(bubble.id);
      }}
    >
      <div style={badgeStyle}>
        [{index}] {typeDisplay}
      </div>
    </div>
  );
}
