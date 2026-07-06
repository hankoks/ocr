import React, { useState, useEffect } from 'react';
import useStore from '../../store.js';

export default function SFXStylePanel({ bubble }) {
  const { updateBubble, sfxFonts, sfxPresets, addSfxPreset } = useStore();

  const [presetName, setPresetName] = useState('');

  // Default styles if not set
  const style = bubble.sfxStyle || {
    fontFamily: '',
    fontSize: 24,
    fontWeight: 'normal',
    letterSpacing: 0,
    lineHeight: 1.2,
    textColor: '#ff0000',
    strokeColor: '#000000',
    strokeWidth: 2,
    shadowColor: '#000000',
    shadowBlur: 0,
    shadowOffsetX: 2,
    shadowOffsetY: 2,
    rotation: 0,
    opacity: 1
  };

  // User requested logs
  useEffect(() => {
  }, [sfxFonts]);

  const handleChange = (key, value) => {
    updateBubble(bubble.id, {
      sfxStyle: {
        ...style,
        [key]: value
      }
    });
  };

  const handleSavePreset = () => {
    if (!presetName.trim()) return;
    addSfxPreset({ name: presetName, style: { ...style } });
    setPresetName('');
  };

  const handleApplyPreset = (preset) => {
    updateBubble(bubble.id, { sfxStyle: { ...preset.style } });
  };

  return (
    <div style={{ padding: '12px', background: 'rgba(0,0,0,0.4)', borderRadius: '8px', marginTop: '12px', border: '1px solid rgba(255,255,255,0.1)' }}>
      <h4 style={{ margin: '0 0 12px 0', fontSize: '0.85rem', color: 'var(--accent-primary)' }}>SFX Styling System</h4>
      
      {/* PRESETS */}
      <div style={{ marginBottom: '12px', paddingBottom: '12px', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '8px' }}>
          {sfxPresets.map(preset => (
            <button key={preset.name} className="btn-ghost" style={{ fontSize: '0.7rem', padding: '4px 8px' }} onClick={() => handleApplyPreset(preset)}>
              {preset.name}
            </button>
          ))}
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          <input 
            type="text" 
            value={presetName} 
            onChange={e => setPresetName(e.target.value)} 
            placeholder="Preset Name" 
            style={{ flex: 1, fontSize: '0.7rem', padding: '4px 8px', background: 'rgba(0,0,0,0.5)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', borderRadius: '4px' }}
          />
          <button className="btn-ghost" onClick={handleSavePreset} style={{ fontSize: '0.7rem', padding: '4px 8px', color: '#00d4aa', borderColor: '#00d4aa' }}>Save Preset</button>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
        
        {/* FONT */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <label style={{ fontSize: '0.7rem', color: '#ccc' }}>Font Family</label>
          <select 
            value={style.fontFamily} 
            onChange={(e) => handleChange('fontFamily', e.target.value)}
            style={{ fontSize: '0.75rem', padding: '4px', background: 'rgba(0,0,0,0.5)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', borderRadius: '4px' }}
          >
            <option value="">Default (Inherit)</option>
            {sfxFonts.map(f => (
              <option key={f.name} value={f.name} style={{ fontFamily: f.name }}>{f.name}</option>
            ))}
          </select>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <label style={{ fontSize: '0.7rem', color: '#ccc' }}>Font Weight</label>
          <select 
            value={style.fontWeight} 
            onChange={(e) => handleChange('fontWeight', e.target.value)}
            style={{ fontSize: '0.75rem', padding: '4px', background: 'rgba(0,0,0,0.5)', border: '1px solid rgba(255,255,255,0.1)', color: '#fff', borderRadius: '4px' }}
          >
            <option value="normal">Normal</option>
            <option value="bold">Bold</option>
            <option value="900">Black</option>
          </select>
        </div>

        {/* TYPOGRAPHY */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <label style={{ fontSize: '0.7rem', color: '#ccc' }}>Font Size: {style.fontSize}px</label>
          <input type="range" min="8" max="144" value={style.fontSize} onChange={(e) => handleChange('fontSize', parseInt(e.target.value))} />
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <label style={{ fontSize: '0.7rem', color: '#ccc' }}>Letter Spacing: {style.letterSpacing}px</label>
          <input type="range" min="-10" max="50" value={style.letterSpacing} onChange={(e) => handleChange('letterSpacing', parseInt(e.target.value))} />
        </div>

        {/* COLORS */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <label style={{ fontSize: '0.7rem', color: '#ccc' }}>Text Color</label>
          <input type="color" value={style.textColor} onChange={(e) => handleChange('textColor', e.target.value)} style={{ width: '100%', height: '24px', cursor: 'pointer' }} />
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <label style={{ fontSize: '0.7rem', color: '#ccc' }}>Stroke Color</label>
          <input type="color" value={style.strokeColor} onChange={(e) => handleChange('strokeColor', e.target.value)} style={{ width: '100%', height: '24px', cursor: 'pointer' }} />
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <label style={{ fontSize: '0.7rem', color: '#ccc' }}>Stroke Width: {style.strokeWidth}px</label>
          <input type="range" min="0" max="20" value={style.strokeWidth} onChange={(e) => handleChange('strokeWidth', parseInt(e.target.value))} />
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <label style={{ fontSize: '0.7rem', color: '#ccc' }}>Shadow Color</label>
          <input type="color" value={style.shadowColor} onChange={(e) => handleChange('shadowColor', e.target.value)} style={{ width: '100%', height: '24px', cursor: 'pointer' }} />
        </div>

        {/* EFFECTS */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <label style={{ fontSize: '0.7rem', color: '#ccc' }}>Shadow Offset: {style.shadowOffsetX},{style.shadowOffsetY}</label>
          <div style={{ display: 'flex', gap: '4px' }}>
            <input type="range" min="-50" max="50" value={style.shadowOffsetX} onChange={(e) => handleChange('shadowOffsetX', parseInt(e.target.value))} style={{ flex: 1 }} />
            <input type="range" min="-50" max="50" value={style.shadowOffsetY} onChange={(e) => handleChange('shadowOffsetY', parseInt(e.target.value))} style={{ flex: 1 }} />
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <label style={{ fontSize: '0.7rem', color: '#ccc' }}>Shadow Blur: {style.shadowBlur}px</label>
          <input type="range" min="0" max="50" value={style.shadowBlur} onChange={(e) => handleChange('shadowBlur', parseInt(e.target.value))} />
        </div>

        {/* TRANSFORMS */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <label style={{ fontSize: '0.7rem', color: '#ccc' }}>Rotation: {style.rotation}°</label>
          <input type="range" min="-180" max="180" value={style.rotation} onChange={(e) => handleChange('rotation', parseInt(e.target.value))} />
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <label style={{ fontSize: '0.7rem', color: '#ccc' }}>Opacity: {style.opacity}</label>
          <input type="range" min="0" max="1" step="0.05" value={style.opacity} onChange={(e) => handleChange('opacity', parseFloat(e.target.value))} />
        </div>

      </div>
    </div>
  );
}
