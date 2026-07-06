/**
 * Computes the canonical rendering styles for a bubble.
 * Used as the single source of truth for both the React DOM editor and the Canvas export.
 */
export function getBubbleContainerStyle(bubble, scale = 1, isSelected = false, isMovingThis = false, isMovingOther = false) {
  const opacityBase = bubble.opacity !== undefined ? bubble.opacity : 1;
  const opacityFinal = opacityBase * (isMovingOther ? 0.3 : 1);

  return {
    position: 'absolute',
    left: `${bubble.bbox.x0 * scale}px`,
    top: `${bubble.bbox.y0 * scale}px`,
    width: `${(bubble.bbox.x1 - bubble.bbox.x0) * scale}px`,
    height: `${(bubble.bbox.y1 - bubble.bbox.y0) * scale}px`,
    outlineWidth: isMovingThis ? '3px' : (isSelected ? '3px' : '2px'),
    outlineStyle: 'solid',
    outlineColor: isMovingThis ? '#ff4444' : (isSelected ? '#ff4444' : 'rgba(0, 212, 170, 0.5)'),
    boxShadow: isMovingThis ? '0 0 15px #ff4444' : 'none',
    backgroundColor: (isSelected || isMovingThis) ? 'rgba(255, 68, 68, 0.2)' : (bubble.reviewed ? 'rgba(0, 212, 170, 0.1)' : 'rgba(255, 180, 50, 0.1)'),
    borderRadius: '4px',
    cursor: bubble.locked ? 'default' : 'move',
    pointerEvents: (isMovingThis || isMovingOther) ? 'none' : 'auto',
    display: 'flex',
    alignItems: bubble.verticalAlign === 'top' ? 'flex-start' : (bubble.verticalAlign === 'bottom' ? 'flex-end' : 'center'),
    justifyContent: 'center',
    transition: 'outline-color 0.2s, background-color 0.2s, box-shadow 0.2s',
    opacity: opacityFinal,
    transform: `rotate(${bubble.rotation || 0}deg)`,
    zIndex: isMovingThis ? 50 : (isSelected ? 10 : 1)
  };
}

export function getBubbleExportContainerStyle(bubble) {
  // A simplified container style specifically for Export rendering (no borders, no backgrounds, no z-index)
  return {
    width: '100%',
    height: '100%',
    display: 'flex',
    alignItems: bubble.verticalAlign === 'top' ? 'flex-start' : (bubble.verticalAlign === 'bottom' ? 'flex-end' : 'center'),
    justifyContent: 'center',
    opacity: bubble.opacity !== undefined ? bubble.opacity : 1,
    transform: `rotate(${bubble.rotation || 0}deg)`,
    boxSizing: 'border-box'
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
  // Base defaults for typography — always present regardless of sfxStyle
  const baseDefaults = {
    fontFamily: '', fontSize: 24, fontWeight: 'normal', fontStyle: 'normal',
    letterSpacing: 0, lineHeight: 1.2, textColor: '#ff0000',
    strokeColor: '#000000', strokeWidth: 2,
    shadowColor: '#000000', shadowBlur: 0,
    shadowOffsetX: 2, shadowOffsetY: 2,
    rotation: 0, opacity: 1
  };

  // sfxStyle only carries shadow/effect overrides, never typography
  const sfx = bubble.sfxStyle || {};
  
  return {
    fontFamily: bubble.fontFamily || baseDefaults.fontFamily,
    fontSize: parseFloat(bubble.fontSize) || baseDefaults.fontSize,
    fontWeight: bubble.fontWeight ?? baseDefaults.fontWeight,
    fontStyle: bubble.fontStyle ?? baseDefaults.fontStyle,
    letterSpacing: bubble.letterSpacing ?? baseDefaults.letterSpacing,
    lineHeight: parseFloat(bubble.lineHeight) || baseDefaults.lineHeight,
    textColor: bubble.color ?? baseDefaults.textColor,
    strokeColor: bubble.strokeColor ?? baseDefaults.strokeColor,
    strokeWidth: bubble.strokeWidth ?? baseDefaults.strokeWidth,
    shadowColor: sfx.shadowColor ?? baseDefaults.shadowColor,
    shadowBlur: sfx.shadowBlur ?? baseDefaults.shadowBlur,
    shadowOffsetX: sfx.shadowOffsetX ?? baseDefaults.shadowOffsetX,
    shadowOffsetY: sfx.shadowOffsetY ?? baseDefaults.shadowOffsetY,
    rotation: bubble.rotation ?? baseDefaults.rotation,
    opacity: bubble.opacity ?? baseDefaults.opacity
  };
}
