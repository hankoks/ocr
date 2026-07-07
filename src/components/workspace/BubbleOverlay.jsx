import React from 'react';
import useStore from '../../store.js';
import { useBubbleDrag } from './useBubbleDrag.js';
import { getBubbleContainerStyle, getBubbleTextStyle, getBubbleSfxStyle } from '../../utils/bubbleStyleUtils.js';
import { useAuth } from '../../auth/AuthContext.jsx';

export default React.memo(function BubbleOverlay({ id, index }) {
  const bubble = useStore(state => state.bubbles.find(b => b.id === id));
  const selectedBubbleId = useStore(state => state.selectedBubbleId);
  const setSelectedBubbleId = useStore(state => state.setSelectedBubbleId);
  const moveModeBubbleId = useStore(state => state.moveModeBubbleId);
  const lockedBubbles = useStore(state => state.lockedBubbles);
  const { handlePointerDown } = useBubbleDrag();
  const { user } = useAuth();

  if (!bubble || !bubble.bbox) return null;

  const lockInfo = lockedBubbles[id];
  const isLockedByOther = lockInfo && lockInfo.userId !== user?.id;

  const isSelected = selectedBubbleId === id;
  const isMovingThis = moveModeBubbleId === id;
  const isMovingOther = moveModeBubbleId && moveModeBubbleId !== id;

  const style = getBubbleContainerStyle(bubble, 1, isSelected, isMovingThis, isMovingOther);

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
    boxShadow: '0 2px 4px rgba(0,0,0,0.5)',
    pointerEvents: 'none'
  };

  const typeDisplay = bubble.type ? bubble.type.charAt(0).toUpperCase() + bubble.type.slice(1) : 'Unknown';

  const textStyle = getBubbleTextStyle(bubble, 1);

  const renderContent = () => {
    if (bubble.type === 'sfx') {
      const sfx = getBubbleSfxStyle(bubble);
      
      const textToRender = bubble.translatedText || bubble.originalText;
      const lines = textToRender ? textToRender.split('\n') : [];
      
      return (
        <svg 
          width="100%" 
          height="100%" 
          style={{ 
            overflow: 'visible',
            transform: `rotate(${sfx.rotation}deg)`,
            opacity: sfx.opacity,
            pointerEvents: 'none'
          }}
        >
          <defs>
            <filter id={`shadow-${id}`}>
              <feDropShadow dx={sfx.shadowOffsetX} dy={sfx.shadowOffsetY} stdDeviation={sfx.shadowBlur} floodColor={sfx.shadowColor} />
            </filter>
          </defs>
          <text 
            x="50%" 
            y="50%" 
            dominantBaseline="middle" 
            textAnchor="middle"
            fontFamily={sfx.fontFamily}
            fontSize={`${sfx.fontSize}px`}
            fontWeight={sfx.fontWeight}
            fontStyle={sfx.fontStyle}
            letterSpacing={`${sfx.letterSpacing}px`}
            fill={sfx.textColor}
            stroke={sfx.strokeColor}
            strokeWidth={sfx.strokeWidth}
            strokeLinejoin="round"
            filter={`url(#shadow-${id})`}
            style={{ pointerEvents: 'none' }}
          >
            {lines.map((line, i) => (
              <tspan 
                key={i} 
                x="50%" 
                dy={i === 0 ? `-${(lines.length - 1) * sfx.lineHeight * sfx.fontSize / 2}px` : `${sfx.lineHeight}em`}
              >
                {line}
              </tspan>
            ))}
          </text>
        </svg>
      );
    }

    return (
      <div style={textStyle}>
        {bubble.translatedText || bubble.originalText}
      </div>
    );
  };

  return (
    <div 
      className="react-bubble-overlay"
      style={{
        ...style,
        border: isLockedByOther ? '2px dashed #ff8800' : style.border,
        opacity: isLockedByOther ? 0.6 : 1,
        pointerEvents: isLockedByOther ? 'none' : 'auto'
      }}
      onPointerDown={(e) => {
        if (isLockedByOther) return;
        if (!moveModeBubbleId) {
          handlePointerDown(e, bubble);
          setSelectedBubbleId(id);
        } else {
          e.stopPropagation();
        }
      }}
      onClick={(e) => {
        if (isLockedByOther) return;
        e.stopPropagation();
        if (!moveModeBubbleId) {
          setSelectedBubbleId(id);
        }
      }}
    >
      {isLockedByOther && (
        <div style={{
          position: 'absolute',
          top: '-24px',
          right: '0px',
          background: '#ff8800',
          color: '#fff',
          padding: '2px 6px',
          fontSize: '12px',
          fontWeight: 'bold',
          borderRadius: '4px',
          whiteSpace: 'nowrap',
          boxShadow: '0 2px 4px rgba(0,0,0,0.5)',
          pointerEvents: 'none'
        }}>
          🔒 {lockInfo.userName}
        </div>
      )}
      {index !== undefined && (
        <div style={badgeStyle}>
          [{index}] {typeDisplay}
        </div>
      )}
      {renderContent()}
      
      {!bubble.locked && isSelected && (
        <div 
          onPointerDown={(e) => {
            e.stopPropagation();
            handlePointerDown(e, bubble, true);
          }}
          style={{
            position: 'absolute',
            right: '-6px',
            bottom: '-6px',
            width: '12px',
            height: '12px',
            background: '#fff',
            border: '2px solid #ff4444',
            borderRadius: '50%',
            cursor: 'nwse-resize',
            zIndex: 20
          }}
        />
      )}
    </div>
  );
});
