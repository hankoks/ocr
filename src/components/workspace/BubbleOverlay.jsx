import React from 'react';
import useStore from '../../store.js';
import { useBubbleDrag } from './useBubbleDrag.js';
import { getBubbleContainerStyle, getBubbleExportContainerStyle, getBubbleTextStyle, getBubbleSfxStyle } from '../../utils/bubbleStyleUtils.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import SFXRenderer from '../sfx/SFXRenderer.jsx';

export default React.memo(function BubbleOverlay({ id, index, pageId, injectedBubble, isExportMode = false }) {
  const bubble = useStore(state => {
    if (injectedBubble) return injectedBubble;
    if (pageId && state.pagesCache[pageId]) {
      return state.pagesCache[pageId].state.bubbles?.find(b => b.id === id);
    }
    return state.bubbles.find(b => b.id === id);
  });
  const selectedBubbleId = useStore(state => state.selectedBubbleId);
  const setSelectedBubbleId = useStore(state => state.setSelectedBubbleId);
  const moveModeBubbleId = useStore(state => state.moveModeBubbleId);
  const lockedBubbles = useStore(state => state.lockedBubbles);
  const { handlePointerDown } = useBubbleDrag();
  const { user } = useAuth();

  if (!bubble || !bubble.bbox) return null;

  const lockInfo = lockedBubbles[id];
  const isLockedByOther = lockInfo && user && lockInfo.userId !== user?.id;

  const isSelected = selectedBubbleId === id;
  const isMovingThis = moveModeBubbleId === id;
  const isMovingOther = moveModeBubbleId && moveModeBubbleId !== id;

  // ── Export mode: identical frame, zero editor chrome ──
  // Both branches derive their geometry from getBubbleFrameStyle so the
  // exported PNG matches the editor exactly.
  const style = isExportMode
    ? getBubbleExportContainerStyle(bubble, 1)
    : getBubbleContainerStyle(bubble, 1, isSelected, isMovingThis, isMovingOther);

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
      const textToRender = bubble.translatedText || bubble.originalText || '';
      const lines = textToRender.split('\n');

      return (
        <div style={{ 
          position: 'absolute', top: 0, left: 0, width: '100%', height: '100%',
          transform: `rotate(${sfx.transform?.rotation || 0}deg) scale(${sfx.transform?.scaleX || 1}, ${sfx.transform?.scaleY || 1}) skew(${sfx.transform?.skewX || 0}deg, ${sfx.transform?.skewY || 0}deg) ${sfx.transform?.perspective ? `perspective(${sfx.transform.perspective}px)` : ''}`.trim(),
          transformStyle: 'preserve-3d'
        }}>
          <SFXRenderer id={bubble.id} style={sfx} textLines={lines} />
        </div>
      );
    }

    return (
      <div style={textStyle}>
        {bubble.translatedText || bubble.originalText}
      </div>
    );
  };

  // ── Export mode: minimal wrapper, no editor UI at all ──
  if (isExportMode) {
    return (
      <div className="react-bubble-overlay" style={style}>
        {renderContent()}
      </div>
    );
  }

  // ── Editor mode: full interactive UI ──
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

