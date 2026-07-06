const fs = require('fs');
let content = fs.readFileSync('src/main.js', 'utf8');

// Fix fetchToriiAutoClean
content = content.replace(
  "let originalDataUrl = imagePreview.dataset.originalSrc || imagePreview.src;\n  if (!originalDataUrl.startsWith('data:')) {\n    const tmpCanvas = document.createElement('canvas');\n    tmpCanvas.width = imagePreview.naturalWidth;\n    tmpCanvas.height = imagePreview.naturalHeight;\n    const tmpCtx = tmpCanvas.getContext('2d');\n    tmpCtx.drawImage(imagePreview, 0, 0);\n    originalDataUrl = tmpCanvas.toDataURL('image/jpeg', 0.95);\n  }",
  "let originalDataUrl = await getBase64FromFile(file);"
);

// Fix runGrokOCR
content = content.replace(
  "let imageDataUrl = imagePreview.dataset.originalSrc || imagePreview.src;\n    if (!imageDataUrl.startsWith('data:')) {\n      const tmpCanvas = document.createElement('canvas');\n      tmpCanvas.width = img.naturalWidth;\n      tmpCanvas.height = img.naturalHeight;\n      const tmpCtx = tmpCanvas.getContext('2d');\n      tmpCtx.drawImage(img, 0, 0);\n      imageDataUrl = tmpCanvas.toDataURL('image/jpeg', 0.95);\n    }",
  "let imageDataUrl = await getBase64FromFile(file);"
);

fs.writeFileSync('src/main.js', content, 'utf8');
console.log('Fixed Grok and Torii');
