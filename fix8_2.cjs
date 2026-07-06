const fs = require('fs');

let storeJs = fs.readFileSync('src/store.js', 'utf8');

const presetsBlock = `
  typographyPresets: {
    speech: {
      fontFamily: "WildWords", fontStyle: 'normal', fontWeight: 'normal', textDecoration: 'none', fontSize: null, autoFitText: true, textAlign: 'center', verticalAlign: 'center', lineHeight: 1.1, letterSpacing: 0, color: '#000000', strokeColor: '#ffffff', strokeWidth: 0.5, opacity: 1, rotation: 0, paddingTop: 4, paddingRight: 4, paddingBottom: 4, paddingLeft: 4
    },
    thought: {
      fontFamily: "WildWords", fontStyle: 'italic', fontWeight: 'normal', textDecoration: 'none', fontSize: null, autoFitText: true, textAlign: 'center', verticalAlign: 'center', lineHeight: 1.1, letterSpacing: 0, color: '#000000', strokeColor: '#ffffff', strokeWidth: 0.5, opacity: 1, rotation: 0, paddingTop: 4, paddingRight: 4, paddingBottom: 4, paddingLeft: 4
    },
    sfx: {
      fontFamily: "ZapRaygun", fontStyle: 'italic', fontWeight: 'bold', textDecoration: 'none', fontSize: null, autoFitText: true, textAlign: 'center', verticalAlign: 'center', lineHeight: 1.1, letterSpacing: 0, color: '#ff0000', strokeColor: '#ffffff', strokeWidth: 1.5, opacity: 1, rotation: 0, paddingTop: 4, paddingRight: 4, paddingBottom: 4, paddingLeft: 4
    },
    narration: {
      fontFamily: "DomCasualBT", fontStyle: 'normal', fontWeight: 'normal', textDecoration: 'none', fontSize: null, autoFitText: true, textAlign: 'left', verticalAlign: 'center', lineHeight: 1.1, letterSpacing: 0, color: '#000000', strokeColor: '#ffffff', strokeWidth: 0.2, opacity: 1, rotation: 0, paddingTop: 4, paddingRight: 4, paddingBottom: 4, paddingLeft: 4
    }
  },
  
  setTypographyPreset: (type, preset) => set(state => ({
    typographyPresets: {
      ...state.typographyPresets,
      [type]: { ...state.typographyPresets[type], ...preset }
    }
  })),
`;

if (!storeJs.includes('typographyPresets: {')) {
  storeJs = storeJs.replace(
    /ocrConfig: \{[\s\S]*?\},/,
    match => match + presetsBlock
  );
  fs.writeFileSync('src/store.js', storeJs, 'utf8');
  console.log('Injected typographyPresets into store.js');
}

let mainJs = fs.readFileSync('src/main.js', 'utf8');

const newGetDefaultStyleFunc = `function getDefaultStyleForType(type) {
  const t = (type || 'speech').toLowerCase();
  let presets = null;
  if (typeof window !== 'undefined' && window.useStore) {
    presets = window.useStore.getState().typographyPresets;
  }
  
  if (!presets) {
    // Fallback if store isn't available
    const base = {
      fontFamily: "WildWords", fontStyle: 'normal', fontWeight: 'normal', textDecoration: 'none', fontSize: null, autoFitText: true, textAlign: 'center', verticalAlign: 'center', lineHeight: 1.1, letterSpacing: 0, color: '#000000', strokeColor: '#ffffff', strokeWidth: 0.5, opacity: 1, rotation: 0, paddingTop: 4, paddingRight: 4, paddingBottom: 4, paddingLeft: 4
    };
    return { ...base };
  }

  const preset = presets[t] || presets['speech'] || {};
  return JSON.parse(JSON.stringify(preset));
}`;

mainJs = mainJs.replace(/function getDefaultStyleForType\(type\) \{[\s\S]*?\}[\s\n]*function createBubblesFromOCR\(data\)/, newGetDefaultStyleFunc + '\n\nfunction createBubblesFromOCR(data)');

fs.writeFileSync('src/main.js', mainJs, 'utf8');
console.log('Updated main.js to use store typographyPresets');
