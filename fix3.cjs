const fs = require('fs');
let content = fs.readFileSync('src/main.js', 'utf8');

// Replace fetchToriiAutoClean
content = content.replace(
  /let originalDataUrl = imagePreview\.dataset\.originalSrc \|\| imagePreview\.src;[\s\S]*?originalDataUrl = tmpCanvas\.toDataURL\('image\/jpeg', 0\.95\);\n\s*}/g,
  "let originalDataUrl = await getBase64FromFile(file);"
);

// Replace runGrokOCR
content = content.replace(
  /let imageDataUrl = imagePreview\.dataset\.originalSrc \|\| imagePreview\.src;[\s\S]*?imageDataUrl = tmpCanvas\.toDataURL\('image\/jpeg', 0\.95\);\n\s*}/g,
  "let imageDataUrl = await getBase64FromFile(file);"
);

fs.writeFileSync('src/main.js', content, 'utf8');
console.log('Fixed Grok and Torii properly');
