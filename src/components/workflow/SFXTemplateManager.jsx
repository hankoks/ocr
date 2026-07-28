import React, { useState } from 'react';
import useStore from '../../store.js';

export default function SFXTemplateManager({ bubble }) {
  const { sfxPresets, addSfxPreset, updateSfxPreset, removeSfxPreset, updateBubble } = useStore();
  const [isEditing, setIsEditing] = useState(false);
  const [newPresetName, setNewPresetName] = useState('');

  const handleApply = (preset) => {
    const ps = preset.style;
    const {
      fontFamily, fontSize, fontWeight, fontStyle, letterSpacing, lineHeight, fillColor, color, rotation, opacity,
      ...sfxOnly
    } = ps;

    updateBubble(bubble.id, {
      fontFamily: ps.fontFamily,
      fontSize: ps.fontSize,
      fontWeight: ps.fontWeight,
      fontStyle: ps.fontStyle,
      letterSpacing: ps.letterSpacing,
      lineHeight: ps.lineHeight,
      color: ps.fillColor,
      rotation: ps.rotation,
      opacity: ps.opacity,
      sfxStyle: JSON.parse(JSON.stringify(sfxOnly)) // deep copy to avoid reference sharing
    });
  };

  const handleSaveCurrent = () => {
    if (!newPresetName.trim()) return;
    
    // Clean up any duplicated typography properties from sfxStyle
    const {
      fontFamily, fontSize, fontWeight, fontStyle, letterSpacing, lineHeight, fillColor, color, rotation, opacity,
      ...cleanSfxStyle
    } = bubble.sfxStyle || {};

    const currentStyle = {
      fontFamily: bubble.fontFamily,
      fontSize: bubble.fontSize,
      fontWeight: bubble.fontWeight,
      fontStyle: bubble.fontStyle,
      letterSpacing: bubble.letterSpacing,
      lineHeight: bubble.lineHeight,
      fillColor: bubble.color,
      rotation: bubble.rotation,
      opacity: bubble.opacity,
      ...cleanSfxStyle
    };
    addSfxPreset({ name: newPresetName.trim(), style: currentStyle });
    setNewPresetName('');
    setIsEditing(false);
  };

  const handleExport = () => {
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(sfxPresets.filter(p => p.isCustom)));
    const downloadAnchorNode = document.createElement('a');
    downloadAnchorNode.setAttribute("href", dataStr);
    downloadAnchorNode.setAttribute("download", "sfx_templates.json");
    document.body.appendChild(downloadAnchorNode);
    downloadAnchorNode.click();
    downloadAnchorNode.remove();
  };

  const handleImport = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const imported = JSON.parse(event.target.result);
        if (Array.isArray(imported)) {
          useStore.getState().importSfxPresets(imported);
        }
      } catch (err) {
        alert('Invalid JSON file');
      }
    };
    reader.readAsText(file);
    e.target.value = null; // reset
  };

  return (
    <div style={{ marginTop: '16px', background: 'rgba(0,0,0,0.2)', padding: '12px', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.05)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
        <h4 style={{ margin: 0, color: '#00d4aa', fontSize: '12px', textTransform: 'uppercase', letterSpacing: '1px' }}>SFX Templates</h4>
        <div style={{ display: 'flex', gap: '4px' }}>
          <button 
            onClick={handleExport}
            style={{ background: 'transparent', border: '1px solid #777', color: '#ccc', padding: '2px 6px', borderRadius: '4px', fontSize: '10px', cursor: 'pointer' }}
            title="Export Custom Templates"
          >
            Export
          </button>
          <label 
            style={{ background: 'transparent', border: '1px solid #777', color: '#ccc', padding: '2px 6px', borderRadius: '4px', fontSize: '10px', cursor: 'pointer', display: 'inline-block' }}
            title="Import Templates"
          >
            Import
            <input type="file" accept=".json" style={{ display: 'none' }} onChange={handleImport} />
          </label>
          <button 
            onClick={() => setIsEditing(!isEditing)}
            style={{ background: 'transparent', border: '1px solid #00d4aa', color: '#00d4aa', padding: '2px 6px', borderRadius: '4px', fontSize: '10px', cursor: 'pointer' }}
          >
            {isEditing ? 'Cancel' : '+ New'}
          </button>
        </div>
      </div>

      {isEditing && (
        <div style={{ display: 'flex', gap: '8px', marginBottom: '12px' }}>
          <input 
            type="text" 
            placeholder="Template Name..." 
            value={newPresetName}
            onChange={e => setNewPresetName(e.target.value)}
            style={{ flex: 1, background: '#111', color: '#fff', border: '1px solid #444', borderRadius: '4px', padding: '4px 8px', fontSize: '12px' }}
          />
          <button 
            onClick={handleSaveCurrent}
            style={{ background: '#00d4aa', color: '#000', border: 'none', padding: '4px 12px', borderRadius: '4px', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer' }}
          >
            Save Style
          </button>
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(110px, 1fr))', gap: '8px', maxHeight: '300px', overflowY: 'auto', paddingRight: '4px' }}>
        {sfxPresets.map(preset => (
          <div 
            key={preset.id} 
            style={{ 
              background: '#222', 
              border: '1px solid #444', 
              borderRadius: '6px', 
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column'
            }}
          >
            <div 
              onClick={() => handleApply(preset)}
              style={{ 
                height: '40px', 
                background: preset.style.fillType === 'gradient' && preset.style.gradientColors?.length > 0 
                  ? `linear-gradient(${preset.style.gradientDirection === 'horizontal' ? 'to right' : 'to bottom'}, ${preset.style.gradientColors.join(', ')})`
                  : preset.style.fillColor || '#444',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: preset.style.fillType === 'gradient' ? '#fff' : '#fff',
                fontSize: '12px',
                fontFamily: preset.style.fontFamily,
                fontStyle: preset.style.fontStyle,
                fontWeight: preset.style.fontWeight,
                textShadow: '0px 0px 4px rgba(0,0,0,0.8), 0px 0px 8px rgba(0,0,0,0.8)'
              }}
              title="Apply Template"
            >
              SFX
            </div>
            <div style={{ padding: '4px 6px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#1a1a1a' }}>
              <span style={{ fontSize: '10px', color: '#ccc', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={preset.name}>
                {preset.name}
              </span>
              {preset.isCustom && (
                <button 
                  onClick={() => removeSfxPreset(preset.id)}
                  style={{ background: 'transparent', border: 'none', color: '#ff4444', cursor: 'pointer', padding: '0 2px', fontSize: '12px' }}
                  title="Delete Template"
                >
                  ×
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
