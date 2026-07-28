import React, { useMemo } from 'react';
import SFXLayerFill from './layers/SFXLayerFill.jsx';

import SFXLayerShadow from './layers/SFXLayerShadow.jsx';
import SFXLayerExtrude from './layers/SFXLayerExtrude.jsx';
import SFXLayerGlow from './layers/SFXLayerGlow.jsx';
import SFXLayerBevel from './layers/SFXLayerBevel.jsx';
import SFXLayerTexture from './layers/SFXLayerTexture.jsx';
import { getSvgUrl } from '../../utils/svgUtils.js';
import SFXWarp from './filters/SFXWarp.jsx';

const SFXRenderer = React.memo(({ id, style, textLines }) => {
  // Merge missing properties with defaults
  const sfx = useMemo(() => ({
    fontFamily: style.fontFamily || 'Arial',
    fontSize: style.fontSize || 24,
    fontWeight: style.fontWeight || 'normal',
    fontStyle: style.fontStyle || 'normal',
    letterSpacing: style.letterSpacing || 0,
    lineHeight: style.lineHeight || 1.2,
    opacity: style.opacity ?? 1,
    transform: {
      scaleX: style.transform?.scaleX ?? 1,
      scaleY: style.transform?.scaleY ?? 1,
      skewX: style.transform?.skewX ?? 0,
      skewY: style.transform?.skewY ?? 0,
      rotation: style.transform?.rotation ?? 0,
      perspective: style.transform?.perspective ?? 0
    },
    fill: style.fill || { type: 'solid', colors: ['#000000'], opacity: 1 },
    outlines: style.outlines || [],
    shadows: style.shadows || [],
    extrude: style.extrude || { depth: 0, angle: 45, color: '#000000', opacity: 1 },
    innerGlow: style.innerGlow || { blur: 0, color: '#ffffff', opacity: 1 },
    outerGlow: style.outerGlow || { blur: 0, color: '#000000', opacity: 1 },
    bevel: style.bevel || { depth: 0, highlight: '#ffffff', shadow: '#000000', blur: 0 },
    warp: style.warp || { type: 'none', intensity: 0 },
    texture: style.texture || { type: 'none', opacity: 0 }
  }), [style]);

  // Construct CSS 3D transform
  const transformStr = `rotate(${sfx.transform.rotation}deg) scale(${sfx.transform.scaleX}, ${sfx.transform.scaleY}) skew(${sfx.transform.skewX}deg, ${sfx.transform.skewY}deg)`;
  const perspectiveStr = sfx.transform.perspective > 0 ? `perspective(${sfx.transform.perspective}px)` : '';


  // Base text props for all layers
  const textProps = {
    fontFamily: sfx.fontFamily,
    fontSize: `${sfx.fontSize}px`,
    fontWeight: sfx.fontWeight,
    fontStyle: sfx.fontStyle,
    letterSpacing: `${sfx.letterSpacing}px`,
    textLines,
    lineHeight: sfx.lineHeight,
    sfxFontSize: sfx.fontSize
  };

  return (
    <svg 
      width="100%" 
      height="100%" 
      style={{ 
        overflow: 'visible',
        opacity: sfx.opacity,
        pointerEvents: 'none',
        transform: `${perspectiveStr} ${transformStr}`.trim(),
        transformStyle: 'preserve-3d'
      }}
    >
      <defs>
        {/* Global Filters & Gradients (Managed by sub-components) */}
        <SFXLayerFill.Defs id={id} fill={sfx.fill} />
        <SFXWarp.Defs id={id} warp={sfx.warp} />
        <SFXLayerShadow.Defs id={id} shadows={sfx.shadows} />
        <SFXLayerGlow.Defs id={id} innerGlow={sfx.innerGlow} outerGlow={sfx.outerGlow} />
        <SFXLayerBevel.Defs id={id} bevel={sfx.bevel} />
        <SFXLayerTexture.Defs id={id} texture={sfx.texture} />
      </defs>

      <g filter={sfx.warp.type !== 'none' ? getSvgUrl(`warp-${id}`) : undefined}>
        
        {/* 1. Shadows */}
        {sfx.shadows.length > 0 && <SFXLayerShadow id={id} textProps={textProps} shadows={sfx.shadows} />}
        
        {/* 2. 3D Extrude */}
        {sfx.extrude.depth > 0 && <SFXLayerExtrude id={id} textProps={textProps} extrude={sfx.extrude} />}
        
        {/* 3. Outer Glow */}
        {sfx.outerGlow.blur > 0 && <SFXLayerGlow type="outer" id={id} textProps={textProps} glow={sfx.outerGlow} />}
        
        {/* 4. Base Fill */}
        <SFXLayerFill id={id} textProps={textProps} fill={sfx.fill} />
        
        {/* 5. Bevel & Emboss */}
        {sfx.bevel.depth > 0 && <SFXLayerBevel id={id} textProps={textProps} bevel={sfx.bevel} fill={sfx.fill} />}
        
        {/* 6. Inner Glow (optional) */}
        {sfx.innerGlow.blur > 0 && <SFXLayerGlow type="inner" id={id} textProps={textProps} glow={sfx.innerGlow} />}
        
        {/* 7. Texture / Noise Overlays */}
        {sfx.texture.type !== 'none' && <SFXLayerTexture id={id} textProps={textProps} texture={sfx.texture} />}
        
      </g>
    </svg>
  );
});

export default SFXRenderer;
