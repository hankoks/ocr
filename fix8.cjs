const fs = require('fs');

let mainJs = fs.readFileSync('src/main.js', 'utf8');

// 1. Add getDefaultStyleForType just above createBubblesFromOCR
const getDefaultStyleFunc = `function getDefaultStyleForType(type) {
  const t = (type || 'speech').toLowerCase();
  
  const base = {
    fontFamily: "WildWords",
    fontStyle: 'normal',
    fontWeight: 'normal',
    textDecoration: 'none',
    fontSize: null,
    autoFitText: true,
    textAlign: 'center',
    verticalAlign: 'center',
    lineHeight: 1.1,
    letterSpacing: 0,
    color: '#000000',
    strokeColor: '#ffffff',
    strokeWidth: 0.5,
    opacity: 1,
    rotation: 0,
    paddingTop: 4, paddingRight: 4, paddingBottom: 4, paddingLeft: 4,
  };

  switch (t) {
    case 'sfx':
      return { ...base, fontFamily: "ZapRaygun", fontStyle: 'italic', fontWeight: 'bold', color: '#ff0000', strokeWidth: 1.5 };
    case 'narration':
      return { ...base, fontFamily: "DomCasualBT", textAlign: 'left', strokeWidth: 0.2 };
    case 'thought':
      return { ...base, fontStyle: 'italic' };
    case 'speech':
    default:
      return { ...base };
  }
}

function createBubblesFromOCR(data) {`;

if (!mainJs.includes('function getDefaultStyleForType(type)')) {
  mainJs = mainJs.replace('function createBubblesFromOCR(data) {', getDefaultStyleFunc);
}

// 2. Inject default style into bubbleObj creation
const oldBubbleObj = `    const bubbleObj = {
      id: index,
      originalText: text,
      translatedText: '',
      toriiTranslatedText: segment.toriiTranslatedText || '',
      translationError: null,
      sourceType: segment.sourceType || 'local_ocr',
      ocrStatus: segment.ocrStatus || 'ok',
      ocrIssues: segment.ocrIssues || [],
      needsReview: segment.needsReview || false,
      reviewed: segment.reviewed || false,
      skipTranslation: segment.skipTranslation || false,
      manuallyAdded: segment.manuallyAdded || false,
      manuallyEdited: false,
      toriiDraftUsed: false,
      bbox: bbox,
      coverBox: coverBox,
      translationBox: translationBox,
      translationCandidates: initBubbleTranslation(null),
      ...segment
    };`;

const newBubbleObj = `    const bubbleObj = {
      id: index,
      originalText: text,
      translatedText: '',
      toriiTranslatedText: segment.toriiTranslatedText || '',
      translationError: null,
      sourceType: segment.sourceType || 'local_ocr',
      ocrStatus: segment.ocrStatus || 'ok',
      ocrIssues: segment.ocrIssues || [],
      needsReview: segment.needsReview || false,
      reviewed: segment.reviewed || false,
      skipTranslation: segment.skipTranslation || false,
      manuallyAdded: segment.manuallyAdded || false,
      manuallyEdited: false,
      toriiDraftUsed: false,
      bbox: bbox,
      coverBox: coverBox,
      translationBox: translationBox,
      translationCandidates: initBubbleTranslation(null),
      ...getDefaultStyleForType(segment.type),
      ...segment
    };`;

if (mainJs.includes(oldBubbleObj)) {
  mainJs = mainJs.replace(oldBubbleObj, newBubbleObj);
}

// 3. Remove updateOverlayStyles() from createBubblesFromOCR
const oldEnd = `  renderTranslationWorkspace();
  updateTranslationSummary();
  updateOverlayStyles();
  updateOverlayText(); // Ensure text-overlay-container becomes visible
}`;

const newEnd = `  renderTranslationWorkspace();
  updateTranslationSummary();
  // Removed updateOverlayStyles() to prevent resetting independent bubble typography
  updateOverlayText(); // Ensure text-overlay-container becomes visible
}`;

if (mainJs.includes(oldEnd)) {
  mainJs = mainJs.replace(oldEnd, newEnd);
}

fs.writeFileSync('src/main.js', mainJs, 'utf8');
console.log('Fixed typography assignments');
