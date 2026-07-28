import React, { useState, useEffect } from 'react';
import useStore from '../../../store.js';
import CollapsibleSection from './CollapsibleSection.jsx';
import { sfxGradientPalettes } from '../../../utils/sfxGradientPalettes.js';

// Reusable micro-components for inputs
const Field = ({ label, children }) => (
  <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', flex: 1 }}>
    <label style={{ fontSize: '10px', color: '#777' }}>{label}</label>
    {children}
  </div>
);

const Input = (props) => (
  <input 
    {...props} 
    style={{ background: '#222', color: '#fff', border: '1px solid #444', borderRadius: '4px', fontSize: '11px', padding: '4px', width: '100%', boxSizing: 'border-box', ...props.style }} 
  />
);

const Select = (props) => (
  <select 
    {...props} 
    style={{ background: '#222', color: '#fff', border: '1px solid #444', borderRadius: '4px', fontSize: '11px', padding: '4px', width: '100%', boxSizing: 'border-box', ...props.style }} 
  />
);

export default function SFXEditorPanel({ bubble }) {
  const updateBubble = useStore(state => state.updateBubble);
  const sfx = bubble.sfxStyle || {};

  const [searchTerm, setSearchTerm] = useState('');
  const [favorites, setFavorites] = useState([]);
  const [recent, setRecent] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [category, setCategory] = useState('All');
  const [hoveredId, setHoveredId] = useState(null);

  // Load persisted UI state on mount
  useEffect(() => {
    const fav = JSON.parse(localStorage.getItem('sfxGradientFavorites') || '[]');
    const rec = JSON.parse(localStorage.getItem('sfxGradientRecent') || '[]');
    const last = localStorage.getItem('sfxGradientLast');
    setFavorites(fav);
    setRecent(rec);
    if (last) {
      const pal = sfxGradientPalettes.find(p => p.id === last);
      if (pal) applyPalette(pal, true);
    }
  }, []);

  const updateSFX = (updates) => {
    updateBubble(bubble.id, { sfxStyle: { ...sfx, ...updates } });
  };

  const applyPalette = (palette, permanent = true) => {
    // Update fill (gradientStops) and outerGlow
    const update = {
      fill: {
        ...sfx.fill,
        type: 'linear',
        gradientStops: palette.stops,
        colors: [palette.stops[0].color, palette.stops[palette.stops.length - 1].color],
        opacity: 1
      },
      outerGlow: { ...sfx.outerGlow, color: palette.glowColor }
    };
    updateSFX(update);

    if (permanent) {
      // Persist selection
      setSelectedId(palette.id);
      localStorage.setItem('sfxGradientLast', palette.id);
      // Update recent list
      const newRecent = [palette.id, ...recent.filter(id => id !== palette.id)].slice(0, 10);
      setRecent(newRecent);
      localStorage.setItem('sfxGradientRecent', JSON.stringify(newRecent));
    }
  };

  const toggleFavorite = (paletteId) => {
    const isFav = favorites.includes(paletteId);
    const newFav = isFav ? favorites.filter(id => id !== paletteId) : [paletteId, ...favorites];
    setFavorites(newFav);
    localStorage.setItem('sfxGradientFavorites', JSON.stringify(newFav));
  };

  const randomPalette = () => {
    const random = sfxGradientPalettes[Math.floor(Math.random() * sfxGradientPalettes.length)];
    applyPalette(random, true);
  };

  // Determine which palettes to display based on category and search
  const baseList = sfxGradientPalettes.filter(p => p.name.toLowerCase().includes(searchTerm.toLowerCase()));
  const displayedPalettes = (() => {
    if (category === 'Favorites') return favorites.map(id => sfxGradientPalettes.find(p => p.id === id)).filter(Boolean);
    if (category === 'Recent') return recent.map(id => sfxGradientPalettes.find(p => p.id === id)).filter(Boolean);
    if (category === 'All') return baseList;
    // Category match on palette.category string (e.g., "🔥 Fire")
    return baseList.filter(p => p.category && p.category.includes(category));
  })();

  // Sort within displayed list (favorites first, then alphabetical)
  const sortedPalettes = [...displayedPalettes].sort((a, b) => {
    const aFav = favorites.includes(a.id);
    const bFav = favorites.includes(b.id);
    if (aFav && !bFav) return -1;
    if (!aFav && bFav) return 1;
    return a.name.localeCompare(b.name);
  });

  const updateSubfield = (field, subfield, value) => {
    const current = sfx[field] || {};
    updateSFX({ [field]: { ...current, [subfield]: value } });
  };

  return (
    <div style={{ marginTop: '16px', display: 'flex', flexDirection: 'column' }}>
      
      <CollapsibleSection title="Fill">
        <div style={{ display: 'flex', gap: '8px' }}>
          <Field label="Type">
            <Select value={sfx.fill?.type || 'solid'} onChange={e => updateSubfield('fill', 'type', e.target.value)}>
              <option value="solid">Solid</option>
              <option value="linear">Linear Gradient</option>
              <option value="radial">Radial Gradient</option>
            </Select>
          </Field>
          <Field label="Opacity">
             <Input type="number" step="0.1" min="0" max="1" value={sfx.fill?.opacity ?? 1} onChange={e => updateSubfield('fill', 'opacity', parseFloat(e.target.value))} />
          </Field>
        </div>
        {/* Simple color inputs for now - real gradients need a color stop editor */}
        <div style={{ display: 'flex', gap: '8px' }}>
           <Field label="Color 1">
             <Input type="color" value={sfx.fill?.colors?.[0] || '#ffffff'} onChange={e => {
                const newColors = [...(sfx.fill?.colors || ['#ffffff', '#000000'])];
                newColors[0] = e.target.value;
                updateSubfield('fill', 'colors', newColors);
             }} />
           </Field>
           {sfx.fill?.type !== 'solid' && (
             <Field label="Color 2">
               <Input type="color" value={sfx.fill?.colors?.[1] || '#000000'} onChange={e => {
                  const newColors = [...(sfx.fill?.colors || ['#ffffff', '#000000'])];
                  newColors[1] = e.target.value;
                  updateSubfield('fill', 'colors', newColors);
               }} />
             </Field>
           )}
        </div>
      </CollapsibleSection>

      {/* Gradient Palette Library */}
      <CollapsibleSection title="Gradient Palettes">
        {/* Category selector */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '8px', alignItems: 'center' }}>
        {['Favorites','Recent','All','🔥 Fire','❄ Ice','⚡ Energy','🩸 Horror','✨ Metallic','🌈 Colorful','🎨 Comic'].map(cat => (
          <button
            key={cat}
            onClick={() => setCategory(cat)}
            style={{
              padding: '4px 8px',
              borderRadius: '4px',
              border: category === cat ? '2px solid #00ffcc' : '1px solid #555',
              background: category === cat ? '#222' : '#111',
              color: '#fff',
              cursor: 'pointer',
              transition: 'background 0.2s, border 0.2s'
            }}
          >{cat}</button>
        ))}
        <Input
          placeholder="Search palettes..."
          value={searchTerm}
          onChange={e => setSearchTerm(e.target.value)}
          style={{ flex: 1, marginLeft: '8px' }}
        />
        <button onClick={randomPalette} style={{ background: '#444', color: '#fff', border: 'none', padding: '4px 8px', borderRadius: '4px' }}>🎲</button>
      </div>
        {/* Favorites and Recent sections */}
        {/* Favorites strip – shown only when category is "Favorites" */}
        {category === 'Favorites' && favorites.length > 0 && (
          <div style={{ marginBottom: '8px' }}>
            <strong>Favorites:</strong>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '4px' }}>
              {favorites.map(id => {
                const pal = sfxGradientPalettes.find(p => p.id === id);
                if (!pal) return null;
                return (
                  <div key={pal.id} style={{ cursor: 'pointer' }} onClick={() => applyPalette(pal, true)}>
                    <div style={{ width: '60px', height: '30px', background: `linear-gradient(to right, ${pal.stops.map(s=>s.color).join(', ')})`, border: '1px solid #555' }} />
                    <div style={{ fontSize: '10px', textAlign: 'center' }}>{pal.name}</div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
        {/* Recent strip – shown only when category is "Recent" */}
        {category === 'Recent' && recent.length > 0 && (
          <div style={{ marginBottom: '8px' }}>
            <strong>Recent:</strong>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '4px' }}>
              {recent.map(id => {
                const pal = sfxGradientPalettes.find(p => p.id === id);
                if (!pal) return null;
                return (
                  <div key={pal.id} style={{ cursor: 'pointer' }} onClick={() => applyPalette(pal, true)}>
                    <div style={{ width: '60px', height: '30px', background: `linear-gradient(to right, ${pal.stops.map(s=>s.color).join(', ')})`, border: '1px solid #555' }} />
                    <div style={{ fontSize: '10px', textAlign: 'center' }}>{pal.name}</div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
        {/* Palette Grid */}
        {/* Palette grid – premium card UI */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px' }}>
          {sortedPalettes.map(palette => {
            const isSelected = selectedId === palette.id;
            const isHovered = hoveredId === palette.id;
            const cardStyle = {
              width: '80px',
              height: '100px',
              background: `linear-gradient(to right, ${palette.stops.map(s=>s.color).join(', ')})`,
              borderRadius: '8px',
              border: isSelected ? '2px solid #00ffcc' : '1px solid #555',
              boxShadow: isHovered ? '0 4px 12px rgba(0,0,0,0.6)' : '0 2px 6px rgba(0,0,0,0.4)',
              position: 'relative',
              cursor: 'pointer',
              transition: 'transform 0.2s, box-shadow 0.2s, border 0.2s',
              transform: isHovered ? 'translateY(-2px)' : 'none',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              padding: '4px'
            };
            return (
              <div key={palette.id} style={cardStyle}
                onClick={() => applyPalette(palette, true)}
                onMouseEnter={() => { setHoveredId(palette.id); applyPalette(palette, false); }}
                onMouseLeave={() => { setHoveredId(null); if (selectedId) { const sel = sfxGradientPalettes.find(p => p.id === selectedId); if (sel) applyPalette(sel, true); } else { /* restore default */ } }}
              >
                <span
                  onClick={e => { e.stopPropagation(); toggleFavorite(palette.id); }}
                  style={{ position: 'absolute', top: '4px', right: '4px', fontSize: '14px', userSelect: 'none' }}
                >{favorites.includes(palette.id) ? '⭐' : '☆'}</span>
                <div style={{ fontSize: '10px', color: '#fff', textAlign: 'center' }}>{palette.name}</div>
                <div style={{ fontSize: '9px', color: '#ccc', textAlign: 'center' }}>{palette.category}</div>
              </div>
            );
          })}
        </div>
      </CollapsibleSection>

      <CollapsibleSection title="Extrude (3D)">
        <div style={{ display: 'flex', gap: '8px' }}>
          <Field label="Depth">
            <Input type="number" value={sfx.extrude?.depth || 0} onChange={e => updateSubfield('extrude', 'depth', parseInt(e.target.value) || 0)} />
          </Field>
          <Field label="Angle">
            <Input type="number" value={sfx.extrude?.angle || 45} onChange={e => updateSubfield('extrude', 'angle', parseInt(e.target.value) || 0)} />
          </Field>
          <Field label="Color">
            <Input type="color" value={sfx.extrude?.color || '#000000'} onChange={e => updateSubfield('extrude', 'color', e.target.value)} />
          </Field>
        </div>
      </CollapsibleSection>

      <CollapsibleSection title="Transform">
        <div style={{ display: 'flex', gap: '8px' }}>
          <Field label="Scale X">
             <Input type="number" step="0.1" value={sfx.transform?.scaleX ?? 1} onChange={e => updateSubfield('transform', 'scaleX', parseFloat(e.target.value))} />
          </Field>
          <Field label="Scale Y">
             <Input type="number" step="0.1" value={sfx.transform?.scaleY ?? 1} onChange={e => updateSubfield('transform', 'scaleY', parseFloat(e.target.value))} />
          </Field>
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          <Field label="Skew X">
             <Input type="number" value={sfx.transform?.skewX ?? 0} onChange={e => updateSubfield('transform', 'skewX', parseFloat(e.target.value))} />
          </Field>
          <Field label="Skew Y">
             <Input type="number" value={sfx.transform?.skewY ?? 0} onChange={e => updateSubfield('transform', 'skewY', parseFloat(e.target.value))} />
          </Field>
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          <Field label="Rotation">
             <Input type="number" value={sfx.transform?.rotation ?? 0} onChange={e => updateSubfield('transform', 'rotation', parseFloat(e.target.value))} />
          </Field>
          <Field label="Perspective">
             <Input type="number" value={sfx.transform?.perspective ?? 0} onChange={e => updateSubfield('transform', 'perspective', parseFloat(e.target.value))} />
          </Field>
        </div>
      </CollapsibleSection>

      <CollapsibleSection title="Warp (Deformation)">
        <div style={{ display: 'flex', gap: '8px' }}>
          <Field label="Warp Type">
            <Select value={sfx.warp?.type || 'none'} onChange={e => updateSubfield('warp', 'type', e.target.value)}>
              <option value="none">None</option>
              <option value="arc">Arc</option>
              <option value="bulge">Bulge</option>
              <option value="wave">Wave</option>
              <option value="twist">Twist</option>
              <option value="speed_pull">Speed Pull</option>
              <option value="impact_burst">Impact Burst</option>
            </Select>
          </Field>
          <Field label="Intensity">
             <Input type="number" step="0.1" value={sfx.warp?.intensity || 0} onChange={e => updateSubfield('warp', 'intensity', parseFloat(e.target.value) || 0)} />
          </Field>
        </div>
      </CollapsibleSection>

      <CollapsibleSection title="Typography (Jitter)">
        <div style={{ display: 'flex', gap: '8px' }}>
          <Field label="Rotation Jitter">
             <Input type="number" value={sfx.jitter?.rotation || 0} onChange={e => updateSubfield('jitter', 'rotation', parseInt(e.target.value) || 0)} title="Randomly rotates each character up to this amount (degrees)" />
          </Field>
          <Field label="Scale Jitter">
             <Input type="number" step="0.05" value={sfx.jitter?.scale || 0} onChange={e => updateSubfield('jitter', 'scale', parseFloat(e.target.value) || 0)} title="Randomly scales each character (e.g. 0.2 means +/- 20%)" />
          </Field>
          <Field label="Bounce (Y) Jitter">
             <Input type="number" value={sfx.jitter?.y || 0} onChange={e => updateSubfield('jitter', 'y', parseInt(e.target.value) || 0)} title="Randomly shifts characters up/down by this many pixels" />
          </Field>
        </div>
      </CollapsibleSection>

      <CollapsibleSection title="Outlines">
         <div style={{ fontSize: '11px', color: '#999', marginBottom: '8px' }}>Manage outlines in the JSON template (UI builder coming soon)</div>
      </CollapsibleSection>
      
      <CollapsibleSection title="Shadows & Glows">
         <div style={{ display: 'flex', gap: '8px' }}>
            <Field label="Outer Glow Blur">
               <Input type="number" value={sfx.outerGlow?.blur || 0} onChange={e => updateSubfield('outerGlow', 'blur', parseFloat(e.target.value))} />
            </Field>
            <Field label="Outer Glow Color">
               <Input type="color" value={sfx.outerGlow?.color || '#000000'} onChange={e => updateSubfield('outerGlow', 'color', e.target.value)} />
            </Field>
         </div>
         <div style={{ display: 'flex', gap: '8px', marginTop: '8px' }}>
            <Field label="Inner Glow Blur">
               <Input type="number" value={sfx.innerGlow?.blur || 0} onChange={e => updateSubfield('innerGlow', 'blur', parseFloat(e.target.value))} />
            </Field>
            <Field label="Inner Glow Color">
               <Input type="color" value={sfx.innerGlow?.color || '#ffffff'} onChange={e => updateSubfield('innerGlow', 'color', e.target.value)} />
            </Field>
         </div>
      </CollapsibleSection>

      <CollapsibleSection title="Bevel & Emboss">
        <div style={{ display: 'flex', gap: '8px' }}>
          <Field label="Depth">
             <Input type="number" value={sfx.bevel?.depth || 0} onChange={e => updateSubfield('bevel', 'depth', parseFloat(e.target.value))} />
          </Field>
          <Field label="Blur">
             <Input type="number" value={sfx.bevel?.blur || 0} onChange={e => updateSubfield('bevel', 'blur', parseFloat(e.target.value))} />
          </Field>
        </div>
      </CollapsibleSection>

      <CollapsibleSection title="Warp">
        <div style={{ display: 'flex', gap: '8px' }}>
          <Field label="Type">
            <Select value={sfx.warp?.type || 'none'} onChange={e => updateSubfield('warp', 'type', e.target.value)}>
              <option value="none">None</option>
              <option value="wave">Wave</option>
              <option value="flag">Flag</option>
              <option value="bulge">Bulge</option>
            </Select>
          </Field>
          <Field label="Intensity">
             <Input type="number" step="0.01" value={sfx.warp?.intensity || 0} onChange={e => updateSubfield('warp', 'intensity', parseFloat(e.target.value))} />
          </Field>
        </div>
      </CollapsibleSection>
      
      <CollapsibleSection title="Texture">
        <div style={{ display: 'flex', gap: '8px' }}>
          <Field label="Type">
            <Select value={sfx.texture?.type || 'none'} onChange={e => updateSubfield('texture', 'type', e.target.value)}>
              <option value="none">None</option>
              <option value="noise">Noise</option>
            </Select>
          </Field>
          <Field label="Opacity">
             <Input type="number" step="0.1" value={sfx.texture?.opacity || 0.2} onChange={e => updateSubfield('texture', 'opacity', parseFloat(e.target.value))} />
          </Field>
        </div>
      </CollapsibleSection>

    </div>
  );
}
