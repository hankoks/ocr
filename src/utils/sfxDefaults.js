export const sfxDefaults = [
  // Explosion Red – bold three‑tone gradient, thick black outer outline, orange secondary, white inner, strong hard shadow, deep extrusion
  {
    id: 'sfx_explosion_red',
    name: 'Explosion Red',
    style: {
      fontFamily: 'Impact',
      fontSize: 80,
      fontWeight: 'bold',
      fontStyle: 'normal',
      letterSpacing: 2,
      lineHeight: 1.1,
      transform: { scaleX: 1, scaleY: 1, skewX: -8, skewY: 0, rotation: -5, perspective: 0 },
      fill: { type: 'linear', colors: ['#ffff00', '#ff9900', '#ff0000'], direction: 'vertical', opacity: 1 },
      outlines: [
        { width: 24, color: '#000000', opacity: 1, alignment: 'outer' },
        { width: 14, color: '#ff6600', opacity: 1, alignment: 'outer' },
        { width: 6, color: '#ffffff', opacity: 1, alignment: 'inner' }
      ],
      shadows: [{ offsetX: 4, offsetY: 4, blur: 0, color: '#550000', opacity: 0.95 }],
      extrude: { depth: 12, angle: 45, color: '#330000', opacity: 1 },
      innerGlow: { blur: 4, color: '#ffcc66', opacity: 0.7 },
      outerGlow: { blur: 12, color: '#ff4400', opacity: 0.6 },
      bevel: { depth: 0, highlight: '#ffffff', shadow: '#000000', blur: 0 },
      warp: { type: 'none', intensity: 0 },
      texture: { type: 'none', opacity: 0 }
    }
  },
  // Explosion Yellow – similar style with yellow‑orange palette and slightly lighter rotation
  {
    id: 'sfx_explosion_yellow',
    name: 'Explosion Yellow',
    style: {
      fontFamily: 'Impact',
      fontSize: 78,
      fontWeight: 'bold',
      fontStyle: 'normal',
      letterSpacing: 1,
      lineHeight: 1.1,
      transform: { scaleX: 1, scaleY: 1, skewX: -6, skewY: 0, rotation: -3, perspective: 0 },
      fill: { type: 'linear', colors: ['#ffff99', '#ffdd33', '#ff8800'], direction: 'vertical', opacity: 1 },
      outlines: [
        { width: 22, color: '#000000', opacity: 1, alignment: 'outer' },
        { width: 12, color: '#ffdd00', opacity: 1, alignment: 'outer' },
        { width: 6, color: '#ffffff', opacity: 1, alignment: 'inner' }
      ],
      shadows: [{ offsetX: 3, offsetY: 3, blur: 0, color: '#774400', opacity: 0.9 }],
      extrude: { depth: 9, angle: 45, color: '#555500', opacity: 1 },
      innerGlow: { blur: 3, color: '#ffea66', opacity: 0.6 },
      outerGlow: { blur: 10, color: '#ffaa00', opacity: 0.5 },
      bevel: { depth: 0, highlight: '#ffffff', shadow: '#000000', blur: 0 },
      warp: { type: 'none', intensity: 0 },
      texture: { type: 'none', opacity: 0 }
    }
  },
  // Electric – cyan core, white center, blue outline, strong cyan glow, hard shadow
  {
    id: 'sfx_electric_blue',
    name: 'Electric Blue',
    style: {
      fontFamily: 'Courier New',
      fontSize: 85,
      fontWeight: 'normal',
      fontStyle: 'italic',
      letterSpacing: 2,
      lineHeight: 1.0,
      transform: { scaleX: 1, scaleY: 1, skewX: -12, skewY: 0, rotation: 0, perspective: 0 },
      fill: { type: 'linear', colors: ['#ffffff', '#00ffff'], direction: 'vertical', opacity: 1 },
      outlines: [
        { width: 18, color: '#0066ff', opacity: 1, alignment: 'outer' },
        { width: 4, color: '#ffffff', opacity: 1, alignment: 'inner' }
      ],
      shadows: [{ offsetX: 2, offsetY: 2, blur: 0, color: '#003399', opacity: 0.8 }],
      extrude: { depth: 6, angle: 45, color: '#0033aa', opacity: 1 },
      innerGlow: { blur: 5, color: '#66ffff', opacity: 0.7 },
      outerGlow: { blur: 12, color: '#00ffff', opacity: 0.6 },
      bevel: { depth: 0, highlight: '#ffffff', shadow: '#000000', blur: 0 },
      warp: { type: 'none', intensity: 0 },
      texture: { type: 'none', opacity: 0 }
    }
  },
  // Magic – purple‑pink radial gradient, elegant thin white inner outline, soft purple outer glow
  {
    id: 'sfx_magic_purple',
    name: 'Magic Purple',
    style: {
      fontFamily: 'Georgia',
      fontSize: 78,
      fontWeight: 'bold',
      fontStyle: 'italic',
      letterSpacing: 3,
      lineHeight: 1.2,
      transform: { scaleX: 1, scaleY: 1, skewX: 0, skewY: 0, rotation: -2, perspective: 0 },
      fill: { type: 'radial', colors: ['#dda0dd', '#800080', '#4b0082'], direction: 'center', opacity: 1 },
      outlines: [
        { width: 12, color: '#4b0082', opacity: 1, alignment: 'outer' },
        { width: 4, color: '#ffffff', opacity: 1, alignment: 'inner' }
      ],
      shadows: [{ offsetX: 2, offsetY: 2, blur: 0, color: '#2e001f', opacity: 0.7 }],
      extrude: { depth: 5, angle: 45, color: '#330033', opacity: 1 },
      innerGlow: { blur: 6, color: '#ffb6c1', opacity: 0.8 },
      outerGlow: { blur: 14, color: '#9370db', opacity: 0.7 },
      bevel: { depth: 0, highlight: '#ffffff', shadow: '#000000', blur: 0 },
      warp: { type: 'none', intensity: 0 },
      texture: { type: 'none', opacity: 0 }
    }
  },
  // Ice – cool cyan‑white gradient, crisp blue outer outline, subtle hard shadow
  {
    id: 'sfx_ice_cyan',
    name: 'Ice Cyan',
    style: {
      fontFamily: 'Verdana',
      fontSize: 75,
      fontWeight: 'bold',
      fontStyle: 'normal',
      letterSpacing: 1,
      lineHeight: 1.0,
      transform: { scaleX: 1, scaleY: 1, skewX: 0, skewY: 0, rotation: 0, perspective: 0 },
      fill: { type: 'linear', colors: ['#e0ffff', '#afeeee'], direction: 'vertical', opacity: 0.9 },
      outlines: [
        { width: 14, color: '#00bfff', opacity: 1, alignment: 'outer' },
        { width: 5, color: '#ffffff', opacity: 0.9, alignment: 'inner' }
      ],
      shadows: [{ offsetX: 3, offsetY: 3, blur: 0, color: '#004466', opacity: 0.6 }],
      extrude: { depth: 8, angle: 90, color: '#0066aa', opacity: 0.9 },
      innerGlow: { blur: 2, color: '#ffffff', opacity: 1 },
      outerGlow: { blur: 12, color: '#87ceeb', opacity: 0.5 },
      bevel: { depth: 0, highlight: '#ffffff', shadow: '#000000', blur: 0 },
      warp: { type: 'none', intensity: 0 },
      texture: { type: 'none', opacity: 0 }
    }
  },
  // Impact Burst – bold orange‑red fill, thick black outer outline, moderate hard shadow, solid extrusion
  {
    id: 'sfx_impact_burst',
    name: 'Impact Burst',
    style: {
      fontFamily: 'Impact',
      fontSize: 90,
      fontWeight: 'bold',
      fontStyle: 'normal',
      letterSpacing: 0,
      lineHeight: 1.0,
      transform: { scaleX: 1, scaleY: 1, skewX: 0, skewY: 0, rotation: 0, perspective: 0 },
      fill: { type: 'solid', colors: ['#ff5500'], direction: 'vertical', opacity: 1 },
      outlines: [
        { width: 28, color: '#000000', opacity: 1, alignment: 'outer' },
        { width: 6, color: '#ffff00', opacity: 1, alignment: 'inner' }
      ],
      shadows: [{ offsetX: 4, offsetY: 4, blur: 0, color: '#882200', opacity: 0.9 }],
      extrude: { depth: 10, angle: 45, color: '#aa2200', opacity: 1 },
      innerGlow: { blur: 0, color: '#ffffff', opacity: 1 },
      outerGlow: { blur: 10, color: '#ff8c00', opacity: 1 },
      bevel: { depth: 0, highlight: '#ffffff', shadow: '#000000', blur: 0 },
      warp: { type: 'none', intensity: 0 },
      texture: { type: 'none', opacity: 0 }
    }
  },
  // Horror – heavy black outline with red accent, aggressive shadow, minimal extrusion
  {
    id: 'sfx_horror_black',
    name: 'Horror Black',
    style: {
      fontFamily: 'Courier New',
      fontSize: 85,
      fontWeight: 'bold',
      fontStyle: 'normal',
      letterSpacing: -2,
      lineHeight: 0.9,
      transform: { scaleX: 1, scaleY: 1.5, skewX: 0, skewY: 0, rotation: 3, perspective: 0 },
      fill: { type: 'solid', colors: ['#1a1a1a'], direction: 'vertical', opacity: 1 },
      outlines: [
        { width: 24, color: '#ff0000', opacity: 1, alignment: 'outer' },
        { width: 8, color: '#000000', opacity: 1, alignment: 'outer' }
      ],
      shadows: [{ offsetX: 6, offsetY: 6, blur: 0, color: '#000000', opacity: 1 }],
      extrude: { depth: 0, angle: 45, color: '#000000', opacity: 1 },
      innerGlow: { blur: 0, color: '#ffffff', opacity: 1 },
      outerGlow: { blur: 0, color: '#ff0000', opacity: 1 },
      bevel: { depth: 0, highlight: '#ffffff', shadow: '#000000', blur: 0 },
      warp: { type: 'none', intensity: 0 },
      texture: { type: 'none', opacity: 0 }
    }
  },
  // Blood – deep red radial gradient, thick black outline, strong shadow, moderate extrusion
  {
    id: 'sfx_blood',
    name: 'Blood',
    style: {
      fontFamily: 'Georgia',
      fontSize: 78,
      fontWeight: 'bold',
      fontStyle: 'normal',
      letterSpacing: 1,
      lineHeight: 1.1,
      transform: { scaleX: 1, scaleY: 1, skewX: -4, skewY: 0, rotation: -2, perspective: 0 },
      fill: { type: 'radial', colors: ['#ff4d4d', '#b20000', '#660000'], direction: 'center', opacity: 1 },
      outlines: [
        { width: 22, color: '#000000', opacity: 1, alignment: 'outer' },
        { width: 7, color: '#ffcccc', opacity: 1, alignment: 'inner' }
      ],
      shadows: [{ offsetX: 4, offsetY: 4, blur: 0, color: '#550000', opacity: 0.9 }],
      extrude: { depth: 9, angle: 45, color: '#770000', opacity: 1 },
      innerGlow: { blur: 3, color: '#ff9999', opacity: 0.6 },
      outerGlow: { blur: 10, color: '#ff4400', opacity: 0.5 },
      bevel: { depth: 0, highlight: '#ffffff', shadow: '#000000', blur: 0 },
      warp: { type: 'none', intensity: 0 },
      texture: { type: 'none', opacity: 0 }
    }
  },
  // Fire – bright yellow core fading to deep orange/red, strong outer outline, aggressive extrusion
  {
    id: 'sfx_fire',
    name: 'Fire',
    style: {
      fontFamily: 'Arial Black',
      fontSize: 80,
      fontWeight: 'bold',
      fontStyle: 'normal',
      letterSpacing: 0,
      lineHeight: 1.0,
      transform: { scaleX: 1, scaleY: 1, skewX: -5, skewY: 0, rotation: 0, perspective: 0 },
      fill: { type: 'linear', colors: ['#ffff66', '#ff6600', '#cc0000'], direction: 'vertical', opacity: 1 },
      outlines: [
        { width: 24, color: '#ff3300', opacity: 1, alignment: 'outer' },
        { width: 4, color: '#ffffff', opacity: 1, alignment: 'inner' }
      ],
      shadows: [{ offsetX: 3, offsetY: 3, blur: 0, color: '#990000', opacity: 0.85 }],
      extrude: { depth: 11, angle: 45, color: '#aa2200', opacity: 1 },
      innerGlow: { blur: 5, color: '#ffdd66', opacity: 0.7 },
      outerGlow: { blur: 12, color: '#ff4400', opacity: 0.6 },
      bevel: { depth: 0, highlight: '#ffffff', shadow: '#000000', blur: 0 },
      warp: { type: 'none', intensity: 0 },
      texture: { type: 'none', opacity: 0 }
    }
  },
  // Metal – chrome gradient with strong highlights, thick black outline, modest extrusion
  {
    id: 'sfx_metal',
    name: 'Metal',
    style: {
      fontFamily: 'Helvetica',
      fontSize: 78,
      fontWeight: 'bold',
      fontStyle: 'normal',
      letterSpacing: 1,
      lineHeight: 1.0,
      transform: { scaleX: 1, scaleY: 1, skewX: 0, skewY: 0, rotation: 0, perspective: 0 },
      fill: { type: 'linear', colors: ['#e0e0e0', '#a0a0a0', '#606060'], direction: 'vertical', opacity: 1 },
      outlines: [
        { width: 20, color: '#000000', opacity: 1, alignment: 'outer' },
        { width: 8, color: '#ffffff', opacity: 0.9, alignment: 'inner' }
      ],
      shadows: [{ offsetX: 2, offsetY: 2, blur: 0, color: '#333333', opacity: 0.7 }],
      extrude: { depth: 7, angle: 45, color: '#4d4d4d', opacity: 1 },
      innerGlow: { blur: 2, color: '#ffffff', opacity: 0.6 },
      outerGlow: { blur: 8, color: '#999999', opacity: 0.5 },
      bevel: { depth: 0, highlight: '#ffffff', shadow: '#000000', blur: 0 },
      warp: { type: 'none', intensity: 0 },
      texture: { type: 'none', opacity: 0 }
    }
  },
  // Speed – italic, stretched horizontally, long hard shadow, thin white inner outline
  {
    id: 'sfx_speed',
    name: 'Speed',
    style: {
      fontFamily: 'Impact',
      fontSize: 84,
      fontWeight: 'bold',
      fontStyle: 'normal',
      letterSpacing: 2,
      lineHeight: 1.0,
      transform: { scaleX: 1.5, scaleY: 1, skewX: -8, skewY: 0, rotation: 8, perspective: 0 },
      fill: { type: 'solid', colors: ['#ffffff'], direction: 'vertical', opacity: 1 },
      outlines: [
        { width: 12, color: '#000000', opacity: 1, alignment: 'outer' },
        { width: 4, color: '#ffffff', opacity: 1, alignment: 'inner' }
      ],
      shadows: [{ offsetX: 8, offsetY: 0, blur: 0, color: '#000000', opacity: 0.95 }],
      extrude: { depth: 6, angle: 0, color: '#222222', opacity: 1 },
      innerGlow: { blur: 0, color: '#ffffff', opacity: 0 },
      outerGlow: { blur: 0, color: '#000000', opacity: 0 },
      bevel: { depth: 0, highlight: '#ffffff', shadow: '#000000', blur: 0 },
      warp: { type: 'none', intensity: 0 },
      texture: { type: 'none', opacity: 0 }
    }
  },
  // Smoke – gray gradient, soft edges, modest extrusion, subtle shadow
  {
    id: 'sfx_smoke',
    name: 'Smoke',
    style: {
      fontFamily: 'Verdana',
      fontSize: 76,
      fontWeight: 'normal',
      fontStyle: 'normal',
      letterSpacing: 0,
      lineHeight: 1.0,
      transform: { scaleX: 1, scaleY: 1, skewX: 0, skewY: 0, rotation: 0, perspective: 0 },
      fill: { type: 'linear', colors: ['#eeeeee', '#999999'], direction: 'vertical', opacity: 0.95 },
      outlines: [
        { width: 14, color: '#555555', opacity: 1, alignment: 'outer' },
        { width: 5, color: '#bbbbbb', opacity: 0.8, alignment: 'inner' }
      ],
      shadows: [{ offsetX: 2, offsetY: 2, blur: 0, color: '#333333', opacity: 0.6 }],
      extrude: { depth: 6, angle: 45, color: '#555555', opacity: 0.9 },
      innerGlow: { blur: 3, color: '#eeeeee', opacity: 0.5 },
      outerGlow: { blur: 8, color: '#cccccc', opacity: 0.4 },
      bevel: { depth: 0, highlight: '#ffffff', shadow: '#000000', blur: 0 },
      warp: { type: 'none', intensity: 0 },
      texture: { type: 'none', opacity: 0 }
    }
  },
  // Toxic – lime‑green gradient, aggressive black outline, strong hard shadow
  {
    id: 'sfx_toxic_green',
    name: 'Toxic Green',
    style: {
      fontFamily: 'Arial',
      fontSize: 78,
      fontWeight: 'bold',
      fontStyle: 'normal',
      letterSpacing: 1,
      lineHeight: 1.1,
      transform: { scaleX: 1, scaleY: 1, skewX: -6, skewY: 0, rotation: -3, perspective: 0 },
      fill: { type: 'linear', colors: ['#aaff00', '#00aa00'], direction: 'vertical', opacity: 1 },
      outlines: [
        { width: 22, color: '#003300', opacity: 1, alignment: 'outer' },
        { width: 8, color: '#00ff00', opacity: 1, alignment: 'inner' }
      ],
      shadows: [{ offsetX: 4, offsetY: 4, blur: 0, color: '#001100', opacity: 0.85 }],
      extrude: { depth: 9, angle: 45, color: '#004400', opacity: 1 },
      innerGlow: { blur: 4, color: '#88ff88', opacity: 0.7 },
      outerGlow: { blur: 12, color: '#00ff00', opacity: 0.6 },
      bevel: { depth: 0, highlight: '#ffffff', shadow: '#000000', blur: 0 },
      warp: { type: 'none', intensity: 0 },
      texture: { type: 'none', opacity: 0 }
    }
  },
  // Comic Pop – bright saturated linear gradient, bold black outer outline, playful inner white outline
  {
    id: 'sfx_comic_pop',
    name: 'Comic Pop',
    style: {
      fontFamily: 'Comic Sans MS',
      fontSize: 82,
      fontWeight: 'bold',
      fontStyle: 'normal',
      letterSpacing: 2,
      lineHeight: 1.0,
      transform: { scaleX: 1, scaleY: 1, skewX: -4, skewY: 0, rotation: 2, perspective: 0 },
      fill: { type: 'linear', colors: ['#ff66cc', '#ff0066'], direction: 'diagonal', opacity: 1 },
      outlines: [
        { width: 20, color: '#000000', opacity: 1, alignment: 'outer' },
        { width: 4, color: '#ffffff', opacity: 1, alignment: 'inner' }
      ],
      shadows: [{ offsetX: 3, offsetY: 3, blur: 0, color: '#660033', opacity: 0.8 }],
      extrude: { depth: 5, angle: 45, color: '#99004d', opacity: 1 },
      innerGlow: { blur: 5, color: '#ff99cc', opacity: 0.6 },
      outerGlow: { blur: 12, color: '#ff0066', opacity: 0.5 },
      bevel: { depth: 0, highlight: '#ffffff', shadow: '#000000', blur: 0 },
      warp: { type: 'none', intensity: 0 },
      texture: { type: 'none', opacity: 0 }
    }
  }
];
