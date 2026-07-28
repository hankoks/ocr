/**
 * Computes the canonical rendering styles for a bubble.
 * Used as the single source of truth for both the React DOM editor and the Canvas export.
 */
/**
 * Position/size/alignment frame for a bubble — the geometry that MUST be
 * identical between the editor and the export, or the exported PNG will not
 * match what the user arranged on screen.
 *
 * Editor chrome (outlines, backgrounds, cursors) is layered on top by
 * getBubbleContainerStyle and deliberately omitted by the export variant.
 */
export function getBubbleFrameStyle(bubble, scale = 1) {
  return {
    position: 'absolute',
    left: `${bubble.bbox.x0 * scale}px`,
    top: `${bubble.bbox.y0 * scale}px`,
    width: `${(bubble.bbox.x1 - bubble.bbox.x0) * scale}px`,
    height: `${(bubble.bbox.y1 - bubble.bbox.y0) * scale}px`,
    display: 'flex',
    alignItems: bubble.verticalAlign === 'top' ? 'flex-start' : (bubble.verticalAlign === 'bottom' ? 'flex-end' : 'center'),
    justifyContent: 'center',
    opacity: bubble.opacity !== undefined ? bubble.opacity : 1,
    transform: `rotate(${bubble.rotation || 0}deg)`
  };
}

export function getBubbleContainerStyle(bubble, scale = 1, isSelected = false, isMovingThis = false, isMovingOther = false) {
  const opacityBase = bubble.opacity !== undefined ? bubble.opacity : 1;
  const opacityFinal = opacityBase * (isMovingOther ? 0.3 : 1);

  return {
    ...getBubbleFrameStyle(bubble, scale),
    outlineWidth: isMovingThis ? '3px' : (isSelected ? '3px' : '2px'),
    outlineStyle: 'solid',
    outlineColor: isMovingThis ? '#ff4444' : (isSelected ? '#ff4444' : 'rgba(0, 212, 170, 0.5)'),
    boxShadow: isMovingThis ? '0 0 15px #ff4444' : 'none',
    backgroundColor: (isSelected || isMovingThis) ? 'rgba(255, 68, 68, 0.2)' : (bubble.reviewed ? 'rgba(0, 212, 170, 0.1)' : 'rgba(255, 180, 50, 0.1)'),
    borderRadius: '4px',
    cursor: bubble.locked ? 'default' : 'move',
    pointerEvents: (isMovingThis || isMovingOther) ? 'none' : 'auto',
    transition: 'outline-color 0.2s, background-color 0.2s, box-shadow 0.2s',
    opacity: opacityFinal,
    zIndex: isMovingThis ? 50 : (isSelected ? 10 : 1)
  };
}

/**
 * Export container: the exact same frame the editor uses, with every piece of
 * editor chrome explicitly neutralised. Anything that affects layout must come
 * from getBubbleFrameStyle so the two renderers cannot diverge.
 */
export function getBubbleExportContainerStyle(bubble, scale = 1) {
  return {
    ...getBubbleFrameStyle(bubble, scale),
    // No outline, no background, no border, no cursor, no transition, no z-index
    outline: 'none',
    background: 'transparent',
    border: 'none',
    boxShadow: 'none',
    cursor: 'default',
    pointerEvents: 'none',
    overflow: 'visible'
  };
}

export function getBubbleTextStyle(bubble, scale = 1) {
  // TODO: remove legacy typography fallback when all projects are migrated
  const legacy = bubble.typography || {};

  const fontSize = bubble.fontSize ?? legacy.fontSize ?? 16;
  const fontFamily = bubble.fontFamily ?? legacy.fontFamily ?? 'inherit';
  const fontWeight = bubble.fontWeight ?? (legacy.bold ? '800' : 'normal');
  const fontStyle = bubble.fontStyle ?? (legacy.italic ? 'italic' : 'normal');
  const color = bubble.color ?? legacy.color ?? '#fff';
  const strokeColor = bubble.strokeColor ?? legacy.outlineColor ?? null;
  const strokeWidth = bubble.strokeWidth ?? legacy.outlineWidth ?? 0;
  const textAlign = bubble.textAlign ?? legacy.textAlign ?? 'center';
  const letterSpacing = bubble.letterSpacing ?? legacy.letterSpacing ?? 0;
  
  const lhRaw = bubble.lineHeight ?? legacy.lineHeight ?? 1.15;
  const lineHeight = parseFloat(lhRaw) || 1.15;

  const paddingTop = bubble.paddingTop !== undefined ? bubble.paddingTop : 4;
  const paddingBottom = bubble.paddingBottom !== undefined ? bubble.paddingBottom : 4;
  const paddingLeft = bubble.paddingLeft !== undefined ? bubble.paddingLeft : 4;
  const paddingRight = bubble.paddingRight !== undefined ? bubble.paddingRight : 4;

  return {
    color: color,
    fontSize: `${fontSize * scale}px`,
    fontFamily: fontFamily,
    fontWeight: fontWeight,
    fontStyle: fontStyle,
    textAlign: textAlign,
    letterSpacing: letterSpacing === 'normal' ? 'normal' : `${letterSpacing * scale}px`,
    lineHeight: lineHeight,
    textDecoration: bubble.textDecoration || 'none',
    pointerEvents: 'none',
    textShadow: strokeColor ? 'none' : `0px ${1 * scale}px ${2 * scale}px rgba(0,0,0,0.8)`,
    WebkitTextStroke: strokeWidth ? `${strokeWidth * scale}px ${strokeColor || '#000'}` : (strokeColor ? `${2 * scale}px ${strokeColor}` : 'none'),
    paddingTop: `${paddingTop * scale}px`,
    paddingBottom: `${paddingBottom * scale}px`,
    paddingLeft: `${paddingLeft * scale}px`,
    paddingRight: `${paddingRight * scale}px`,
    width: '100%',
    boxSizing: 'border-box',
    whiteSpace: 'pre-wrap',
    wordBreak: 'break-word'
  };
}

export function getBubbleSfxStyle(bubble) {
  // If the bubble has a custom sfxStyle, we merge it with basic defaults to prevent undefined errors.
  const sfx = bubble.sfxStyle || {};
  
  return {
    fontFamily: bubble.fontFamily || sfx.fontFamily || 'Arial',
    fontSize: bubble.fontSize || sfx.fontSize || 24,
    fontWeight: bubble.fontWeight ?? sfx.fontWeight ?? 'normal',
    fontStyle: bubble.fontStyle ?? sfx.fontStyle ?? 'normal',
    letterSpacing: bubble.letterSpacing ?? sfx.letterSpacing ?? 0,
    lineHeight: bubble.lineHeight || sfx.lineHeight || 1.2,
    opacity: bubble.opacity ?? sfx.opacity ?? 1,
    transform: {
      scaleX: sfx.transform?.scaleX ?? 1,
      scaleY: sfx.transform?.scaleY ?? 1,
      skewX: sfx.transform?.skewX ?? 0,
      skewY: sfx.transform?.skewY ?? 0,
      rotation: sfx.transform?.rotation ?? bubble.rotation ?? 0,
      perspective: sfx.transform?.perspective ?? 0
    },
    fill: sfx.fill ? { type: 'solid', colors: [bubble.color || '#000000'], direction: 'vertical', opacity: 1, ...sfx.fill } : { type: 'solid', colors: [bubble.color || '#000000'], direction: 'vertical', opacity: 1 },
    outlines: sfx.outlines || (bubble.strokeWidth ? [{ width: bubble.strokeWidth, color: bubble.strokeColor || '#fff', opacity: 1, alignment: 'outer' }] : []),
    shadows: sfx.shadows || [],
    extrude: sfx.extrude ? { depth: 0, angle: 45, color: '#000000', opacity: 1, ...sfx.extrude } : { depth: 0, angle: 45, color: '#000000', opacity: 1 },
    innerGlow: sfx.innerGlow ? { blur: 0, color: '#ffffff', opacity: 1, ...sfx.innerGlow } : { blur: 0, color: '#ffffff', opacity: 1 },
    outerGlow: sfx.outerGlow ? { blur: 0, color: '#000000', opacity: 1, ...sfx.outerGlow } : { blur: 0, color: '#000000', opacity: 1 },
    bevel: sfx.bevel ? { depth: 0, highlight: '#ffffff', shadow: '#000000', blur: 0, ...sfx.bevel } : { depth: 0, highlight: '#ffffff', shadow: '#000000', blur: 0 },
    warp: sfx.warp ? { type: 'none', intensity: 0, ...sfx.warp } : { type: 'none', intensity: 0 },
    texture: sfx.texture ? { type: 'none', opacity: 0, ...sfx.texture } : { type: 'none', opacity: 0 }
  };
}
