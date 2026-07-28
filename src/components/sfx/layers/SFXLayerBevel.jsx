import React, { Fragment } from 'react';
import { getSvgUrl } from '../../../utils/svgUtils.js';
import SFXTextNode from './SFXTextNode.jsx';

/**
 * Bevel effect using SVG filters. Enhancements:
 *   - Increased surfaceScale and specularExponent for a stronger highlight.
 *   - Added a subtle inner shadow using feDiffuseLighting (opposite light) to
 *     produce a clear bevel silhouette.
 *   - Merged the highlight, shadow, and original alpha via feMerge.
 */
const Defs = React.memo(({ id, bevel }) => {
  if (!bevel || bevel.depth <= 0) return null;

  const { blur = 3, depth, highlight = '#ffffff', shadow = '#000000', opacity = 1 } = bevel;

  return (
    <filter
      id={`bevel-${id}`}
      x="-50%"
      y="-50%"
      width="200%"
      height="200%"
    >
      {/* Extract alpha and blur for height map */}
      <feGaussianBlur in="SourceAlpha" stdDeviation={blur} result="blur" />

      {/* Highlight – light source positioned top‑left */}
      <feSpecularLighting
        in="blur"
        surfaceScale={depth * 2}
        specularConstant={1.2}
        specularExponent={30}
        lightingColor={highlight}
        result="highlight"
      >
        <fePointLight x="-5000" y="-10000" z="20000" />
      </feSpecularLighting>

      {/* Shadow – opposite direction for depth */}
      <feDiffuseLighting
        in="blur"
        surfaceScale={depth}
        diffuseConstant={1}
        lightingColor={shadow}
        result="shadow"
      >
        <fePointLight x="5000" y="10000" z="20000" />
      </feDiffuseLighting>

      {/* Combine highlight, shadow, and original alpha */}
      <feMerge>
        <feMergeNode in="shadow" />
        <feMergeNode in="highlight" />
        <feMergeNode in="SourceAlpha" />
      </feMerge>

      {/* Apply overall opacity */}
      <feComponentTransfer>
        <feFuncA type="linear" slope={opacity} />
      </feComponentTransfer>
    </filter>
  );
});

const SFXLayerBevel = React.memo(({ id, textProps, bevel }) => {
  if (!bevel || bevel.depth <= 0) return null;

  return (
    <SFXTextNode
      textProps={textProps}
      fill="#000" // Needed for SourceAlpha
      stroke="none"
      filter={getSvgUrl(`bevel-${id}`)}
    />
  );
});

SFXLayerBevel.Defs = Defs;
export default SFXLayerBevel;
