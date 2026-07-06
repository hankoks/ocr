import re

with open(r'c:\Users\ELITE\Desktop\ocr\src\main.js', 'r', encoding='utf-8') as f:
    content = f.read()

# Add getBase64FromFile helper before runToriiOCR
helper = """
async function getBase64FromFile(file) {
  return new Promise((resolve, reject) => {
    if (!file) return reject(new Error('No file provided'));
    const reader = new FileReader();
    reader.onload = (e) => resolve(e.target.result);
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}
"""
content = content.replace("async function fetchToriiAutoClean(signal) {", helper + "\nasync function fetchToriiAutoClean(file, signal) {")

# Fix fetchToriiAutoClean
old_fetch = """  let originalDataUrl = imagePreview.dataset.originalSrc || imagePreview.src;
  if (!originalDataUrl.startsWith('data:')) {
    const tmpCanvas = document.createElement('canvas');
    tmpCanvas.width = imagePreview.naturalWidth;
    tmpCanvas.height = imagePreview.naturalHeight;
    const tmpCtx = tmpCanvas.getContext('2d');
    tmpCtx.drawImage(imagePreview, 0, 0);
    originalDataUrl = tmpCanvas.toDataURL('image/jpeg', 0.95);
  }"""
new_fetch = "  let originalDataUrl = await getBase64FromFile(file);"
content = content.replace(old_fetch, new_fetch)

# Fix runToriiOCR call
content = content.replace("data = await fetchToriiAutoClean(signal);", "data = await fetchToriiAutoClean(file, signal);")

# Fix runGrokOCR
old_grok = """    // Use the original image src or preview for the API call
    let imageDataUrl = imagePreview.dataset.originalSrc || imagePreview.src;
    if (!imageDataUrl.startsWith('data:')) {
      const tmpCanvas = document.createElement('canvas');
      tmpCanvas.width = img.naturalWidth;
      tmpCanvas.height = img.naturalHeight;
      const tmpCtx = tmpCanvas.getContext('2d');
      tmpCtx.drawImage(img, 0, 0);
      imageDataUrl = tmpCanvas.toDataURL('image/jpeg', 0.95);
    }"""
new_grok = "    let imageDataUrl = await getBase64FromFile(file);"
content = content.replace(old_grok, new_grok)

# Fix legacyActions.runOcr
old_runOcr = """    runOcr: () => {
      console.log('legacyActions.runOcr called! isProcessing:', isProcessing, 'currentFile:', !!currentFile);
      if (isProcessing || !currentFile) return;

      const { ocrConfig } = useStore.getState();
      const mode = ocrConfig.mode;
      const source = ocrConfig.source;

      if (source === 'local' && mode === 'manual' && cutLines.length === 0) {
        showToast('Add at least one cut line before running Manual Cut Lines OCR.', 'error');
        return;
      }

      if (bubbles.length > 0) {"""
new_runOcr = """    runOcr: () => {
      const storeState = useStore.getState();
      const activeFile = storeState.currentFile;
      console.log('legacyActions.runOcr called! isProcessing:', isProcessing, 'activeFile:', !!activeFile);
      if (isProcessing || !activeFile) return;

      const mode = storeState.ocrConfig.mode;
      const source = storeState.ocrConfig.source;

      if (source === 'local' && mode === 'manual' && cutLines.length === 0) {
        showToast('Add at least one cut line before running Manual Cut Lines OCR.', 'error');
        return;
      }

      if (storeState.bubbles && storeState.bubbles.length > 0) {"""
content = content.replace(old_runOcr, new_runOcr)

# Fix legacyActions.runOcr calls to pass activeFile instead of currentFile
old_calls = """      if (source === 'grok') {
        runGrokOCR(currentFile);
      } else if (source === 'torii') {
        runToriiOCR(currentFile);
      } else if (source === 'hybrid') {
        runHybridOCR(currentFile, mode);
      } else {
        if (mode === 'manual') {
          runOCRWithCutLines(currentFile, cutLines.map(c => c.naturalY));
        } else {
          runOCR(currentFile);
        }
      }"""
new_calls = """      if (source === 'grok') {
        runGrokOCR(activeFile);
      } else if (source === 'torii') {
        runToriiOCR(activeFile);
      } else if (source === 'hybrid') {
        runHybridOCR(activeFile, mode);
      } else {
        if (mode === 'manual') {
          runOCRWithCutLines(activeFile, cutLines.map(c => c.naturalY));
        } else {
          runOCR(activeFile);
        }
      }"""
content = content.replace(old_calls, new_calls)

with open(r'c:\Users\ELITE\Desktop\ocr\src\main.js', 'w', encoding='utf-8') as f:
    f.write(content)
print("Done")
