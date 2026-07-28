import React, { Fragment } from 'react';
import { getSvgUrl } from '../../../utils/svgUtils.js';
import SFXTextNode from './SFXTextNode.jsx';

/**
 * Glow layer with tighter, less blurry effects suitable for comic SFX.
 * - Outer glow uses a reduced blur (clamped to a maximum of 4) to keep the
 *   halo close to the glyph.
 * - Inner glow is implemented via an inverted mask (as before) but also clamps
 *   the blur for crispness.
 */
const Defs = React.memo(({ id, innerGlow, outerGlow }) => {
  return (
    <>
      {outerGlow && outerGlow.blur > 0 && (
        <filter
          id={`outer-glow-${id}`}
          x="-50%"
          y="-50%"
          width="200%"
          height="200%"
        >
          <feDropShadow
            dx="0"
            dy="0"
            stdDeviation={Math.min(outerGlow.blur, 4)} // tighter halo
            floodColor={outerGlow.color}
            floodOpacity={outerGlow.opacity ?? 1}
          />
        </filter>
      )}

      {innerGlow && innerGlow.blur > 0 && (
        <filter
          id={`inner-glow-${id}`}
          x="-50%"
          y="-50%"
          width="200%"
          height="200%"
        >
          {/* Inverted alpha mask for inner glow */}
          <feFlood floodColor={innerGlow.color} floodOpacity={innerGlow.opacity ?? 1} result="flood" />
          <feComposite in="flood" in2="SourceAlpha" operator="out" result="invertedAlpha" />
          <feGaussianBlur in="invertedAlpha" stdDeviation={Math.min(innerGlow.blur, 4)} result="blur" />
          <feComposite in="blur" in2="SourceAlpha" operator="in" result="glow" />
        </filter>
      )}
    </>
  );
});

/**
 * Renders the glow effect. The text node itself is transparent; the filter adds
 * the glowing halo. For inner glows we keep a base fill (black) so the mask
 * operates correctly.
 */
const SFXLayerGlow = React.memo(({ id, textProps, type, glow }) => {
  if (!glow || glow.blur <= 0) return null;

  return (
    <SFXTextNode
      textProps={textProps}
      fill={type === 'inner' ? '#000' : 'none'}
      stroke="none"
      filter={getSvgUrl(`${type}-glow-${id}`)}
      shapeRendering="geometricPrecision"
    />
  );
});

SFXLayerGlow.Defs = Defs;
export default SFXLayerGlow;
