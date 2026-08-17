const fs = require('fs');
const path = require('path');
const cssPath = path.join(__dirname, 'src', 'fonts.css');
let css = fs.readFileSync(cssPath, 'utf8');

css += `\n\n/* --- Standard Windows Web Fonts for Export --- */\n`;

const fonts = [
  { family: 'Comic Sans MS', normal: 'comic.ttf', bold: 'comicbd.ttf', italic: 'comici.ttf', boldItalic: 'comicz.ttf' },
  { family: 'Impact', normal: 'impact.ttf', bold: 'impact.ttf', italic: 'impact.ttf', boldItalic: 'impact.ttf' },
  { family: 'Courier New', normal: 'cour.ttf', bold: 'courbd.ttf', italic: 'couri.ttf', boldItalic: 'courbi.ttf' },
  { family: 'Georgia', normal: 'georgia.ttf', bold: 'georgiab.ttf', italic: 'georgiai.ttf', boldItalic: 'georgiaz.ttf' },
  { family: 'Verdana', normal: 'verdana.ttf', bold: 'verdanab.ttf', italic: 'verdanai.ttf', boldItalic: 'verdanaz.ttf' },
  { family: 'Arial Black', normal: 'ariblk.ttf', bold: 'ariblk.ttf', italic: 'ariblk.ttf', boldItalic: 'ariblk.ttf' },
  { family: 'Arial', normal: 'arial.ttf', bold: 'arialbd.ttf', italic: 'ariali.ttf', boldItalic: 'arialbi.ttf' },
  { family: 'Helvetica', normal: 'arial.ttf', bold: 'arialbd.ttf', italic: 'ariali.ttf', boldItalic: 'arialbi.ttf' }
];

fonts.forEach(f => {
  css += `
@font-face {
  font-family: '${f.family}';
  src: url('/fonts/${f.normal}') format('truetype');
  font-weight: normal;
  font-style: normal;
  font-display: swap;
}
@font-face {
  font-family: '${f.family}';
  src: url('/fonts/${f.bold}') format('truetype');
  font-weight: bold;
  font-style: normal;
  font-display: swap;
}
@font-face {
  font-family: '${f.family}';
  src: url('/fonts/${f.italic}') format('truetype');
  font-weight: normal;
  font-style: italic;
  font-display: swap;
}
@font-face {
  font-family: '${f.family}';
  src: url('/fonts/${f.boldItalic}') format('truetype');
  font-weight: bold;
  font-style: italic;
  font-display: swap;
}
`;
});

fs.writeFileSync(cssPath, css);
console.log('Updated fonts.css successfully.');
