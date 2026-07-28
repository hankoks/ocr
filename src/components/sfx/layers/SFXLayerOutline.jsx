import React, { Fragment } from 'react';
import { getSvgUrl } from '../../../utils/svgUtils.js';
import SFXTextNode from './SFXTextNode.jsx';

/**
 * Outline layer supporting separate outer and inner outlines with crisp rendering.
 * - Outer outlines are drawn first (back to front) and are not clipped.
 * - Inner outlines are drawn on top of the fill and clipped to the glyph shape
 *   using a clipPath, ensuring the stroke appears only inside the text.
 * - Uses sharp `strokeLinejoin="miter"` and increased `strokeMiterlimit` for
 *   clean corners.
 * - `strokeLinecap="butt"` prevents rounded caps that can look fuzzy on thick
 *   strokes.
 * - `shapeRendering="geometricPrecision"` forces the browser to render the
 *   paths as sharply as possible, avoiding anti‑alias blurring of thick outlines.
 */
const SFXLayerOutline = React.memo(({ id, textProps, outlines }) => {
  if (!outlines || outlines.length === 0) return null;

  // Separate outer and inner outlines for proper Z‑ordering.
  const outer = outlines.filter(o => o.alignment !== 'inner');
  const inner = outlines.filter(o => o.alignment === 'inner');

  // Sort each group by width descending so the thickest outline is rendered
  // first (back) and thinner outlines sit on top.
  const sortByWidth = (a, b) => b.width - a.width;
  const outerSorted = [...outer].sort(sortByWidth);
  const innerSorted = [...inner].sort(sortByWidth);

  const clipId = `clip-${id}`;

  return (
    <>
      {/* Clip path for inner outlines */}
      <defs>
        <clipPath id={clipId}>
          <SFXTextNode textProps={textProps} fill="black" />
        </clipPath>
      </defs>

      {/* Outer outlines – rendered behind the fill */}
      {outerSorted.map((outline, i) => (
        <SFXTextNode
          key={`outer-${i}`}
          textProps={textProps}
          fill="none"
          stroke={outline.color}
          strokeWidth={outline.width * 2} // double width: half hidden behind fill
          strokeLinejoin="miter"
          strokeMiterlimit={10}
          strokeLinecap="butt"
          opacity={outline.opacity ?? 1}
          shapeRendering="geometricPrecision"
        />
      ))}

      {/* Inner outlines – clipped to the glyph */}
      {innerSorted.map((outline, i) => (
        <SFXTextNode
          key={`inner-${i}`}
          textProps={textProps}
          fill="none"
          stroke={outline.color}
          strokeWidth={outline.width}
          strokeLinejoin="miter"
          strokeMiterlimit={10}
          strokeLinecap="butt"
          opacity={outline.opacity ?? 1}
          clipPath={getSvgUrl(clipId)}
          shapeRendering="geometricPrecision"
        />
      ))}
    </>
  );
});

export default SFXLayerOutline;
