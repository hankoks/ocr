import React, { Fragment } from 'react';
import { getSvgUrl } from '../../../utils/svgUtils.js';
import SFXTextNode from './SFXTextNode.jsx';

/**
 * Defs component creates SVG filter definitions for *soft* shadows only.
 * Hard shadows (blur === 0) are rendered as duplicated glyphs in the main
 * component to keep edges perfectly crisp.
 */
const Defs = React.memo(({ id, shadows }) => {
  if (!shadows || shadows.length === 0) return null;

  return (
    <>
      {shadows.map((shadow, i) => {
        // Skip hard shadows – they have no blur.
        if (!shadow.blur || shadow.blur <= 0) return null;
        return (
          <filter
            key={i}
            id={`shadow-${id}-${i}`}
            x="-50%"
            y="-50%"
            width="200%"
            height="200%"
          >
            <feDropShadow
              dx={shadow.offsetX}
              dy={shadow.offsetY}
              stdDeviation={Math.min(shadow.blur, 2)} // clamp blur for a sharper look
              floodColor={shadow.color}
              floodOpacity={shadow.opacity ?? 1}
            />
          </filter>
        );
      })}
    </>
  );
});

/**
 * Renders shadows for a text element. Hard shadows are duplicated nodes;
 * soft shadows use the filter defined above.
 */
const SFXLayerShadow = React.memo(({ id, textProps = {}, shadows }) => {
  if (!shadows || shadows.length === 0) return null;

  return (
    <>
      {shadows.map((shadow, i) => {
        const isHard = !shadow.blur || shadow.blur === 0;
        if (isHard) {
          // Hard shadow: duplicate glyph with increased offset for better separation.
          const offsetX = (shadow.offsetX ?? 0) + 4;
          const offsetY = (shadow.offsetY ?? 0) + 4;
          return (
            <g key={i} transform={`translate(${offsetX}, ${offsetY})`}>
              <SFXTextNode
                textProps={textProps}
                fill={shadow.color}
                stroke="none"
                opacity={shadow.opacity ?? 1}
                shapeRendering="geometricPrecision"
              />
            </g>
          );
        }
        // Soft shadow: apply SVG filter.
        return (
          <SFXTextNode
            key={i}
            textProps={textProps}
            fill="none"
            stroke="none"
            filter={getSvgUrl(`shadow-${id}-${i}`)}
            opacity={shadow.opacity ?? 1}
          />
        );
      })}
    </>
  );
});

SFXLayerShadow.Defs = Defs;
export default SFXLayerShadow;
