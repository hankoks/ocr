export const OcrService = {
  
  /**
   * Helper to convert File to Data URL, similar to the main.js logic.
   */
  async fileToDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  },

  /**
   * Run Grok Vision OCR
   * @param {File} file 
   * @param {Function} onProgress 
   * @returns {Object} { bubbles, fullText }
   */
  async runGrokOCR(file, onProgress) {
    onProgress(20, 'Detecting text regions using Grok Vision...');
    
    // Convert to data URL
    const imageDataUrl = await this.fileToDataUrl(file);

    // Step 1: Detect Bubbles
    const detectRes = await authFetch('/api/detect-bubbles', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image: imageDataUrl })
    });
    
    if (!detectRes.ok) {
      const err = await detectRes.json().catch(()=>({}));
      throw new Error(err.error || 'Bubble detection failed');
    }
    
    const { regions } = await detectRes.json();

    if (regions.length === 0) {
      throw new Error('No text regions detected by Grok Vision.');
    }

    onProgress(50, 'Processing Grok Vision OCR regions...');
    
    let rejectedCount = 0;
    const bubbles = [];
    let fullText = '';

    for (let i = 0; i < regions.length; i++) {
      const r = regions[i];
      const text = r.text || '';

      if (text === '[NO_TEXT]' || !text.trim()) {
        rejectedCount++;
        continue;
      }

      bubbles.push({
        id: Date.now() + i,
        type: r.type || 'speech',
        text: text,
        originalText: text,
        translatedText: '',
        preview: r.preview || '',
        ocrStatus: 'ok',
        ocrIssues: [],
        needsReview: false,
        bbox: { x0: r.x0, y0: r.y0, x1: r.x1, y1: r.y1 },
        text_bbox: r.text_bbox ? { x0: r.text_bbox.x0, y0: r.text_bbox.y0, x1: r.text_bbox.x1, y1: r.text_bbox.y1 } : null,
        text_lines: r.text_lines || [],
        text_alignment: r.text_alignment || 'center',
        reading_direction: r.reading_direction || 'horizontal'
      });
      fullText += text + '\n\n';
    }

    if (rejectedCount > 0) {
    }

    return { bubbles, fullText };
  },

  /**
   * Run Torii OCR + Auto Clean
   */
  async runToriiOCR(file, onProgress) {
    onProgress(10, 'Sending image to Torii...');
    const imageDataUrl = await this.fileToDataUrl(file);

    const response = await authFetch('/api/torii/auto-clean', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image: imageDataUrl })
    });

    if (!response.ok) {
      const errData = await response.json().catch(() => ({}));
      throw new Error(errData.error || `HTTP ${response.status}`);
    }

    const data = await response.json();
    if (!data.inpainted) throw new Error('Torii returned no inpainted image.');

    onProgress(50, 'Processing Torii text objects...');

    const toriiTextObjects = data.toriiTextObjects || [];
    const bubbles = [];

    toriiTextObjects.forEach((obj, i) => {
      let x0 = obj.x;
      let y0 = obj.y;
      let x1 = obj.x + (obj.width || 0);
      let y1 = obj.y + (obj.height || 0);
      
      const oText = obj.originalText || obj.original_text || obj.text || "";
      const tText = obj.text || "";
      
      bubbles.push({
        id: Date.now() + i,
        sourceType: "torii_ocr",
        type: 'speech',
        text: oText,
        originalText: oText,
        translatedText: "",
        toriiTranslatedText: tText,
        ocrStatus: "needsReview",
        ocrIssues: ["Imported from Torii OCR"],
        needsReview: true,
        manuallyAdded: false,
        reviewed: false,
        skipTranslation: false,
        bbox: { x0, y0, x1, y1 }
      });
    });

    const fullText = bubbles.map(b => b.originalText).join('\n\n');
    return { bubbles, fullText, inpaintedImage: data.inpainted };
  }
};
