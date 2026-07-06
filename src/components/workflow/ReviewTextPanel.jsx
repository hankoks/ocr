import React, { useState } from 'react';
import useStore from '../../store.js';
import SFXStylePanel from './SFXStylePanel.jsx';

export default function ReviewTextPanel() {
  const { bubbles, updateBubble, selectedBubbleId, setSelectedBubbleId, placementModeBubbleId, setPlacementModeBubbleId, moveModeBubbleId, setMoveModeBubbleId } = useStore();
  const [expandedBubbles, setExpandedBubbles] = useState(new Set());

  const toggleMetadata = (id) => {
    setExpandedBubbles(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const getTypeBadge = (bubble) => {
    const type = bubble.type;
    const t = (type || 'speech').toLowerCase();
    let color = '#9ca3af';
    let bg = 'rgba(156, 163, 175, 0.15)';
    
    if (t === 'speech') { color = '#3b82f6'; bg = 'rgba(59, 130, 246, 0.15)'; }
    else if (t === 'thought') { color = '#a855f7'; bg = 'rgba(168, 85, 247, 0.15)'; }
    else if (t === 'narration') { color = '#f59e0b'; bg = 'rgba(245, 158, 11, 0.15)'; }
    else if (t === 'sfx') { color = '#ef4444'; bg = 'rgba(239, 68, 68, 0.15)'; }

    return (
      <select 
        value={t}
        onChange={(e) => updateBubble(bubble.id, { type: e.target.value })}
        style={{ 
          fontSize: '0.65rem', padding: '2px 6px', background: bg, color: color, 
          border: `1px solid ${color}`, borderRadius: '4px', marginLeft: '8px', 
          textTransform: 'uppercase', fontWeight: 600, letterSpacing: '0.5px',
          cursor: 'pointer', outline: 'none'
        }}
        data-debug-type={type}
      >
        <option value="speech" style={{ background: '#222', color: '#fff' }}>Speech</option>
        <option value="thought" style={{ background: '#222', color: '#fff' }}>Thought</option>
        <option value="narration" style={{ background: '#222', color: '#fff' }}>Narration</option>
        <option value="sfx" style={{ background: '#222', color: '#fff' }}>SFX</option>
      </select>
    );
  };

  const handleTextChange = (id, newText) => {
    updateBubble(id, { 
      originalText: newText, 
      manuallyEdited: true,
      reviewed: true 
    });
  };

  const handleTranslationChange = (id, newText) => {
    updateBubble(id, {
      translatedText: newText,
      translationManuallyEdited: true
    });
  };

  const handleRemove = (id) => {
    // We don't remove from store directly yet, let legacy handle it if needed
    // or we just call removeBubble in store!
    useStore.getState().removeBubble(id);
    if (useStore.getState().legacyActions.removeManualBubble) {
      useStore.getState().legacyActions.removeManualBubble(id);
    }
  };

  const handleMarkReviewed = (id) => {
    updateBubble(id, { reviewed: true, ocrStatus: 'ok' });
  };

  if (bubbles.length === 0) {
    return (
      <div className="panel-card step-card">
        <div className="panel-card-header step-header">
          <div className="step-title-group">
            <span className="step-number">2</span>
            <span className="step-title-text">Review Text (React)</span>
          </div>
        </div>
        <div className="step-empty-state">
          Upload an image and run OCR to see extracted text.
        </div>
      </div>
    );
  }

  return (
    <div className="panel-card step-card active">
      <div className="panel-card-header step-header" style={{ position: 'sticky', top: 0, zIndex: 10, background: 'var(--bg-secondary)', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
        <div className="step-title-group">
          <span className="step-number">2</span>
          <span className="step-title-text">Review Text</span>
        </div>
        <div className="results-actions step-actions">
          <button className="btn-action" onClick={() => useStore.getState().legacyActions.startManualBubble?.()}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><line x1="12" y1="8" x2="12" y2="16"/><line x1="8" y1="12" x2="16" y2="12"/></svg>
            <span>Add Bubble</span>
          </button>
          
          <button 
            className={`btn-action ${moveModeBubbleId ? 'active' : ''}`}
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
              ...(moveModeBubbleId ? { background: 'var(--accent-primary)', color: '#fff', borderColor: 'var(--accent-primary)', boxShadow: '0 0 8px var(--accent-primary)' } : {}),
              opacity: (!selectedBubbleId && !moveModeBubbleId) ? 0.5 : 1
            }}
            title={
              moveModeBubbleId 
                ? "Move Mode\nClick to place\nRight-click or Esc to cancel" 
                : (!selectedBubbleId ? "Select a bubble first" : "Move Selected Bubble (M)")
            }
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="5 9 2 12 5 15"/><polyline points="9 5 12 2 15 5"/><polyline points="19 9 22 12 19 15"/><polyline points="9 19 12 22 15 19"/><line x1="2" y1="12" x2="22" y2="12"/><line x1="12" y1="2" x2="12" y2="22"/></svg>
            <span>{moveModeBubbleId ? 'Moving...' : 'Move'}</span>
          </button>
        </div>
      </div>
      
      <div className="step-body">
        <div className="text-result-container">
          {bubbles.map((bubble, index) => {
            const isSelected = selectedBubbleId === bubble.id;
            
            // Status badge logic
            let statusBadge = null;
            if (bubble.ocrStatus === 'ok' || bubble.reviewed) {
              statusBadge = <span style={{ fontSize: '0.7rem', color: '#00d4aa', display: 'flex', alignItems: 'center', gap: '4px' }}>✓ OK</span>;
            } else if (bubble.ocrStatus === 'rejected') {
              statusBadge = <span style={{ fontSize: '0.7rem', color: '#ff4757', display: 'flex', alignItems: 'center', gap: '4px' }}>✕ Rejected</span>;
            } else {
              statusBadge = <span style={{ fontSize: '0.7rem', color: '#feca57', display: 'flex', alignItems: 'center', gap: '4px' }}>⚠ Needs Review</span>;
            }

            return (
              <div 
                key={bubble.id} 
                className={`bubble-textarea-item ${isSelected ? 'selected' : ''}`}
                style={{ 
                  marginBottom: '16px', 
                  padding: '12px', 
                  background: isSelected ? 'rgba(120, 87, 255, 0.1)' : 'rgba(255, 255, 255, 0.03)',
                  border: isSelected ? '1px solid var(--accent-primary)' : '1px solid var(--border-color)',
                  borderRadius: '8px'
                }}
                onMouseEnter={() => setSelectedBubbleId(bubble.id)}
                onMouseLeave={() => setSelectedBubbleId(null)}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px', alignItems: 'center' }}>
                  <label className="bubble-label" style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '4px' }}>
                    Bubble {index + 1}
                    {getTypeBadge(bubble)}
                    {bubble.reading_direction && (
                      <span style={{ fontSize: '0.65rem', padding: '2px 6px', background: 'rgba(255, 255, 255, 0.1)', color: '#fff', borderRadius: '4px', textTransform: 'capitalize' }}>
                        {bubble.reading_direction}
                      </span>
                    )}
                    {bubble.text_alignment && (
                      <span style={{ fontSize: '0.65rem', padding: '2px 6px', background: 'rgba(255, 255, 255, 0.1)', color: '#fff', borderRadius: '4px', textTransform: 'capitalize' }}>
                        {bubble.text_alignment}
                      </span>
                    )}
                    {bubble.text_lines && (
                      <span style={{ fontSize: '0.65rem', padding: '2px 6px', background: 'rgba(255, 255, 255, 0.1)', color: '#fff', borderRadius: '4px' }} title="Line Count">
                        {bubble.text_lines.length} lines
                      </span>
                    )}
                    {bubble.preview && (
                      <span style={{ fontSize: '0.65rem', padding: '2px 6px', background: 'rgba(255, 255, 255, 0.1)', color: '#fff', borderRadius: '4px', maxWidth: '100px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={`Preview: ${bubble.preview}`}>
                        "{bubble.preview}"
                      </span>
                    )}
                  </label>
                  <div>{statusBadge}</div>
                </div>

                {bubble.ocrIssues?.length > 0 && (
                  <div style={{ fontSize: '0.7rem', color: '#ffb432', marginBottom: '6px' }}>
                    Issue: {bubble.ocrIssues[0]}
                  </div>
                )}

                <textarea
                  className="bubble-textarea"
                  value={bubble.originalText || ''}
                  onChange={(e) => handleTextChange(bubble.id, e.target.value)}
                  placeholder="Original text..."
                  style={{ width: '100%', minHeight: '60px', marginBottom: '4px', background: 'rgba(0,0,0,0.2)', color: '#fff', border: '1px solid rgba(255,255,255,0.1)', padding: '8px', borderRadius: '4px' }}
                />

                {(bubble.translatedText !== undefined || bubble.toriiDraftText !== undefined) && (
                  <div style={{ marginTop: '8px' }}>
                    <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>Translation:</div>
                    <textarea
                      className="bubble-textarea"
                      value={bubble.translatedText || bubble.toriiDraftText || ''}
                      onChange={(e) => handleTranslationChange(bubble.id, e.target.value)}
                      placeholder="Translation..."
                      style={{ width: '100%', minHeight: '60px', background: 'rgba(0,212,170,0.05)', color: '#00d4aa', border: '1px solid rgba(0,212,170,0.2)', padding: '8px', borderRadius: '4px' }}
                    />
                  </div>
                )}

                <div style={{ display: 'flex', gap: '8px', marginTop: '8px', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                  <button 
                    onClick={() => setPlacementModeBubbleId(placementModeBubbleId === bubble.id ? null : bubble.id)}
                    className={`btn-ghost ${placementModeBubbleId === bubble.id ? 'active' : ''}`}
                    style={{ fontSize: '0.7rem', padding: '4px 8px', color: placementModeBubbleId === bubble.id ? '#fff' : '#a0a0a0', background: placementModeBubbleId === bubble.id ? 'var(--accent-primary)' : 'transparent', borderColor: placementModeBubbleId === bubble.id ? 'var(--accent-primary)' : '' }}
                  >
                    {placementModeBubbleId === bubble.id ? '[ Placing... ]' : '[ Place Text ]'}
                  </button>

                  <button 
                    onClick={() => updateBubble(bubble.id, { locked: !bubble.locked })}
                    className="btn-ghost" 
                    style={{ fontSize: '0.7rem', padding: '4px 8px', color: bubble.locked ? '#ffb432' : '#a0a0a0', borderColor: bubble.locked ? '#ffb432' : '' }}
                  >
                    {bubble.locked ? '🔒 Locked' : '🔓 Unlocked'}
                  </button>
                  {bubble.ocrStatus !== 'ok' && (
                    <button 
                      onClick={() => handleMarkReviewed(bubble.id)}
                      className="btn-ghost" 
                      style={{ fontSize: '0.7rem', padding: '4px 8px', color: '#00d4aa', borderColor: '#00d4aa' }}
                    >
                      Mark OK
                    </button>
                  )}
                  <button 
                    onClick={() => handleRemove(bubble.id)}
                    className="btn-ghost" 
                    style={{ fontSize: '0.7rem', padding: '4px 8px', color: '#ff4757', borderColor: '#ff4757' }}
                  >
                    Remove
                  </button>
                </div>

                <div style={{ marginTop: '12px', borderTop: '1px solid rgba(255,255,255,0.1)', paddingTop: '8px' }}>
                  <button 
                    onClick={() => toggleMetadata(bubble.id)}
                    className="btn-ghost" 
                    style={{ fontSize: '0.7rem', padding: '4px 8px', width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
                  >
                    <span>OCR Metadata</span>
                    <span>{expandedBubbles.has(bubble.id) ? '▲' : '▼'}</span>
                  </button>
                  
                  {expandedBubbles.has(bubble.id) && (
                    <div style={{ fontSize: '0.7rem', color: '#ccc', marginTop: '8px', padding: '8px', background: 'rgba(0,0,0,0.3)', borderRadius: '4px', fontFamily: 'monospace' }}>
                      <div style={{ marginBottom: '4px' }}><strong>Type:</strong> {bubble.type || 'N/A'}</div>
                      <div style={{ marginBottom: '4px' }}><strong>Direction:</strong> {bubble.reading_direction || 'N/A'}</div>
                      <div style={{ marginBottom: '4px' }}><strong>Alignment:</strong> {bubble.text_alignment || 'N/A'}</div>
                      <div style={{ marginBottom: '4px' }}><strong>Preview:</strong> {bubble.preview || 'N/A'}</div>
                      <div style={{ marginBottom: '4px' }}>
                        <strong>BBox:</strong> 
                        {bubble.bbox ? ` x0: ${bubble.bbox.x0}, y0: ${bubble.bbox.y0}, x1: ${bubble.bbox.x1}, y1: ${bubble.bbox.y1}` : ' N/A'}
                      </div>
                      <div style={{ marginBottom: '4px' }}>
                        <strong>Text BBox:</strong> 
                        {bubble.text_bbox ? ` x0: ${bubble.text_bbox.x0}, y0: ${bubble.text_bbox.y0}, x1: ${bubble.text_bbox.x1}, y1: ${bubble.text_bbox.y1}` : ' N/A'}
                      </div>
                      <div>
                        <strong>Text Lines:</strong>
                        <ul style={{ margin: '4px 0 0 16px', padding: 0 }}>
                          {bubble.text_lines?.length ? bubble.text_lines.map((line, i) => (
                            <li key={i}>"{line}"</li>
                          )) : <li>N/A</li>}
                        </ul>
                      </div>
                    </div>
                  )}
                  
                  {bubble.type === 'sfx' && (
                    <SFXStylePanel bubble={bubble} />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
