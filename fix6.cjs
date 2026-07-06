const fs = require('fs');
let content = fs.readFileSync('src/main.js', 'utf8');

// Normalize CRLF to LF for easier replacement
content = content.replace(/\r\n/g, '\n');

const target = `btnRunOcr.addEventListener('click', () => {
  if (isProcessing || !currentFile) return;

  const mode = document.querySelector('input[name="ocr_mode"]:checked')?.value || 'auto';
  const source = document.querySelector('input[name="ocr_source"]:checked')?.value || 'local';

  if (source === 'local' && mode === 'manual' && cutLines.length === 0) {
    showToast('Add at least one cut line before running Manual Cut Lines OCR.', 'error');
    return;
  }

  if (bubbles.length > 0) {
    const confirmReplace = confirm('Running OCR will replace all currently extracted bubbles. Visual typesetting bubbles will not be affected. Do you want to continue?');
    if (!confirmReplace) return;
  }

  // Show progress, hide OCR controls
  ocrControlsCard.classList.add('hidden');
  progressCard.classList.remove('hidden');
  progressBar.style.width = '0%';
  progressPercent.textContent = '0%';
  progressStatus.textContent = 'Initializing OCR engine...';

  if (source === 'grok') {
    runGrokOCR(currentFile);
  } else if (source === 'torii') {
    runToriiOCR(currentFile);
  } else if (source === 'hybrid') {
    runHybridOCR(currentFile, mode);
  } else {
    // local
    if (mode === 'manual') {
      runOCRWithCutLines(currentFile, cutLines.map(c => c.naturalY));
    } else {
      runOCR(currentFile);
    }
  }
});`;

const replacement = `btnRunOcr.addEventListener('click', () => {
  const storeState = useStore.getState();
  const activeFile = storeState.currentFile;
  if (isProcessing || !activeFile) return;

  const mode = document.querySelector('input[name="ocr_mode"]:checked')?.value || 'auto';
  const source = document.querySelector('input[name="ocr_source"]:checked')?.value || 'local';

  if (source === 'local' && mode === 'manual' && cutLines.length === 0) {
    showToast('Add at least one cut line before running Manual Cut Lines OCR.', 'error');
    return;
  }

  if (storeState.bubbles && storeState.bubbles.length > 0) {
    const confirmReplace = confirm('Running OCR will replace all currently extracted bubbles. Visual typesetting bubbles will not be affected. Do you want to continue?');
    if (!confirmReplace) return;
  }

  // Show progress, hide OCR controls
  ocrControlsCard.classList.add('hidden');
  progressCard.classList.remove('hidden');
  progressBar.style.width = '0%';
  progressPercent.textContent = '0%';
  progressStatus.textContent = 'Initializing OCR engine...';

  if (source === 'grok') {
    runGrokOCR(activeFile);
  } else if (source === 'torii') {
    runToriiOCR(activeFile);
  } else if (source === 'hybrid') {
    runHybridOCR(activeFile, mode);
  } else {
    // local
    if (mode === 'manual') {
      runOCRWithCutLines(activeFile, cutLines.map(c => c.naturalY));
    } else {
      runOCR(activeFile);
    }
  }
});`;

if (content.includes(target)) {
    content = content.replace(target, replacement);
    fs.writeFileSync('src/main.js', content, 'utf8');
    console.log('Fixed btnRunOcr');
} else {
    console.log('Target not found for btnRunOcr!');
}
