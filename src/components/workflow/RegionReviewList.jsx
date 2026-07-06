import React, { useCallback } from 'react';
import useStore from '../../store.js';

// Row only takes ID, fetches its own bubble and state to prevent parent render storms
const Row = React.memo(({ id, index }) => {
  const bubble = useStore(state => state.bubbles.find(b => b.id === id));
  const isSelected = useStore(state => state.selectedBubbleId === id);
  const updateBubble = useStore(state => state.updateBubble);
  const setSelectedBubbleId = useStore(state => state.setSelectedBubbleId);

  if (!bubble) return null;

  const previewText = bubble.translatedText || bubble.originalText || '';
  const snippet = previewText.length > 20 ? previewText.substring(0, 20) + '...' : previewText;

  return (
    <div id={`review-row-${bubble.id}`} style={{ padding: '4px', width: '100%', position: 'relative' }}>
      <div 
        onClick={() => setSelectedBubbleId(bubble.id)}
        style={{
          background: isSelected ? 'rgba(30, 30, 40, 0.9)' : 'rgba(0,0,0,0.4)',
          border: isSelected ? '1px solid #7857ff' : '1px solid rgba(255,255,255,0.1)',
          borderLeft: isSelected ? '4px solid #7857ff' : '4px solid transparent',
          borderRadius: '6px',
          padding: '8px 12px',
          cursor: 'pointer',
          display: 'flex',
          flexDirection: 'column',
          gap: '8px',
          overflow: 'hidden'
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: '12px', fontWeight: 'bold', color: isSelected ? '#7857ff' : '#aaa', display: 'flex', alignItems: 'center', gap: '8px' }}>
            [{index + 1}]
            <select
              value={bubble.type || 'speech'}
              onChange={(e) => updateBubble(bubble.id, { type: e.target.value })}
              onClick={(e) => e.stopPropagation()}
              style={{ background: '#222', color: '#fff', border: '1px solid #444', borderRadius: '4px', fontSize: '11px', padding: '2px 4px' }}
            >
              <option value="speech">Speech</option>
              <option value="thought">Thought</option>
              <option value="narration">Narration</option>
              <option value="sfx">SFX</option>
            </select>
          </span>
          <button 
            onClick={(e) => {
              e.stopPropagation();
              useStore.getState().removeBubble(bubble.id);
              if (useStore.getState().legacyActions && useStore.getState().legacyActions.removeManualBubble) {
                useStore.getState().legacyActions.removeManualBubble(bubble.id);
              }
            }}
            style={{ background: 'transparent', border: 'none', color: '#ff4757', cursor: 'pointer', fontSize: '14px', padding: '0 4px' }}
            title="Delete Bubble"
          >
            🗑️
          </button>
        </div>
        {snippet && (
          <div style={{ fontSize: '11px', color: isSelected ? '#fff' : '#888', fontStyle: 'italic', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            "{snippet}"
          </div>
        )}
      </div>
    </div>
  );
});

export default function RegionReviewList() {
  const bubbles = useStore(state => state.bubbles);
  const bubbleIds = bubbles ? bubbles.map(b => b.id) : [];

  const selectedBubbleId = useStore(state => state.selectedBubbleId);
  const moveModeBubbleId = useStore(state => state.moveModeBubbleId);
  const setMoveModeBubbleId = useStore(state => state.setMoveModeBubbleId);

  if (!bubbleIds || bubbleIds.length === 0) {
    return <div style={{ padding: '20px', color: '#666', textAlign: 'center' }}>No regions detected.</div>;
  }

  return (
    <div id="region-review-list-wrapper" style={{ width: '100%', height: '100%', flex: 1, minHeight: '400px', display: 'flex', flexDirection: 'column' }}>
      
      {/* Sticky Header with Actions */}
      <div style={{ 
        position: 'sticky', 
        top: 0, 
        zIndex: 10, 
        background: '#111', 
        paddingBottom: '12px', 
        borderBottom: '1px solid #333',
        marginBottom: '12px',
        display: 'flex', 
        gap: '8px' 
      }}>
        <button 
          onClick={() => useStore.getState().legacyActions?.startManualBubble?.()}
          style={{
            flex: 1,
            background: 'rgba(255,255,255,0.1)',
            border: '1px solid #444',
            color: '#fff',
            padding: '6px 12px',
            borderRadius: '6px',
            cursor: 'pointer',
            fontSize: '12px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '6px'
          }}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><line x1="12" y1="8" x2="12" y2="16"/><line x1="8" y1="12" x2="16" y2="12"/></svg>
          Add Bubble
        </button>

        <button 
          onClick={() => {
            if (moveModeBubbleId) {
              setMoveModeBubbleId(null);
            } else if (selectedBubbleId) {
              const selectedBubble = bubbles.find(b => b.id === selectedBubbleId);
              if (selectedBubble && !selectedBubble.locked) {
                setMoveModeBubbleId(selectedBubbleId);
              }
            }
          }}
          disabled={!selectedBubbleId && !moveModeBubbleId}
          style={{
            flex: 1,
            background: moveModeBubbleId ? 'var(--accent-primary)' : 'rgba(255,255,255,0.1)',
            border: moveModeBubbleId ? '1px solid var(--accent-primary)' : '1px solid #444',
            color: '#fff',
            padding: '6px 12px',
            borderRadius: '6px',
            cursor: (!selectedBubbleId && !moveModeBubbleId) ? 'not-allowed' : 'pointer',
            fontSize: '12px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '6px',
            opacity: (!selectedBubbleId && !moveModeBubbleId) ? 0.5 : 1,
            boxShadow: moveModeBubbleId ? '0 0 8px var(--accent-primary)' : 'none'
          }}
          title={
            moveModeBubbleId 
              ? "Move Mode\nClick to place\nRight-click or Esc to cancel" 
              : (!selectedBubbleId ? "Select a bubble first" : "Move Selected Bubble (M)")
          }
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="5 9 2 12 5 15"/><polyline points="9 5 12 2 15 5"/><polyline points="19 9 22 12 19 15"/><polyline points="9 19 12 22 15 19"/><line x1="2" y1="12" x2="22" y2="12"/><line x1="12" y1="2" x2="12" y2="22"/></svg>
          {moveModeBubbleId ? 'Moving...' : 'Move'}
        </button>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', paddingBottom: '20px', overflowY: 'auto' }}>
        {bubbleIds.map((id, index) => (
          <Row key={id} id={id} index={index} />
        ))}
      </div>
    </div>
  );
}
