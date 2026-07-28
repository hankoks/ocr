// src/components/sfx/layers/SFXLayerExtrude.jsx
import React, { Fragment } from 'react';
import { getSvgUrl } from '../../../utils/svgUtils.js';
import SFXTextNode from './SFXTextNode.jsx';

/**
 * Refined extrusion – stays within the existing SVG renderer.
 * Goals:
 *   • Produce a continuous side‑face using a simple back slice (no scaling) to give a solid volume.
 *   • Stronger offset (depth) so the extrusion is clearly readable.
 *   • Progressive darkening from front to back, with very low opacity on the rear slice.
 *   • Keep the front glyph crisp; no extra intermediate slices.
 *   • No changes to outlines, fills, shadows, bevel or glow.
 */

// Utility to darken a hex colour (factor 0‑1, 1 = original colour)
function darkenHex(hex, factor) {
  if (!hex) return '#000000';
  let h = hex.replace('#', '');
  if (h.length === 3) h = h.split('').map(c => c + c).join('');
  const num = parseInt(h, 16);
  const r = Math.max(0, Math.min(255, Math.floor(((num >> 16) & 0xff) * factor)));
  const g = Math.max(0, Math.min(255, Math.floor(((num >> 8) & 0xff) * factor)));
  const b = Math.max(0, Math.min(255, Math.floor((num & 0xff) * factor)));
  const toHex = c => c.toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

const SFXLayerExtrude = React.memo(({ id, textProps = {}, extrude }) => {
  if (!extrude || extrude.depth <= 0) return null;

  const { depth, angle, color, opacity = 1 } = extrude;
  const rad = (angle * Math.PI) / 180;

  // Compute offset vector for the extrusion direction.
  const totalOffset = depth; // pixel offset for side face
  const dx = Math.cos(rad) * totalOffset;
  const dy = Math.sin(rad) * totalOffset;

  const layers = [];

  // Define clipping path based on front glyph shape
  const clipId = `clip-${id}`;
  const clipPathElement = (
    <defs>
      <clipPath id={clipId}>
        <text
          x="50%"
          y="50%"
          dominantBaseline="middle"
          textAnchor="middle"
          fontFamily={textProps.fontFamily}
          fontSize={textProps.fontSize}
          fontWeight={textProps.fontWeight}
          fontStyle={textProps.fontStyle}
          letterSpacing={textProps.letterSpacing ?? '0.02em'}
          shapeRendering="geometricPrecision"
          strokeLinejoin="miter"
          strokeMiterlimit={10}
        >
          {textProps.textLines && textProps.textLines.map((line, j) => (
            <tspan key={j} x="50%" dy={j === 0 ? `-${(textProps.textLines.length - 1) * (textProps.lineHeight ?? 1.2) * (textProps.sfxFontSize ?? 1) / 2}px` : `${textProps.lineHeight ?? 1.2}em`}>{line}</tspan>
          ))}
        </text>
      </clipPath>
    </defs>
  );
  // Gradient for side face shading (adds depth perception)
  const gradId = `grad-${id}`;
  const sideGradient = (
    <defs>
      <linearGradient id={gradId} gradientTransform={`rotate(${angle})`}>
        <stop offset="0%" stopColor={darkenHex(color, 0.2)} />
        <stop offset="50%" stopColor={darkenHex(color, 0.3)} />
        <stop offset="100%" stopColor={darkenHex(color, 0.45)} />
      </linearGradient>
    </defs>
  );
  // ---- SIDE FACE (rendered first – behind everything) ----
  // Render a solid rectangle clipped to the glyph shape to act as the side surface.
  layers.push(
    <g key="side" transform={`translate(${dx}, ${dy})`}> 
      {clipPathElement}
      {sideGradient}
      <rect width="100%" height="100%" fill={getSvgUrl(gradId)} opacity={opacity * 0.6} clipPath={getSvgUrl(clipId)} />
    </g>
  );

  // ---- BACK SLICE (single faint copy, no scale) ----
  const backColor = darkenHex(color, 0.35);
  const backOpacity = opacity * 0.3;
  layers.push(
    <g key="back" transform={`translate(${dx}, ${dy})`}> 
      <SFXTextNode
        textProps={textProps}
        fill={backColor}
        stroke={backColor}
        strokeWidth={1}
        opacity={backOpacity}
      />
    </g>
  );

  // ---- FRONT GLYPH (rendered after side/back) ----
  layers.push(
    <g key="front">        <SFXTextNode textProps={textProps} />
    </g>
  );

  return <>{layers}</>;
});

export default SFXLayerExtrude;
