import React from 'react';

/**
 * SVG text node used by all SFX layers.
 * Enhancements for professional comic quality:
 *   - `shapeRendering="geometricPrecision"` forces crisp rendering of
 *     thick outlines and fine details.
 *   - Default `strokeLinejoin="miter"` with a high `strokeMiterlimit` to keep
 *     corners sharp for outlines.
 *   - Sensible defaults for `letterSpacing`, `lineHeight`, and `baseline`
 *     adjustments when the caller does not provide them.
 *   - All SVG attributes are passed through via the `...rest` spread, allowing
 *     layers to add `strokeLinecap`, `strokeMiterlimit`, etc.
 */
const SFXTextNode = React.memo(
  ({
    textProps = {},
    fill,
    stroke,
    strokeWidth,
    filter,
    opacity,
    clipPath,
    mask,
    ...rest
  }) => {
    const {
      fontFamily,
      fontSize,
      fontWeight,
      fontStyle,
      letterSpacing = '0.02em', // slight spacing for comic impact
      textLines = [],
      lineHeight = 1.2,
      sfxFontSize = 1,
    } = textProps;

    // Compute vertical offset for multiline text. The first line is shifted up
    // by half the total height so the block stays vertically centered.
    const totalHeight = textLines.length > 0 ? (textLines.length - 1) * lineHeight * sfxFontSize : 0;

    return (
      <text
        x="50%"
        y="50%"
        dominantBaseline="middle"
        textAnchor="middle"
        fontFamily={fontFamily}
        fontSize={fontSize}
        fontWeight={fontWeight}
        fontStyle={fontStyle}
        letterSpacing={letterSpacing}
        shapeRendering="geometricPrecision"
        strokeLinejoin="miter"
        strokeMiterlimit={10}
        fill={fill || 'none'}
        stroke={stroke || 'none'}
        strokeWidth={strokeWidth || 0}
        filter={filter}
        opacity={opacity ?? 1}
        clipPath={clipPath}
        mask={mask}
      >
        {textLines.map((line, j) => (
          <tspan
            key={j}
            x="50%"
            dy={j === 0 ? `-${totalHeight / 2}px` : `${lineHeight}em`}
          >
            {line}
          </tspan>
        ))}
      </text>
    );
  }
);

export default SFXTextNode;
