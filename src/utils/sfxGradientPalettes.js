// Gradient Palette Library with explicit stops and categories
// Each palette now includes:
//   id        – unique identifier (string)
//   name      – display name
//   category  – one of the defined categories (emoji + name)
//   stops     – array of { offset: number (0‑100), color: string }
//   glowColor – colour used for the outer glow (brightest colour of the palette)

export const sfxGradientPalettes = [
  {
    id: 'fire',
    name: 'Fire',
    category: '🔥 Fire',
    stops: [
      { offset: 0, color: '#FFF24A' },
      { offset: 35, color: '#FF9A00' },
      { offset: 70, color: '#FF4A00' },
      { offset: 100, color: '#A60000' }
    ],
    glowColor: '#FFD84A'
  },
  {
    id: 'explosion',
    name: 'Explosion',
    category: '🔥 Fire',
    stops: [
      { offset: 0, color: '#FF0000' },
      { offset: 45, color: '#FFAA00' },
      { offset: 80, color: '#FFFF00' },
      { offset: 100, color: '#FFFFFF' }
    ],
    glowColor: '#FF0000'
  },
  {
    id: 'electric',
    name: 'Electric',
    category: '⚡ Energy',
    stops: [
      { offset: 0, color: '#00FFFF' },
      { offset: 50, color: '#0088FF' },
      { offset: 100, color: '#0000FF' }
    ],
    glowColor: '#00FFFF'
  },
  {
    id: 'ice',
    name: 'Ice',
    category: '❄ Ice',
    stops: [
      { offset: 0, color: '#E0F7FA' },
      { offset: 50, color: '#B2EBF2' },
      { offset: 100, color: '#80DEEA' }
    ],
    glowColor: '#E0F7FA'
  },
  {
    id: 'magic',
    name: 'Magic',
    category: '✨ Metallic',
    stops: [
      { offset: 0, color: '#DDA0DD' },
      { offset: 50, color: '#FF00FF' },
      { offset: 100, color: '#800080' }
    ],
    glowColor: '#FF00FF'
  },
  {
    id: 'blood',
    name: 'Blood',
    category: '🩸 Horror',
    stops: [
      { offset: 0, color: '#8B0000' },
      { offset: 50, color: '#B22222' },
      { offset: 100, color: '#FF6666' }
    ],
    glowColor: '#8B0000'
  },
  {
    id: 'toxic',
    name: 'Toxic',
    category: '🩸 Horror',
    stops: [
      { offset: 0, color: '#556B2F' },
      { offset: 50, color: '#9ACD32' },
      { offset: 100, color: '#ADFF2F' }
    ],
    glowColor: '#9ACD32'
  },
  {
    id: 'metal',
    name: 'Metal',
    category: '✨ Metallic',
    stops: [
      { offset: 0, color: '#C0C0C0' },
      { offset: 50, color: '#808080' },
      { offset: 100, color: '#404040' }
    ],
    glowColor: '#C0C0C0'
  },
  {
    id: 'gold',
    name: 'Gold',
    category: '✨ Metallic',
    stops: [
      { offset: 0, color: '#FFD700' },
      { offset: 50, color: '#FFAE00' },
      { offset: 100, color: '#C78E00' }
    ],
    glowColor: '#FFD700'
  },
  {
    id: 'silver',
    name: 'Silver',
    category: '✨ Metallic',
    stops: [
      { offset: 0, color: '#C0C0C0' },
      { offset: 50, color: '#E0E0E0' },
      { offset: 100, color: '#F0F0F0' }
    ],
    glowColor: '#C0C0C0'
  },
  {
    id: 'bronze',
    name: 'Bronze',
    category: '✨ Metallic',
    stops: [
      { offset: 0, color: '#CD7F32' },
      { offset: 50, color: '#B87333' },
      { offset: 100, color: '#A86B2A' }
    ],
    glowColor: '#CD7F32'
  },
  {
    id: 'neon',
    name: 'Neon',
    category: '⚡ Energy',
    stops: [
      { offset: 0, color: '#39FF14' },
      { offset: 50, color: '#0FF0FF' },
      { offset: 100, color: '#00FFFF' }
    ],
    glowColor: '#39FF14'
  },
  {
    id: 'ocean',
    name: 'Ocean',
    category: '❄ Ice',
    stops: [
      { offset: 0, color: '#0077BE' },
      { offset: 50, color: '#00BFFF' },
      { offset: 100, color: '#80D8FF' }
    ],
    glowColor: '#00BFFF'
  },
  {
    id: 'forest',
    name: 'Forest',
    category: '❄ Ice',
    stops: [
      { offset: 0, color: '#228B22' },
      { offset: 50, color: '#32CD32' },
      { offset: 100, color: '#7CFC00' }
    ],
    glowColor: '#32CD32'
  },
  {
    id: 'galaxy',
    name: 'Galaxy',
    category: '🌈 Colorful',
    stops: [
      { offset: 0, color: '#4B0082' },
      { offset: 50, color: '#800080' },
      { offset: 100, color: '#FF00FF' }
    ],
    glowColor: '#800080'
  },
  {
    id: 'sunset',
    name: 'Sunset',
    category: '🌈 Colorful',
    stops: [
      { offset: 0, color: '#FF4500' },
      { offset: 45, color: '#FFB6C1' },
      { offset: 100, color: '#FFDAB9' }
    ],
    glowColor: '#FF4500'
  },
  {
    id: 'rainbow',
    name: 'Rainbow',
    category: '🌈 Colorful',
    stops: [
      { offset: 0, color: '#FF0000' },
      { offset: 14, color: '#FF7F00' },
      { offset: 28, color: '#FFFF00' },
      { offset: 42, color: '#00FF00' },
      { offset: 56, color: '#0000FF' },
      { offset: 70, color: '#4B0082' },
      { offset: 84, color: '#9400D3' },
      { offset: 100, color: '#FF1493' }
    ],
    glowColor: '#FF0000'
  },
  {
    id: 'comicClassic',
    name: 'Comic Classic',
    category: '🎨 Comic',
    stops: [
      { offset: 0, color: '#FF69B4' },
      { offset: 100, color: '#FF1493' }
    ],
    glowColor: '#FF69B4'
  }
];
