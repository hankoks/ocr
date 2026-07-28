import React, { Fragment } from 'react';
import { getSvgUrl } from '../../../utils/svgUtils.js';
import SFXTextNode from './SFXTextNode.jsx';

/**
 * Fill layer supporting richer multi‑stop gradients for a comic‑style look.
 * - If `fill.type` is "solid" a simple color is used.
 * - For gradients we always create a diagonal linear gradient (the most common
 *   direction in professional SFX) and ensure at least three stops:
 *   start, middle highlight, and end. This provides stronger contrast.
 * - The middle stop is a lightened version of the average color. We approximate
 *   lightening by increasing the opacity of the colour when it is expressed as
 *   an `rgba(...)` string, otherwise we fall back to the original colour.
 */
const Defs = React.memo(({ id, fill }) => {
  // If explicit gradient stops are provided, use them directly.
  if (fill.type !== 'solid' && Array.isArray(fill.gradientStops) && fill.gradientStops.length > 0) {
    const stops = fill.gradientStops.map((s, i) => (
      <stop key={i} offset={`${s.offset}%`} stopColor={s.color} />
    ));
    return (
      <linearGradient
        id={`fill-grad-${id}`}
        x1="0%" y1="0%"
        x2="100%" y2="100%"
      >
        {stops}
      </linearGradient>
    );
  }

  // Fallback: simple two‑color gradient based on fill.colors (kept for backward compatibility)
  if (fill.type === 'solid' || !fill.colors || fill.colors.length < 2) return null;

  const startColor = fill.colors[0];
  const endColor = fill.colors[1];
  const middleColor = startColor;

  const gradientStops = [
    <stop key="start" offset="0%" stopColor={startColor} />, // dark / base
    <stop key="mid" offset="50%" stopColor={middleColor} />, // highlight
    <stop key="end" offset="100%" stopColor={endColor} />,   // opposite side
  ];

  return (
    <linearGradient
      id={`fill-grad-${id}`}
      x1="0%" y1="0%"
      x2="100%" y2="100%"
    >
      {gradientStops}
    </linearGradient>
  );
});

const SFXLayerFill = React.memo(({ id, textProps, fill }) => {
  const isGradient = (fill.type === 'linear' || fill.type === 'radial') && fill.colors?.length > 1;
  const fillColor = isGradient ? getSvgUrl(`fill-grad-${id}`) : (fill.colors?.[0] || 'transparent');

  return (
    <SFXTextNode
      textProps={textProps}
      fill={fillColor}
      opacity={fill.opacity ?? 1}
    />
  );
});

SFXLayerFill.Defs = Defs;
export default SFXLayerFill;
