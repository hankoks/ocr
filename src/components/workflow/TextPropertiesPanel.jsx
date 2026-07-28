import React from 'react';
import useStore from '../../store.js';
import SFXTemplateManager from './SFXTemplateManager.jsx';
import SFXEditorPanel from './sfx-editor/SFXEditorPanel.jsx';

export default function TextPropertiesPanel() {
  const selectedBubbleId = useStore(state => state.selectedBubbleId);
  const bubble = useStore(state => state.bubbles.find(b => b.id === selectedBubbleId));
  const updateBubble = useStore(state => state.updateBubble);
  const sfxFonts = useStore(state => state.sfxFonts) || [];

  if (!selectedBubbleId || !bubble) {
    return (
      <div style={{ padding: '24px', color: '#666', textAlign: 'center', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        Select a bubble to edit its properties.
      </div>
    );
  }

  const handleReset = () => {
    updateBubble(bubble.id, {
      fontFamily: null,
      fontSize: null,
      textAlign: null,
      verticalAlign: null,
      fontWeight: null,
      fontStyle: null,
      textDecoration: null,
      letterSpacing: null,
      lineHeight: null,
      paddingTop: null,
      paddingBottom: null,
      paddingLeft: null,
      paddingRight: null,
      color: null,
      strokeColor: null,
      strokeWidth: null,
      opacity: null,
      rotation: null
    });
  };

  const btnStyle = (active) => ({
    flex: 1, 
    background: active ? '#7857ff' : '#222', 
    color: active ? '#fff' : '#aaa', 
    border: '1px solid #444', 
    borderRadius: '4px', 
    padding: '4px', 
    cursor: 'pointer',
    fontSize: '12px'
  });

  return (
    <div style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '20px', height: '100%', overflowY: 'auto' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingBottom: '12px', borderBottom: '1px solid #333' }}>
        <h3 style={{ margin: 0, color: 'var(--accent-primary)', fontSize: '1.1rem' }}>
          Bubble Inspector
        </h3>
        <button onClick={handleReset} style={{ background: 'transparent', border: '1px solid #444', color: '#aaa', borderRadius: '4px', fontSize: '11px', padding: '4px 8px', cursor: 'pointer' }}>
          Reset
        </button>
      </div>
      
      {/* SECTION: TEXT */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <h4 style={{ margin: 0, color: '#ccc', fontSize: '12px', textTransform: 'uppercase', letterSpacing: '1px' }}>Text</h4>
        
        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <label style={{ fontSize: '11px', color: '#777', fontWeight: 'bold' }}>Original OCR</label>
          <textarea
            value={bubble.originalText || ''}
            onChange={(e) => updateBubble(bubble.id, { originalText: e.target.value })}
            style={{ width: '100%', minHeight: '60px', resize: 'vertical', background: 'rgba(0,0,0,0.4)', color: '#ccc', border: '1px solid #444', padding: '6px', borderRadius: '4px', fontSize: '12px' }}
          />
        </div>
        
        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <label style={{ fontSize: '11px', color: '#00d4aa', fontWeight: 'bold' }}>Translation</label>
          <textarea
            value={bubble.translatedText || ''}
            onChange={(e) => updateBubble(bubble.id, { translatedText: e.target.value, translationManuallyEdited: true })}
            style={{ width: '100%', minHeight: '80px', resize: 'vertical', background: 'rgba(0,212,170,0.05)', color: '#00d4aa', border: '1px solid rgba(0,212,170,0.2)', padding: '6px', borderRadius: '4px', fontSize: '13px' }}
          />
        </div>
      </div>

      {/* SECTION: TYPOGRAPHY */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', paddingTop: '16px', borderTop: '1px solid #333' }}>
        <h4 style={{ margin: 0, color: '#ccc', fontSize: '12px', textTransform: 'uppercase', letterSpacing: '1px' }}>Typography</h4>
        
        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <label style={{ fontSize: '11px', color: '#aaa' }}>Font Family</label>
          <select 
            value={bubble.fontFamily || 'Comic Sans MS'} 
            onChange={(e) => updateBubble(bubble.id, { fontFamily: e.target.value })}
            style={{ background: '#222', color: '#fff', border: '1px solid #444', borderRadius: '4px', fontSize: '12px', padding: '6px' }}
          >
            <option value="Comic Sans MS">Comic Sans MS</option>
            <option value="Arial">Arial</option>
            <option value="Arial Black">Arial Black</option>
            <option value="Impact">Impact</option>
            <option value="Courier New">Courier New</option>
            <option value="Georgia">Georgia</option>
            <option value="Verdana">Verdana</option>
            {Array.from(new Set(sfxFonts?.map(font => font.name))).map(name => (
              <option key={name} value={name}>{name}</option>
            ))}
          </select>
        </div>

        <div style={{ display: 'flex', gap: '8px' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', flex: 1 }}>
            <label style={{ fontSize: '11px', color: '#aaa' }}>Size (px)</label>
            <input 
              type="number" 
              value={bubble.fontSize || 30} 
              onChange={(e) => updateBubble(bubble.id, { fontSize: parseInt(e.target.value) || 30 })}
              style={{ background: '#222', color: '#fff', border: '1px solid #444', borderRadius: '4px', fontSize: '12px', padding: '6px', width: '100%', boxSizing: 'border-box' }}
            />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', flex: 1 }}>
            <label style={{ fontSize: '11px', color: '#aaa' }}>Line Height</label>
            <input 
              type="number" step="0.1"
              value={bubble.lineHeight || ''} 
              placeholder="normal"
              onChange={(e) => updateBubble(bubble.id, { lineHeight: parseFloat(e.target.value) || null })}
              style={{ background: '#222', color: '#fff', border: '1px solid #444', borderRadius: '4px', fontSize: '12px', padding: '6px', width: '100%', boxSizing: 'border-box' }}
            />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', flex: 1 }}>
            <label style={{ fontSize: '11px', color: '#aaa' }}>Letter Spacing</label>
            <input 
              type="number" step="0.5"
              value={bubble.letterSpacing || 0} 
              onChange={(e) => updateBubble(bubble.id, { letterSpacing: parseFloat(e.target.value) || 0 })}
              style={{ background: '#222', color: '#fff', border: '1px solid #444', borderRadius: '4px', fontSize: '12px', padding: '6px', width: '100%', boxSizing: 'border-box' }}
            />
          </div>
        </div>

        {bubble.type === 'sfx' && (
          <SFXTemplateManager bubble={bubble} />
        )}

        {bubble.type === 'sfx' && (
          <SFXEditorPanel bubble={bubble} />
        )}

        <div style={{ display: 'flex', gap: '8px' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', flex: 1 }}>
            <label style={{ fontSize: '11px', color: '#aaa' }}>Style</label>
            <div style={{ display: 'flex', gap: '4px' }}>
              <button onClick={() => updateBubble(bubble.id, { fontWeight: bubble.fontWeight === 'bold' ? 'normal' : 'bold' })} style={btnStyle(bubble.fontWeight === 'bold')}>B</button>
              <button onClick={() => updateBubble(bubble.id, { fontStyle: bubble.fontStyle === 'italic' ? 'normal' : 'italic' })} style={btnStyle(bubble.fontStyle === 'italic')}>I</button>
              <button onClick={() => updateBubble(bubble.id, { textDecoration: bubble.textDecoration === 'underline' ? 'none' : 'underline' })} style={btnStyle(bubble.textDecoration === 'underline')}>U</button>
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', flex: 1 }}>
            <label style={{ fontSize: '11px', color: '#aaa' }}>Align</label>
            <div style={{ display: 'flex', gap: '4px' }}>
              <button onClick={() => updateBubble(bubble.id, { textAlign: 'left' })} style={btnStyle(bubble.textAlign === 'left')}>L</button>
              <button onClick={() => updateBubble(bubble.id, { textAlign: 'center' })} style={btnStyle(!bubble.textAlign || bubble.textAlign === 'center')}>C</button>
              <button onClick={() => updateBubble(bubble.id, { textAlign: 'right' })} style={btnStyle(bubble.textAlign === 'right')}>R</button>
            </div>
          </div>
        </div>
      </div>

      {/* SECTION: LAYOUT */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', paddingTop: '16px', borderTop: '1px solid #333' }}>
        <h4 style={{ margin: 0, color: '#ccc', fontSize: '12px', textTransform: 'uppercase', letterSpacing: '1px' }}>Layout</h4>
        
        <div style={{ display: 'flex', gap: '8px' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', flex: 1 }}>
            <label style={{ fontSize: '11px', color: '#aaa' }}>Vertical Align</label>
            <select 
              value={bubble.verticalAlign || 'center'} 
              onChange={(e) => updateBubble(bubble.id, { verticalAlign: e.target.value })}
              style={{ background: '#222', color: '#fff', border: '1px solid #444', borderRadius: '4px', fontSize: '12px', padding: '6px' }}
            >
              <option value="top">Top</option>
              <option value="center">Center</option>
              <option value="bottom">Bottom</option>
            </select>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', flex: 1 }}>
            <label style={{ fontSize: '11px', color: '#aaa' }}>Rotation (°)</label>
            <input 
              type="number" 
              value={bubble.rotation || 0} 
              onChange={(e) => updateBubble(bubble.id, { rotation: parseFloat(e.target.value) || 0 })}
              style={{ background: '#222', color: '#fff', border: '1px solid #444', borderRadius: '4px', fontSize: '12px', padding: '6px', width: '100%', boxSizing: 'border-box' }}
            />
          </div>
        </div>

        <div>
          <label style={{ fontSize: '11px', color: '#aaa', display: 'block', marginBottom: '4px' }}>Padding (T, R, B, L)</label>
          <div style={{ display: 'flex', gap: '4px' }}>
            <input type="number" value={bubble.paddingTop !== undefined ? bubble.paddingTop : 4} onChange={(e) => updateBubble(bubble.id, { paddingTop: parseInt(e.target.value) || 0 })} style={{ background: '#222', color: '#fff', border: '1px solid #444', borderRadius: '4px', fontSize: '12px', padding: '4px', width: '25%', boxSizing: 'border-box' }} title="Top" />
            <input type="number" value={bubble.paddingRight !== undefined ? bubble.paddingRight : 4} onChange={(e) => updateBubble(bubble.id, { paddingRight: parseInt(e.target.value) || 0 })} style={{ background: '#222', color: '#fff', border: '1px solid #444', borderRadius: '4px', fontSize: '12px', padding: '4px', width: '25%', boxSizing: 'border-box' }} title="Right" />
            <input type="number" value={bubble.paddingBottom !== undefined ? bubble.paddingBottom : 4} onChange={(e) => updateBubble(bubble.id, { paddingBottom: parseInt(e.target.value) || 0 })} style={{ background: '#222', color: '#fff', border: '1px solid #444', borderRadius: '4px', fontSize: '12px', padding: '4px', width: '25%', boxSizing: 'border-box' }} title="Bottom" />
            <input type="number" value={bubble.paddingLeft !== undefined ? bubble.paddingLeft : 4} onChange={(e) => updateBubble(bubble.id, { paddingLeft: parseInt(e.target.value) || 0 })} style={{ background: '#222', color: '#fff', border: '1px solid #444', borderRadius: '4px', fontSize: '12px', padding: '4px', width: '25%', boxSizing: 'border-box' }} title="Left" />
          </div>
        </div>
      </div>

      {/* SECTION: APPEARANCE */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', paddingTop: '16px', borderTop: '1px solid #333' }}>
        <h4 style={{ margin: 0, color: '#ccc', fontSize: '12px', textTransform: 'uppercase', letterSpacing: '1px' }}>Appearance</h4>

        <div style={{ display: 'flex', gap: '16px' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', flex: 1 }}>
            <label style={{ fontSize: '11px', color: '#aaa' }}>Text Color</label>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <input 
                type="color" 
                value={bubble.color || '#000000'} 
                onChange={(e) => updateBubble(bubble.id, { color: e.target.value })}
                style={{ width: '40px', height: '40px', padding: '0', border: '1px solid #444', borderRadius: '4px', background: 'transparent', cursor: 'pointer' }}
              />
              <span style={{ fontSize: '12px', color: '#888', textTransform: 'uppercase' }}>{bubble.color || '#000000'}</span>
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', flex: 1 }}>
            <label style={{ fontSize: '11px', color: '#aaa' }}>Opacity (%)</label>
            <input 
              type="number" min="0" max="100"
              value={bubble.opacity !== undefined ? Math.round(bubble.opacity * 100) : 100} 
              onChange={(e) => {
                const val = parseInt(e.target.value);
                if (!isNaN(val)) updateBubble(bubble.id, { opacity: Math.max(0, Math.min(100, val)) / 100 });
              }}
              style={{ background: '#222', color: '#fff', border: '1px solid #444', borderRadius: '4px', fontSize: '12px', padding: '6px', height: '40px', boxSizing: 'border-box' }}
            />
          </div>
        </div>

        <div style={{ display: 'flex', gap: '16px' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', flex: 1 }}>
            <label style={{ fontSize: '11px', color: '#aaa' }}>Stroke Color</label>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <input 
                type="color" 
                value={bubble.strokeColor || '#ffffff'} 
                onChange={(e) => updateBubble(bubble.id, { strokeColor: e.target.value })}
                style={{ width: '40px', height: '40px', padding: '0', border: '1px solid #444', borderRadius: '4px', background: 'transparent', cursor: 'pointer' }}
              />
              <span style={{ fontSize: '12px', color: '#888', textTransform: 'uppercase' }}>{bubble.strokeColor || '#ffffff'}</span>
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', flex: 1 }}>
            <label style={{ fontSize: '11px', color: '#aaa' }}>Stroke Width</label>
            <input 
              type="number" min="0"
              value={bubble.strokeWidth || 0} 
              onChange={(e) => updateBubble(bubble.id, { strokeWidth: parseFloat(e.target.value) || 0 })}
              style={{ background: '#222', color: '#fff', border: '1px solid #444', borderRadius: '4px', fontSize: '12px', padding: '6px', height: '40px', boxSizing: 'border-box' }}
            />
          </div>
        </div>

        {/* Modern Toggle for Auto Fit */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '8px', background: '#222', padding: '10px 12px', borderRadius: '6px', border: '1px solid #333' }}>
          <span style={{ fontSize: '12px', color: '#ddd' }}>Auto Fit Text</span>
          <label style={{ position: 'relative', display: 'inline-block', width: '36px', height: '20px' }}>
            <input 
              type="checkbox" 
              checked={bubble.autoFitText !== false}
              onChange={(e) => updateBubble(bubble.id, { autoFitText: e.target.checked })}
              style={{ opacity: 0, width: 0, height: 0 }}
            />
            <span style={{
              position: 'absolute', cursor: 'pointer', top: 0, left: 0, right: 0, bottom: 0,
              backgroundColor: bubble.autoFitText !== false ? '#00d4aa' : '#555',
              transition: '.4s', borderRadius: '20px'
            }}>
              <span style={{
                position: 'absolute', content: '""', height: '14px', width: '14px', left: '3px', bottom: '3px',
                backgroundColor: 'white', transition: '.4s', borderRadius: '50%',
                transform: bubble.autoFitText !== false ? 'translateX(16px)' : 'translateX(0)'
              }}></span>
            </span>
          </label>
        </div>
      </div>

    </div>
  );
}
