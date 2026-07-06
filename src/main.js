import './style.css';
import { createWorker } from 'tesseract.js';
import { startBatchMode, isBatchModeActive, resetBatchMode } from './batch-ui.js';
import { mountReactApp } from './ReactApp.jsx';
import { authFetch, API_BASE } from './auth/authApi.js';
import useStore from './store.js';
import { PIPELINE_TYPES } from './constants/pipelineConstants.js';
// 🚀 Mount React Root
mountReactApp();

// Feature Flags


// 🔌 Sync React Store to Legacy Logic
window.useStore = useStore;
useStore.subscribe((state, prevState) => {
  if (state.currentFile && state.currentFile !== prevState.currentFile) {
    handleFile(state.currentFile);
  }
});

// Bind legacy actions to React
useStore.setState({
  legacyActions: {
    addCutLine: () => { if (typeof addCutLine === 'function') addCutLine(); },
    clearCutLines: () => { if (typeof clearAllCutLines === 'function') clearAllCutLines(); },
    runOcr: () => {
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

      if (storeState.bubbles && storeState.bubbles.length > 0) {
        const confirmReplace = confirm('Running OCR will replace all currently extracted bubbles. Visual typesetting bubbles will not be affected. Do you want to continue?');
        if (!confirmReplace) return;
      }

      // Hide React portal and show progress
      const portal = safeGetElementById('ocr-controls-react-portal');
      if (portal) portal.style.display = 'none';
      if (progressCard) progressCard.classList.remove('hidden');
      if (progressBar) progressBar.style.width = '0%';
      if (progressPercent) progressPercent.textContent = '0%';
      if (progressStatus) progressStatus.textContent = 'Initializing OCR engine...';

      if (source === 'grok') {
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
      }
    },
    runTranslation: () => {
      const btnTranslate = safeGetElementById('btn-translate');
      if (btnTranslate) btnTranslate.click();
    },
    setTranslateEngine: (engine) => {
      const engineSelect = safeGetElementById('translate-engine');
      if (engineSelect) {
        engineSelect.value = engine;
        engineSelect.dispatchEvent(new Event('change'));
      }
    }
  }
});



/* ============================================
   LensOCR — Main Application Logic
   ============================================ */

// --- DOM References ---
const safeGetElementById = (id) => document.getElementById(id) || { addEventListener: ()=>{}, classList: {add:()=>{}, remove:()=>{}, toggle:()=>{}, contains:()=>false}, style: {}, appendChild: ()=>{}, removeChild: ()=>{}, innerHTML: '', value: '', textContent: '', disabled: false, click: ()=>{}, remove: ()=>{}, querySelector: ()=>null, querySelectorAll: ()=>[], getAttribute: ()=>null, setAttribute: ()=>{} };

const uploadZone = safeGetElementById('upload-zone');
const fileInput = safeGetElementById('file-input');
const processingPanel = safeGetElementById('processing-panel');
const heroSection = safeGetElementById('hero-section');
const imagePreview = safeGetElementById('image-preview');
const imageMeta = safeGetElementById('image-meta');
const progressCard = safeGetElementById('progress-card');
const progressBar = safeGetElementById('progress-bar');
const progressPercent = safeGetElementById('progress-percent');
const progressStatus = safeGetElementById('progress-status');
const resultsCard = safeGetElementById('results-card');
const extractedTextContainer = safeGetElementById('extracted-text-container');
const ocrReviewWarning = safeGetElementById('ocr-review-warning');
const resultsStats = safeGetElementById('results-stats');
const languageCard = safeGetElementById('language-card');
const languageSelect = safeGetElementById('language-select');
const btnCopy = safeGetElementById('btn-copy');
const btnDownload = safeGetElementById('btn-download');
const btnAddBubble = safeGetElementById('btn-add-bubble');
const btnNewImage = safeGetElementById('btn-new-image');
const btnUploadClean = safeGetElementById('btn-upload-clean');
const cleanFileInput = safeGetElementById('clean-file-input');
const btnToggleClean = safeGetElementById('btn-toggle-clean');
const toast = safeGetElementById('toast');
const toastMessage = safeGetElementById('toast-message');

// --- Feature Flags ---
const DEBUG_OCR = false;
const DEBUG_BATCH_TRANSLATION = true;
const ENABLE_KOREAN_OCR_CORRECTIONS = true;
const ENABLE_NON_WHITE_BUBBLES = false; // Experimental: set true to detect gray/beige/tinted bubbles

// --- Translation DOM References ---
const translateCard = safeGetElementById('translate-card');
const translateEngine = safeGetElementById('translate-engine');
const ollamaModelField = safeGetElementById('ollama-model-field');
const ollamaModel = safeGetElementById('ollama-model');
const openrouterModelField = safeGetElementById('openrouter-model-field');
const openrouterModel = safeGetElementById('openrouter-model');
const openrouterReasoningField = safeGetElementById('openrouter-reasoning-field');
const openrouterReasoning = safeGetElementById('openrouter-reasoning');
const translateNeedsReview = safeGetElementById('translate-needs-review');
const translateTarget = safeGetElementById('translate-target');
const btnTranslate = safeGetElementById('btn-translate');
const translateBtnText = safeGetElementById('translate-btn-text');
const translateIconSend = safeGetElementById('translate-icon-send');
const translateSpinner = safeGetElementById('translate-spinner');
const btnCopyTranslation = safeGetElementById('btn-copy-translation');
const ollamaStatusContainer = safeGetElementById('ollama-status-container');
const ollamaStatusDot = safeGetElementById('ollama-status-dot');
const ollamaStatusText = safeGetElementById('ollama-status-text');
const openrouterStatusContainer = safeGetElementById('openrouter-status-container');
const openrouterStatusDot = safeGetElementById('openrouter-status-dot');
const openrouterStatusText = safeGetElementById('openrouter-status-text');

// Glossary DOM References
const glossaryHeader = safeGetElementById('glossary-header');
const glossaryBody = safeGetElementById('glossary-body');
const glossaryChevron = safeGetElementById('glossary-chevron');
const glossaryList = safeGetElementById('glossary-list');
const btnAddGlossaryTerm = safeGetElementById('btn-add-glossary-term');
const btnExportGlossary = safeGetElementById('btn-export-glossary');
const btnImportGlossary = safeGetElementById('btn-import-glossary');
const glossaryImportInput = safeGetElementById('glossary-import-input');
const qualityReportPanel = safeGetElementById('quality-report-panel');
const btnSaveProject = safeGetElementById('btn-save-project');
const btnLoadProject = safeGetElementById('btn-load-project');
const projectLoadInput = safeGetElementById('project-load-input');
const ollamaContextSettings = safeGetElementById('ollama-context-settings');
const ollamaContextMode = safeGetElementById('ollama-context-mode');
const ollamaNearbyControls = safeGetElementById('ollama-nearby-controls');
const ollamaPrevCount = safeGetElementById('ollama-prev-count');
const ollamaNextCount = safeGetElementById('ollama-next-count');
const ollamaGroupSize = safeGetElementById('ollama-group-size');

// Batch Mode DOM References
const btnRunBatchOcr = safeGetElementById('btn-run-batch-ocr');
const btnRunBatchTranslate = safeGetElementById('btn-run-batch-translate');
const btnRunBatchExport = safeGetElementById('btn-run-batch-export');
const batchControlsPanel = safeGetElementById('batch-controls-panel');
const batchOcrEngine = safeGetElementById('batch-ocr-engine');
const pageNavStrip = safeGetElementById('page-nav-strip');
const pageNavLabel = safeGetElementById('page-nav-label');
const btnPagePrev = safeGetElementById('btn-page-prev');
const btnPageNext = safeGetElementById('btn-page-next');
const btnBatchSelectFiles = safeGetElementById('btn-batch-select-files');
const batchAddFilesInput = safeGetElementById('batch-add-files-input');
const batchSummaryContainer = safeGetElementById('batch-summary-container');
const batchOcrSpinner = safeGetElementById('batch-ocr-spinner');
const batchTranslationSpinner = safeGetElementById('batch-translation-spinner');
const btnCopyBatchTranslation = safeGetElementById('btn-copy-batch-translation');
const btnBatchPageOverview = safeGetElementById('btn-batch-page-overview');
const batchPageOverviewOverlay = safeGetElementById('batch-page-overview-overlay');

const ollamaUseToriiDraft = safeGetElementById('ollama-use-torii-draft');
const ollamaUseAcceptedTranslations = safeGetElementById('ollama-use-accepted-translations');

const translationWorkspaceList = safeGetElementById('translation-workspace-list');
const translationTextContainer = translationWorkspaceList; 
const summaryTotal = safeGetElementById('summary-total');
const summaryEligible = safeGetElementById('summary-eligible');
const summaryTorii = safeGetElementById('summary-torii');
const summaryTranslated = safeGetElementById('summary-translated');
const summaryMissing = safeGetElementById('summary-missing');
const btnPolishAll = safeGetElementById('btn-polish-all');
const btnPolishAllText = safeGetElementById('btn-polish-all-text');
const polishMode = safeGetElementById('polish-mode');
const btnApplyAllPolish = safeGetElementById('btn-apply-all-polish');
const pagePolishOptions = safeGetElementById('page-polish-options');
const pagePolishUseKorean = safeGetElementById('page-polish-use-korean');
const pagePolishUseDrafts = safeGetElementById('page-polish-use-drafts');

// --- Overlay / Typesetting DOM References ---
const overlayCard = safeGetElementById('overlay-card');
const textOverlayContainer = safeGetElementById('text-overlay-container');
const btnAddManualBubble = safeGetElementById('btn-add-manual-bubble');
const manualBubblePreset = safeGetElementById('manual-bubble-preset');
const manualBubblesList = safeGetElementById('manual-bubbles-list');
const overlayFont = safeGetElementById('overlay-font');
const overlayColor = safeGetElementById('overlay-color');
const overlayStroke = safeGetElementById('overlay-stroke');
const modeEdit = safeGetElementById('mode-edit');
const modeTrans = safeGetElementById('mode-trans');
const modeClean = safeGetElementById('mode-clean');
const btnResetOverlay = safeGetElementById('btn-reset-overlay');
const btnResetStyle = safeGetElementById('btn-reset-style');
const exportCard = safeGetElementById('export-card');
const imagePreviewContainer = safeGetElementById('image-preview-container');
const imagePreviewWrapper = safeGetElementById('image-preview-wrapper');
const manualBubbleContainer = safeGetElementById('manual-bubble-container');
const textLayerFilter = safeGetElementById('text-layer-filter');
const textLayersList = safeGetElementById('text-layers-list');

// --- Typography Controls ---
const fontSizeAuto = safeGetElementById('font-size-auto');
const fontSizeSlider = safeGetElementById('font-size-slider');
const fontSizeValue = safeGetElementById('font-size-value');
const lineHeightSlider = safeGetElementById('line-height-slider');
const lineHeightValue = safeGetElementById('line-height-value');
const letterSpacingSlider = safeGetElementById('letter-spacing-slider');
const letterSpacingValue = safeGetElementById('letter-spacing-value');
const outlineWidthSlider = safeGetElementById('outline-width-slider');
const outlineWidthValue = safeGetElementById('outline-width-value');
const btnBold = safeGetElementById('btn-bold');
const btnItalic = safeGetElementById('btn-italic');
const btnApplySelected = safeGetElementById('btn-apply-selected');
const btnApplyAll = safeGetElementById('btn-apply-all');

// --- Torii Auto Clean ---
const btnApplyTorii = safeGetElementById('btn-apply-torii');
const toriiBtnText = safeGetElementById('torii-btn-text');
const toriiStatus = safeGetElementById('torii-status');

// --- OCR Controls DOM References ---
const ocrControlsCard = safeGetElementById('ocr-controls-card');
const longImageHint = safeGetElementById('long-image-hint');
const ocrModeAuto = safeGetElementById('ocr-mode-auto');
const ocrModeManual = safeGetElementById('ocr-mode-manual');
const cutLineControls = safeGetElementById('cut-line-controls');
const btnAddCutLine = safeGetElementById('btn-add-cut-line');
const btnClearCutLines = safeGetElementById('btn-clear-cut-lines');
const cutLineCountEl = safeGetElementById('cut-line-count');
const btnRunOcr = safeGetElementById('btn-run-ocr');
const runOcrBtnText = safeGetElementById('run-ocr-btn-text');
const cutLinesContainer = safeGetElementById('cut-lines-container');

// --- Torii State ---
let toriiCleanedImage = null;
let lastToriiCredits = null;
let toriiCleanedCacheKey = null;
let toriiTextObjects = [];

// --- Grok Status DOM References ---
const grokStatusContainer = safeGetElementById('grok-status-container');
const grokStatusDot = safeGetElementById('grok-status-dot');
const grokStatusText = safeGetElementById('grok-status-text');
const autoInpaintToggle = safeGetElementById('auto-inpaint-toggle');

// --- Per-Bubble Style State ---
let selectedBubbleId = null;

// --- Zoom DOM References ---
const btnZoomIn = safeGetElementById('btn-zoom-in');
const btnZoomOut = safeGetElementById('btn-zoom-out');
const btnZoomReset = safeGetElementById('btn-zoom-reset');
const zoomDisplay = safeGetElementById('zoom-display');

// --- State ---
let currentFile = null;
let isProcessing = false;
let isTranslating = false;
let originalImageSrc = null;
let cleanImageSrc = null;
let showingCleanImage = false;
let ocrData = null;
let zoomLevel = 1;
let bubbles = []; // Array to store bubble objects { id, element, originalText, translatedText, bbox }
const scratchCanvas = document.createElement('canvas'); // Offscreen canvas for project restore/reset
let glossaryTerms = [];
let manualTypesettingBubbles = [];
let isAddingManualTypeBubble = false;
let translationMap = new Map(); // Map original text lines to translated lines
let cutLines = []; // Array of { id, naturalY } — Y positions in original image pixel coordinates
window.chapterContext = ''; // Rolling cross-page context summary for batch mode
const DEFAULT_GLOSSARY_TERMS = [
  { id: Date.now() + 1, source: "정안궁", target: "Jeong-an Palace", type: "place", protected: true, notes: "" },
  { id: Date.now() + 2, source: "폐하", target: "His Majesty / Your Majesty", type: "honorific", protected: true, notes: "Use depending on speaker direction." },
  { id: Date.now() + 3, source: "조회", target: "morning audience", type: "term", protected: true, notes: "" }
];

function loadGlossary() {
  const saved = localStorage.getItem("lensocr_glossary_terms");
  if (saved) {
    try {
      glossaryTerms = JSON.parse(saved);
    } catch (e) {
      console.error("Failed to load glossary from localStorage", e);
      glossaryTerms = [...DEFAULT_GLOSSARY_TERMS];
    }
  } else {
    glossaryTerms = [...DEFAULT_GLOSSARY_TERMS];
    saveGlossary();
  }
}

function saveGlossary() {
  localStorage.setItem("lensocr_glossary_terms", JSON.stringify(glossaryTerms));
  if (typeof refreshQualityReport === "function") refreshQualityReport();
}

function getGlossaryWarningsForBubble(bubble, polished) {
  const warnings = [];
  const o = (bubble.translatedText || "").toLowerCase();
  const p = (polished || "").toLowerCase();

  for (const term of glossaryTerms) {
    if (!term.protected || !term.target) continue;
    
    const targets = term.target.split('/').map(t => t.trim().toLowerCase()).filter(Boolean);
    const originalHasTerm = targets.some(t => o.includes(t));
    if (originalHasTerm) {
      const polishedHasTerm = targets.some(t => p.includes(t));
      if (!polishedHasTerm) {
        warnings.push(`Polish may have changed protected term: ${term.target}`);
      }
    }
  }
  return warnings;
}

// --- Project Management ---

function buildProjectState() {
  const naturalWidth = imagePreview.naturalWidth || 800;
  const naturalHeight = imagePreview.naturalHeight || 600;
  const fileName = (currentFile ? currentFile.name : null) || imagePreview.dataset.originalName || "project.png";
  
  return {
    version: 1,
    savedAt: new Date().toISOString(),
    image: {
      name: fileName,
      width: naturalWidth,
      height: naturalHeight,
      srcDataUrl: imagePreview.dataset.originalSrc || imagePreview.src
    },
    torii: {
      cleanedImage: toriiCleanedImage || null,
      credits: lastToriiCredits || null
    },
    bubbles: bubbles.map(b => {
      // Create a copy without DOM elements and UI refs
      const { element, contentElement, coverElement, handleElement, uiExtractedText, uiTranslationText, ...rest } = b;
      return rest;
    }),
    manualTypesettingBubbles: manualTypesettingBubbles.map(b => {
      const { element, contentElement, ...rest } = b;
      return rest;
    }),
    glossaryTerms,
    ui: {
      targetLanguage: translateTarget.value,
      selectedEngine: translateEngine.value,
      selectedOllamaModel: ollamaModel.value,
      overlayMode: document.querySelector('input[name="overlay_mode"]:checked')?.value || 'both',
      zoom: zoomLevel
    }
  };
}

async function saveProjectJson() {
  try {
    const state = buildProjectState();
    const json = JSON.stringify(state, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    
    const a = document.createElement('a');
    a.href = url;
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    a.download = `lensocr-project-${timestamp}.json`;
    a.click();
    
    URL.revokeObjectURL(url);
    showToast('Project saved.', 'success');
  } catch (err) {
    console.error('[Project] Save failed:', err);
    showToast('Failed to save project: ' + err.message, 'error');
  }
}

async function loadProjectJson(file) {
  if (!file) return;
  
  try {
    const text = await file.text();
    const state = JSON.parse(text);
    
    if (!state.version || !state.image || !state.image.srcDataUrl) {
      throw new Error('Invalid project file format.');
    }
    
    await restoreProjectState(state);
    showToast('Project loaded successfully.', 'success');
  } catch (err) {
    console.error('[Project] Load failed:', err);
    showToast('Failed to load project: ' + err.message, 'error');
  }
}

async function restoreProjectState(state) {
  // 1. Clear current state safely
  resetToUpload();
  
  // 2. Restore Image
  const img = new Image();
  await new Promise((resolve, reject) => {
    img.onload = resolve;
    img.onerror = () => reject(new Error("Failed to load image from project data."));
    img.src = state.image.srcDataUrl;
  });
  
  imagePreview.src = state.image.srcDataUrl;
  imagePreview.dataset.originalSrc = state.image.srcDataUrl;
  imagePreview.dataset.originalName = state.image.name;
  
  scratchCanvas.width = img.naturalWidth;
  scratchCanvas.height = img.naturalHeight;
  const ctx = scratchCanvas.getContext('2d');
  ctx.drawImage(img, 0, 0);
  
  // 3. Restore Torii
  if (state.torii) {
    toriiCleanedImage = state.torii.cleanedImage;
    lastToriiCredits = state.torii.credits;
    if (toriiCleanedImage) {
      imagePreview.src = toriiCleanedImage;
      if (toriiStatus) {
        const creditsMsg = lastToriiCredits !== null ? ` (${lastToriiCredits} credits remaining)` : '';
        toriiStatus.textContent = `✓ Auto clean applied${creditsMsg}`;
        toriiStatus.style.color = 'rgba(0,200,150,0.8)';
      }
    }
  }
  
  // 4. Restore Glossary
  if (state.glossaryTerms) {
    glossaryTerms = state.glossaryTerms;
    localStorage.setItem("lensocr_glossary_terms", JSON.stringify(glossaryTerms));
    renderGlossary();
  }
  
  // 5. Restore UI Settings
  if (state.ui) {
    if (translateTarget) translateTarget.value = state.ui.targetLanguage || 'en';
    if (translateEngine) translateEngine.value = state.ui.selectedEngine || 'ollama';
    if (ollamaModel) ollamaModel.value = state.ui.selectedOllamaModel || 'llama3';
    zoomLevel = state.ui.zoom || 1;
    
    const modeRadio = document.querySelector(`input[name="overlay_mode"][value="${state.ui.overlayMode}"]`);
    if (modeRadio) {
      modeRadio.checked = true;
      modeRadio.dispatchEvent(new Event('change'));
    }
  }
  
  // 6. Restore Bubbles
  bubbles = []; // Ensure clear
  extractedTextContainer.innerHTML = '';
  translationTextContainer.innerHTML = '';
  textOverlayContainer.innerHTML = '';

  (state.bubbles || []).forEach(b => {
    // Fill defaults for compatibility
    if (!b.translationCandidates) b.translationCandidates = initBubbleTranslation(null);
    
    const bubbleObj = {
      originalText: '',
      translatedText: '',
      translationError: null,
      sourceType: 'manual_ocr',
      ocrStatus: 'needsReview',
      reviewed: false,
      ocrIssues: [],
      translationCandidates: { ollama: {status: 'idle', text: ''}, gemini: {status: 'idle', text: ''}, polish: {status: 'idle', text: ''}, manual: {status: 'idle', text: ''} },
      ...b
    };
    
    bubbles.push(bubbleObj);
    setupBubbleEvents(bubbleObj);
  });
  
  // 7. Restore Manual Typesetting Bubbles
  manualTypesettingBubbles = [];
  (state.manualTypesettingBubbles || []).forEach(mb => {
    manualTypesettingBubbles.push(mb);
    renderManualTypesettingBubble(mb);
  });
  
  // 8. Rebuild UI
  processingPanel.classList.remove('hidden');
  uploadZone.classList.add('hidden');
  heroSection.style.display = 'none';
  
  // Unlock steps
  resultsCard.classList.remove('disabled');
  resultsCard.classList.add('active');
  safeGetElementById('step-2-body').classList.remove('hidden');
  translateCard.classList.remove('disabled');
  translateCard.classList.add('active');
  safeGetElementById('step-3-body').classList.remove('hidden');
  overlayCard.classList.remove('disabled');
  overlayCard.classList.add('active');
  safeGetElementById('step-4-body').classList.remove('hidden');
  if (exportCard) {
    exportCard.classList.remove('disabled');
    exportCard.classList.add('active');
    safeGetElementById('step-5-body').classList.remove('hidden');
  }

  renderTranslationWorkspace();
  updateOCRSummaryStats();
  updateTranslationSummary();
  updateOverlayText();
  if (typeof renderManualBubblesList === 'function') renderManualBubblesList();
  if (typeof renderTextLayersPreview === 'function') renderTextLayersPreview();
  if (typeof refreshQualityReport === 'function') refreshQualityReport();
}

// --- Quality Report ---
function buildExportQualityReport() {
  const summary = {
    totalBubbles: bubbles.length,
    reviewed: bubbles.filter(b => b.reviewed || b.ocrStatus === 'ok').length,
    needsReview: bubbles.filter(b => b.ocrStatus === 'needsReview').length,
    rejected: bubbles.filter(b => b.ocrStatus === 'rejected').length,
    skipped: bubbles.filter(b => b.skipTranslation).length,
    missingTranslations: bubbles.filter(b => !b.translatedText && b.ocrStatus !== 'rejected' && !b.skipTranslation).length,
    translated: bubbles.filter(b => b.translatedText).length,
    polishWarnings: bubbles.filter(b => b.translationCandidates?.polish?.warning).length,
    unappliedPolish: bubbles.filter(b => {
      const p = b.translationCandidates?.polish;
      return p?.status === 'done' && p?.text && p?.text.trim() !== (b.translatedText || '').trim() && !p?.warning;
    }).length,
    glossaryWarnings: 0, // calculated below
    ollamaErrors: bubbles.filter(b => b.translationCandidates?.ollama?.status === 'error' || b.translationError).length,
    manualTextBubbles: manualTypesettingBubbles.length,
    hasToriiCleanedImage: !!toriiCleanedImage
  };

  const issues = [];

  bubbles.forEach((b, idx) => {
    const bubbleName = `Bubble ${idx + 1}`;

    // A. Missing translation
    if (b.ocrStatus !== 'rejected' && !b.skipTranslation && !b.translatedText) {
      issues.push({
        severity: "critical",
        bubbleId: b.id,
        title: "Missing final translation",
        message: `${bubbleName} has no final translation and will not appear in the final image.`,
        actionLabel: "Go to Translate",
        actionTarget: "translate-card"
      });
    }

    // B. Needs Review
    if (b.ocrStatus === 'needsReview' || b.needsReview) {
      issues.push({
        severity: "critical",
        bubbleId: b.id,
        title: "OCR bubble still needs review",
        message: `${bubbleName} must be reviewed before export.`,
        actionLabel: "Go to Review",
        actionTarget: "results-card"
      });
    }

    // C. Rejected / skipped
    if (b.ocrStatus === 'rejected' || b.skipTranslation) {
      issues.push({
        severity: "info",
        bubbleId: b.id,
        title: "Bubble is rejected/skipped",
        message: `${bubbleName} will not be translated/exported as final OCR text.`
      });
    }

    // D. Errors
    if (b.translationError || b.translationCandidates?.ollama?.status === 'error' || b.translationCandidates?.gemini?.status === 'error' || b.translationCandidates?.polish?.status === 'error') {
      const errMsg = b.translationError || b.translationCandidates?.ollama?.error || b.translationCandidates?.polish?.error || "Unknown error";
      issues.push({
        severity: "warning",
        bubbleId: b.id,
        title: "Translation or polish error",
        message: `${bubbleName}: ${errMsg}`,
        actionLabel: "Go to Translate",
        actionTarget: "translate-card"
      });
    }

    // E. Polish warnings
    const pWarning = b.translationCandidates?.polish?.warning;
    if (pWarning) {
      issues.push({
        severity: "warning",
        bubbleId: b.id,
        title: "Polish suggestion has warning",
        message: `${bubbleName}: ${pWarning}`,
        actionLabel: "Go to Translate",
        actionTarget: "translate-card"
      });
    }

    // F. Unapplied polish
    const p = b.translationCandidates?.polish;
    if (p?.status === 'done' && p?.text && p?.text.trim() !== (b.translatedText || '').trim() && !p?.warning) {
      issues.push({
        severity: "info",
        bubbleId: b.id,
        title: "Valid polish suggestion not applied",
        message: `${bubbleName} has a valid polish suggestion that differs from the current text.`,
        actionLabel: "Go to Translate",
        actionTarget: "translate-card"
      });
    }

    // G. Glossary consistency
    glossaryTerms.forEach(term => {
      if (b.originalText.includes(term.source)) {
        const targets = term.target.split('/').map(t => t.trim().toLowerCase()).filter(Boolean);
        const hasInFinal = targets.some(t => (b.translatedText || "").toLowerCase().includes(t));
        if (!hasInFinal) {
          summary.glossaryWarnings++;
          issues.push({
            severity: "warning",
            bubbleId: b.id,
            title: "Glossary term consistency",
            message: `${bubbleName}: Source contains '${term.source}' but translation is missing '${term.target}'.`,
            actionLabel: "Go to Translate",
            actionTarget: "translate-card"
          });
        }
      }
    });
  });

  // H. Torii Clean
  if (toriiCleanedImage) {
    issues.push({
      severity: "info",
      title: "Torii cleaned image active",
      message: "Export will use the Torii cleaned image as the base."
    });
  } else {
    issues.push({
      severity: "info",
      title: "Torii Auto Clean not applied",
      message: "Export will use the original image or local fallback cleanup patches."
    });
  }

  // I. Manual text
  if (manualTypesettingBubbles.length > 0) {
    issues.push({
      severity: "info",
      title: "Manual text bubbles included",
      message: `${manualTypesettingBubbles.length} manual visual text bubbles will be included in the export.`
    });
  }

  return { summary, issues };
}

function renderQualityReport(report) {
  if (!qualityReportPanel) return;

  const hasCritical = report.issues.some(iss => iss.severity === 'critical');
  const hasWarning = report.issues.some(iss => iss.severity === 'warning');
  
  let statusText = "Ready to Export";
  let statusClass = "status-ok";
  if (hasCritical) {
    statusText = "Critical Issues Found";
    statusClass = "status-rejected";
  } else if (hasWarning) {
    statusText = "Needs Attention";
    statusClass = "status-review";
  }

  qualityReportPanel.innerHTML = `
    <div class="panel-card-header" style="padding: 0; margin-bottom: 12px;">
      <div class="panel-card-title" style="font-size: 0.9rem;">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>
        <span>Quality Report</span>
      </div>
      <span class="review-status-badge ${statusClass}" style="font-size: 0.7rem; padding: 4px 10px;">${statusText}</span>
    </div>

    <div class="translation-summary-panel" style="margin-bottom: 16px; background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.05);">
      <div class="summary-item">
        <span class="summary-label">Bubbles</span>
        <span class="summary-value">${report.summary.totalBubbles}</span>
      </div>
      <div class="summary-item">
        <span class="summary-label">Missing</span>
        <span class="summary-value" style="color: ${report.summary.missingTranslations > 0 ? 'var(--error)' : 'inherit'}">${report.summary.missingTranslations}</span>
      </div>
      <div class="summary-item">
        <span class="summary-label">Needs Rev.</span>
        <span class="summary-value" style="color: ${report.summary.needsReview > 0 ? 'var(--error)' : 'inherit'}">${report.summary.needsReview}</span>
      </div>
      <div class="summary-item">
        <span class="summary-label">Warnings</span>
        <span class="summary-value" style="color: ${hasWarning ? 'var(--warning)' : 'inherit'}">${report.issues.filter(i => i.severity === 'warning').length}</span>
      </div>
    </div>

    <div class="quality-issues-list" style="display: flex; flex-direction: column; gap: 8px; max-height: 300px; overflow-y: auto; padding-right: 4px;">
      ${report.issues.map(iss => {
        let icon = 'ℹ️';
        let color = 'var(--text-secondary)';
        if (iss.severity === 'critical') { icon = '🛑'; color = 'var(--error)'; }
        if (iss.severity === 'warning') { icon = '⚠️'; color = 'var(--warning)'; }

        return `
          <div class="quality-issue-item" style="padding: 10px; background: rgba(255,255,255,0.02); border: 1px solid rgba(255,255,255,0.05); border-radius: 6px; border-left: 3px solid ${color};">
            <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 4px;">
              <div style="font-weight: 600; font-size: 0.75rem; color: ${color};">${icon} ${iss.title}</div>
              ${iss.actionLabel ? `<button class="btn-ghost" style="font-size: 0.65rem; padding: 2px 6px; color: var(--accent-primary);" onclick="navigateToQualityAction('${iss.actionTarget}', '${iss.bubbleId}')">${iss.actionLabel}</button>` : ''}
            </div>
            <div style="font-size: 0.72rem; color: var(--text-secondary); line-height: 1.4;">${iss.message}</div>
          </div>
        `;
      }).join('')}
      ${report.issues.length === 0 ? '<div style="text-align: center; padding: 20px; font-size: 0.8rem; color: var(--text-secondary);">No issues found. Everything looks good!</div>' : ''}
    </div>
  `;
}

function navigateToQualityAction(targetId, bubbleId) {
  const target = safeGetElementById(targetId);
  if (!target) return;
  
  target.scrollIntoView({ behavior: 'smooth', block: 'center' });
  
  // Highlighting
  if (bubbleId) {
    const bubble = bubbles.find(b => b.id === bubbleId);
    if (bubble) {
      if (useStore) useStore.getState().setSelectedBubbleId(bubbleId);
    }
  }
}

function refreshQualityReport() {
  const report = buildExportQualityReport();
  renderQualityReport(report);
}

loadGlossary();
// --- Helpers ---
function formatFileSize(bytes) {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

function showToast(message, type = 'default') {
  toastMessage.textContent = message;
  toast.className = 'toast show ' + type;
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => {
    toast.className = 'toast hidden';
  }, 3000);
}

// --- Helpers ---
function getBubbleTranslationBlockReason(bubble, includeNeedsReview = false) {
  if (bubble.skipTranslation) return "Skipped";
  if (!bubble.originalText || !bubble.originalText.trim()) return "Empty source text";
  if (bubble.ocrStatus === "rejected") return "Rejected";
  if (bubble.sourceType === "torii_ocr" && !bubble.reviewed) return "Torii OCR not reviewed";
  if (bubble.sourceType === "manual_ocr" && !bubble.reviewed) return "Manual OCR not reviewed";
  if (bubble.manuallyAdded && !bubble.reviewed) return "Manual OCR not reviewed";
  if (bubble.ocrStatus === "needsReview" && !includeNeedsReview) return "Needs Review";
  return "";
}

function initBubbleTranslation(bubble) {
  // When called without a bubble (or null), return a fresh default candidates object
  if (!bubble) {
    return {
      torii: { text: "", status: "empty", error: "" },
      ollama: { text: "", status: "idle", error: "" },
      gemini: { text: "", status: "idle", error: "" },
      manual: { text: "", status: "idle" },
      polish: { text: "", status: "idle", error: "", warning: "", source: "" }
    };
  }

  if (!bubble.translationCandidates) {
    bubble.translationCandidates = {
      torii: {
        text: bubble.toriiTranslatedText || "",
        status: bubble.toriiTranslatedText ? "available" : "empty",
        error: ""
      },
      ollama: {
        text: "",
        status: "idle",
        error: ""
      },
      gemini: {
        text: "",
        status: "idle",
        error: ""
      },
      manual: {
        text: "",
        status: "idle"
      },
      polish: {
        text: "",
        status: "idle",
        error: "",
        warning: "",
        source: ""
      }
    };
  }
  if (bubble.finalTranslationSource === undefined) bubble.finalTranslationSource = "";
  if (bubble.translatedText === undefined) bubble.translatedText = "";
  
  // Sync if torii was already used
  if (bubble.toriiDraftUsed && bubble.toriiTranslatedText) {
    bubble.translatedText = bubble.toriiTranslatedText;
    bubble.finalTranslationSource = "torii";
  }
}

function countWords(text) {
  return text.trim().split(/\s+/).filter(w => w.length > 0).length;
}

function countLines(text) {
  return text.split('\n').filter(l => l.trim().length > 0).length;
}

// --- OCR Status Evaluation ---
function evaluateOCRStatus(best, bbox) {
  const issues = [];
  let status = 'ok';

  const text = best.text || '';
  const metrics = best.metrics || {};
  
  if (looksLikeNonKoreanContamination(text)) {
    issues.push('Latin contamination');
  }
  
  if (best.score < 20 && best.score > 0) {
    issues.push('Low OCR score');
  }
  
  if (metrics.garbageRatio > 0.3) {
    issues.push('Too much noise');
  }
  
  if (metrics.singleSyllableLines >= 2) {
    issues.push('Isolated syllables');
  }
  
  const symbolRatio = (text.match(/[^가-힣a-zA-Z0-9\s]/g) || []).length / Math.max(1, text.replace(/\s+/g, '').length);
  if (symbolRatio > 0.4) {
    issues.push('Symbol-heavy');
  }
  
  if (text.length < 3 && !metrics.hasRealWordBoxes) {
    issues.push('Too short');
  }

  const bw = bbox.x1 - bbox.x0;
  const bh = bbox.y1 - bbox.y0;
  if (bw > 100 && bh > 100 && text.replace(/\s+/g, '').length < 4) {
    issues.push('Suspiciously short');
  }

  if (issues.length > 0) {
    status = 'needsReview';
  }

  return { status, issues };
}

// --- Upload Handling ---
uploadZone.addEventListener('click', () => {
  if (!isProcessing) fileInput.click();
});

uploadZone.addEventListener('dragover', (e) => {
  e.preventDefault();
  e.stopPropagation();
  uploadZone.classList.add('drag-over');
});

uploadZone.addEventListener('dragleave', (e) => {
  e.preventDefault();
  e.stopPropagation();
  uploadZone.classList.remove('drag-over');
});

uploadZone.addEventListener('drop', async (e) => {
  e.preventDefault();
  e.stopPropagation();
  uploadZone.classList.remove('drag-over');

  const files = e.dataTransfer.files;
  if (files.length === 0) return;

  // Multi-file drop → batch mode
  const imageFiles = Array.from(files).filter(f => f.type.startsWith('image/'));
  if (imageFiles.length > 1) {
    await startBatchMode(imageFiles);
    return;
  }

  // Single file → legacy mode
  if (files.length > 0) {
    handleFile(files[0]);
  }
});

fileInput.addEventListener('change', async (e) => {
  if (e.target.files.length === 0) return;

  // Multi-file selection → batch mode
  const imageFiles = Array.from(e.target.files).filter(f => f.type.startsWith('image/'));
  if (imageFiles.length > 1) {
    await startBatchMode(imageFiles);
    fileInput.value = '';
    return;
  }

  // Single file → legacy mode
  handleFile(e.target.files[0]);
});

// --- New Image Button ---
btnNewImage.addEventListener('click', () => {
  if (!isProcessing) {
    resetToUpload();
  }
});

// --- Upload Clean Image ---
if (btnUploadClean && cleanFileInput && btnToggleClean) {
  btnUploadClean.addEventListener('click', () => cleanFileInput.click());

  cleanFileInput.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const validTypes = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
    if (!validTypes.includes(file.type)) {
      showToast('Please upload a valid image file (PNG, JPG, WEBP)', 'error');
      return;
    }

    const reader = new FileReader();
    reader.onload = (re) => {
      const cleanImg = new Image();
      cleanImg.onload = () => {
        // Strict Validation
        const origW = imagePreview.naturalWidth;
        const origH = imagePreview.naturalHeight;
        const cleanW = cleanImg.naturalWidth;
        const cleanH = cleanImg.naturalHeight;
        
        if (cleanW !== origW || cleanH !== origH) {
          showToast(`Exact dimension match required! Original: ${origW}x${origH}, Clean: ${cleanW}x${cleanH}`, 'error');
          return; // Abort entirely
        }
        
        cleanImageSrc = re.target.result;
        showingCleanImage = true;
        imagePreview.src = cleanImageSrc; // Hot swap
        
        btnToggleClean.classList.remove('hidden');
        btnToggleClean.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg> <span>Show Original</span>`;
        
        showToast('Clean image loaded successfully. Overlays preserved.', 'success');
        cleanFileInput.value = '';
      };
      cleanImg.src = re.target.result;
    };
    reader.readAsDataURL(file);
  });

  btnToggleClean.addEventListener('click', () => {
    if (!cleanImageSrc || !originalImageSrc) return;
    
    showingCleanImage = !showingCleanImage;
    if (showingCleanImage) {
      imagePreview.src = cleanImageSrc;
      btnToggleClean.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg> <span>Show Original</span>`;
    } else {
      imagePreview.src = originalImageSrc;
      btnToggleClean.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg> <span>Show Clean</span>`;
    }
  });
}

// --- File Processing ---
function handleFile(file) {
  const validTypes = ['image/png', 'image/jpeg', 'image/jpg', 'image/bmp', 'image/webp', 'image/tiff'];
  if (!validTypes.includes(file.type)) {
    showToast('Please upload a valid image file (PNG, JPG, BMP, WEBP, TIFF)', 'error');
    return;
  }

  if (file.size > 50 * 1024 * 1024) {
    showToast('File size must be less than 50MB', 'error');
    return;
  }

  currentFile = file;
  showProcessingView(file);
}

function showProcessingView(file) {
  // Hide upload zone and hero
  if (uploadZone) uploadZone.classList.add('hidden');
  if (heroSection) heroSection.style.display = 'none';

  // Show legacy app when file is uploaded via React
  const legacyContent = safeGetElementById('legacy-main-content');
  if (legacyContent) legacyContent.style.display = 'block';

  // Show processing panel
  processingPanel.classList.remove('hidden');
  progressCard.classList.add('hidden');

  // Step 1 active
  ocrControlsCard.classList.remove('disabled');
  ocrControlsCard.classList.add('active');
  safeGetElementById('step-1-body').classList.remove('hidden');

  // Step 2 disabled
  resultsCard.classList.remove('active');
  resultsCard.classList.add('disabled');
  safeGetElementById('step-2-body').classList.add('hidden');
  const s2Actions = safeGetElementById('step-2-actions');
  if (s2Actions) s2Actions.style.display = 'none';

  // Step 3 disabled
  translateCard.classList.remove('active');
  translateCard.classList.add('disabled');
  safeGetElementById('step-3-body').classList.add('hidden');

  // Step 4 disabled
  overlayCard.classList.remove('active');
  overlayCard.classList.add('disabled');
  safeGetElementById('step-4-body').classList.add('hidden');

  // Step 5 disabled
  if (exportCard) {
    exportCard.classList.remove('active');
    exportCard.classList.add('disabled');
    safeGetElementById('step-5-body').classList.add('hidden');
  }

  if (translationWorkspaceList) translationWorkspaceList.innerHTML = '<p class="placeholder-text">No bubbles detected. Run OCR in Step 1 first.</p>';
  
  // Clear manual typesetting bubbles on new image
  if (typeof manualTypesettingBubbles !== 'undefined') {
    manualTypesettingBubbles.forEach(b => {
      if (b.element) b.element.remove();
    });
    manualTypesettingBubbles = [];
  }
  if (typeof renderManualBubblesList === 'function') {
    renderManualBubblesList();
  }

  // Show image preview
  const reader = new FileReader();
  reader.onload = (e) => {
    originalImageSrc = e.target.result;
    cleanImageSrc = null;
    showingCleanImage = false;
    if (btnToggleClean) btnToggleClean.classList.add('hidden');
    
    imagePreview.src = originalImageSrc;

    // Get image dimensions
    const img = new Image();
    img.onload = () => {
      imageMeta.innerHTML = `
        <span>📐 ${img.naturalWidth} × ${img.naturalHeight}px</span>
        <span>📦 ${formatFileSize(file.size)}</span>
        <span>🏷️ ${file.type.split('/')[1].toUpperCase()}</span>
        <span>📄 ${file.name}</span>
      `;
      // Show long image hint for tall webtoons
      if (img.naturalHeight > 2500) {
        longImageHint.classList.remove('hidden');
      } else {
        longImageHint.classList.add('hidden');
      }
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);

  // Reset progress
  progressBar.style.width = '0%';
  progressPercent.textContent = '0%';
  progressStatus.textContent = 'Initializing OCR engine...';

  // Reset Zoom
  resetZoom();
}

// ═══════════════════════════════════════════
// OCR Controls — Mode selector, Cut Lines, Run OCR
// ═══════════════════════════════════════════

// --- OCR Mode Change ---
ocrModeAuto.addEventListener('change', () => {
  cutLineControls.classList.add('hidden');
  cutLinesContainer.innerHTML = '';
  runOcrBtnText.textContent = 'Run OCR';
});

ocrModeManual.addEventListener('change', () => {
  cutLineControls.classList.remove('hidden');
  runOcrBtnText.textContent = 'Run OCR with Cut Lines';
});

// --- Cut Line Management ---
function addCutLine() {
  const naturalH = imagePreview.naturalHeight;
  if (!naturalH) return;

  let defaultY;
  if (cutLines.length === 0) {
    defaultY = Math.round(naturalH / 2);
  } else {
    // Place new line in the largest gap
    const sortedYs = [0, ...cutLines.map(c => c.naturalY).sort((a, b) => a - b), naturalH];
    let maxGap = 0, gapStart = 0, gapEnd = naturalH;
    for (let i = 0; i < sortedYs.length - 1; i++) {
      const gap = sortedYs[i + 1] - sortedYs[i];
      if (gap > maxGap) { maxGap = gap; gapStart = sortedYs[i]; gapEnd = sortedYs[i + 1]; }
    }
    defaultY = Math.round((gapStart + gapEnd) / 2);
  }

  cutLines.push({ id: Date.now(), naturalY: defaultY });
  renderCutLines();
  updateCutLineCount();
}

function removeCutLine(id) {
  cutLines = cutLines.filter(c => c.id !== id);
  renderCutLines();
  updateCutLineCount();
}

function clearAllCutLines() {
  cutLines = [];
  if (cutLinesContainer) cutLinesContainer.innerHTML = '';
  updateCutLineCount();
}

function updateCutLineCount() {
  if (!cutLineCountEl) return;
  const n = cutLines.length;
  cutLineCountEl.textContent = n === 0
    ? 'No cut lines added'
    : `${n} cut line${n > 1 ? 's' : ''} → ${n + 1} slices`;
}

function renderCutLines() {
  cutLinesContainer.innerHTML = '';
  const naturalH = imagePreview.naturalHeight;
  if (!naturalH) return;

  cutLines.forEach(cl => {
    const pct = (cl.naturalY / naturalH) * 100;
    const el = document.createElement('div');
    el.className = 'cut-line';
    el.style.top = `${pct}%`;

    const label = document.createElement('span');
    label.className = 'cut-line-label';
    label.textContent = `y=${cl.naturalY}px`;
    el.appendChild(label);

    const delBtn = document.createElement('button');
    delBtn.className = 'cut-line-delete';
    delBtn.textContent = '×';
    delBtn.addEventListener('click', (e) => { e.stopPropagation(); removeCutLine(cl.id); });
    el.appendChild(delBtn);

    // Drag handling
    let isDragging = false, startClientY = 0, startNaturalY = 0;

    el.addEventListener('mousedown', (e) => {
      if (e.target === delBtn) return;
      isDragging = true;
      startClientY = e.clientY;
      startNaturalY = cl.naturalY;
      el.classList.add('dragging');
      e.preventDefault();
    });

    const onMouseMove = (e) => {
      if (!isDragging) return;
      const containerRect = imagePreviewContainer.getBoundingClientRect();
      const deltaNatural = ((e.clientY - startClientY) / containerRect.height) * naturalH;
      const newY = Math.round(Math.max(20, Math.min(naturalH - 20, startNaturalY + deltaNatural)));
      cl.naturalY = newY;
      el.style.top = `${(newY / naturalH) * 100}%`;
      label.textContent = `y=${newY}px`;
    };

    const onMouseUp = () => {
      if (isDragging) { isDragging = false; el.classList.remove('dragging'); updateCutLineCount(); }
    };

    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
    cutLinesContainer.appendChild(el);
  });
}

// --- Cut Line Button Handlers ---
btnAddCutLine.addEventListener('click', addCutLine);
btnClearCutLines.addEventListener('click', clearAllCutLines);

// --- Run OCR Button ---
btnRunOcr.addEventListener('click', () => {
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
});

// --- Manual Cut Lines OCR ---
async function runOCRWithCutLines(file, cutLineYs) {
  isProcessing = true;
  const store = useStore.getState();
  const jobId = store.queuePipelineJob(PIPELINE_TYPES.OCR, { source: 'local_cutlines' });
  store.startPipelineJob(jobId);
  const startedAt = Date.now();
  const signal = store.getPipelineAbortSignal(jobId);
  store.updatePipelineJob(jobId, { progress: 10, message: 'Initializing local OCR engine...', indeterminate: true });
  
  try {
    const worker = await createWorker('kor', 1, {
      logger: (m) => { if (m.status) updateProgress(m); }
    });
    await worker.setParameters({ tessedit_pageseg_mode: '11', preserve_interword_spaces: '1' });

    const imgUrl = URL.createObjectURL(file);
    const img = new Image();
    await new Promise(resolve => { img.onload = resolve; img.src = imgUrl; });

    const fullCanvas = document.createElement('canvas');
    fullCanvas.width = img.naturalWidth;
    fullCanvas.height = img.naturalHeight;
    const fctx = fullCanvas.getContext('2d', { willReadFrequently: true });
    fctx.drawImage(img, 0, 0);

    // Build slice ranges from sorted cut lines
    const sortedCuts = [...cutLineYs].sort((a, b) => a - b).filter(y => y > 0 && y < img.naturalHeight);
    const sliceRanges = [];
    let prevY = 0;
    for (const cutY of sortedCuts) {
      if (cutY > prevY) { sliceRanges.push({ startY: prevY, endY: cutY }); prevY = cutY; }
    }
    sliceRanges.push({ startY: prevY, endY: img.naturalHeight });

    console.table(sliceRanges.map((s, i) => ({ slice: i + 1, startY: s.startY, endY: s.endY, height: s.endY - s.startY })));

    // Detect bubble regions per slice
    let allRegions = [];
    for (let s = 0; s < sliceRanges.length; s++) {
      const { startY, endY } = sliceRanges[s];
      const sliceH = endY - startY;
      const sliceCanvas = document.createElement('canvas');
      sliceCanvas.width = fullCanvas.width;
      sliceCanvas.height = sliceH;
      const sctx = sliceCanvas.getContext('2d', { willReadFrequently: true });
      sctx.drawImage(fullCanvas, 0, startY, fullCanvas.width, sliceH, 0, 0, fullCanvas.width, sliceH);

      store.updatePipelineJob(jobId, { progress: 20 + Math.round(20 * (s / sliceRanges.length)), message: `Detecting bubbles in slice ${s + 1} of ${sliceRanges.length}...` });
      progressStatus.textContent = `Detecting bubbles in slice ${s + 1} of ${sliceRanges.length}...`;

      const sliceRegions = detectSpeechBubbleRegions(sliceCanvas);

      // Remap local slice coords → global image coords
      sliceRegions.forEach(r => {
        allRegions.push({ x0: r.x0, y0: r.y0 + startY, x1: r.x1, y1: r.y1 + startY });
      });
    }

    // Merge duplicates near slice boundaries
    const regions = mergeOverlappingRegions(allRegions).sort((a, b) => a.y0 - b.y0);

    // OCR each detected region (reuses existing recognizeBestBubbleText)
    let finalData = { lines: [], blocks: [], paragraphs: [], words: [], text: '', preGroupedBubbles: null };

    if (regions.length > 0) {
      let finalBubbles = [];
      let rejectedCount = 0;
      let reviewCount = 0;

      for (let i = 0; i < regions.length; i++) {
        let r = regions[i];
        store.updatePipelineJob(jobId, { progress: 40 + Math.round(50 * (i / regions.length)), message: `OCR on bubble ${i + 1} of ${regions.length}...` });
        progressStatus.textContent = `OCR on bubble ${i + 1} of ${regions.length}...`;
        let crop = cropBubbleCanvas(fullCanvas, r);
        let best = await recognizeBestBubbleText(worker, crop, i + 1);

        if (!best.accepted) {
          rejectedCount++;
          continue;
        }

        const evalResult = evaluateOCRStatus(best, r);
        if (evalResult.status === 'needsReview') {
          console.warn(`[LensOCR] Region ${i + 1} needs review: ${evalResult.issues.join(', ')}`);
          reviewCount++;
        }

        finalBubbles.push({
          id: Date.now() + i,
          text: best.text, originalText: best.text, translatedText: '',
          ocrStatus: evalResult.status,
          ocrIssues: evalResult.issues,
          needsReview: evalResult.status === 'needsReview',
          bbox: { x0: r.x0, y0: r.y0, x1: r.x1, y1: r.y1 }
        });
        finalData.text += best.text + '\n\n';
      }

      finalData.preGroupedBubbles = finalBubbles;

      if (finalBubbles.length > 0) {
        console.table(finalBubbles.map((b, i) => ({
          bubble: i + 1, text: b.originalText.substring(0, 60),
          needsReview: b.needsReview, x0: Math.round(b.bbox.x0), y0: Math.round(b.bbox.y0)
        })));
      }
    } else {
    }

    URL.revokeObjectURL(imgUrl);
    ocrData = finalData;
    displayResults(finalData);
    await worker.terminate();
    
    store.completePipelineJob(jobId, {
      pagesProcessed: 1,
      bubblesProcessed: finalData.preGroupedBubbles ? finalData.preGroupedBubbles.length : 0,
      duration: Date.now() - startedAt,
      output: null
    });
    
    showToast('Text extracted successfully!', 'success');
  } catch (err) {
    if (err.name === 'AbortError') return;
    console.error('OCR Error:', err);
    showToast('OCR processing failed. Please try again.', 'error');
    progressStatus.textContent = 'Error: ' + err.message;
    store.failPipelineJob(jobId, err.message || 'Local OCR failed');
  } finally {
    isProcessing = false;
  }
}


async function getBase64FromFile(file) {
  return new Promise((resolve, reject) => {
    if (!file) return reject(new Error('No file provided'));
    const reader = new FileReader();
    reader.onload = (e) => resolve(e.target.result);
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

async function fetchToriiAutoClean(file, signal) {
  let originalDataUrl = imagePreview.dataset.originalSrc || imagePreview.src;
  if (!originalDataUrl.startsWith('data:')) {
    const tmpCanvas = document.createElement('canvas');
    tmpCanvas.width = imagePreview.naturalWidth;
    tmpCanvas.height = imagePreview.naturalHeight;
    const tmpCtx = tmpCanvas.getContext('2d');
    tmpCtx.drawImage(imagePreview, 0, 0);
    originalDataUrl = tmpCanvas.toDataURL('image/jpeg', 0.95);
  }

  const response = await authFetch('/api/torii/auto-clean', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ image: originalDataUrl }),
    signal
  });

  if (!response.ok) {
    const errData = await response.json().catch(() => ({}));
    throw new Error(errData.error || `HTTP ${response.status}`);
  }

  const data = await response.json();
  if (!data.inpainted) throw new Error('Torii returned no inpainted image.');
  return data;
}

async function runToriiOCR(file) {
  isProcessing = true;
  const store = useStore.getState();
  const jobId = store.queuePipelineJob(PIPELINE_TYPES.OCR, { source: 'torii' });
  store.startPipelineJob(jobId);
  const startedAt = Date.now();
  const signal = store.getPipelineAbortSignal(jobId);
  store.updatePipelineJob(jobId, { progress: 10, message: 'Uploading image...', indeterminate: true });

  try {
    const cacheKey = imagePreview.dataset.originalSrc || imagePreview.src;
    let data;
    if (toriiCleanedImage && toriiTextObjects && toriiCleanedCacheKey === cacheKey) {
      data = { inpainted: toriiCleanedImage, toriiTextObjects: toriiTextObjects };
    } else {
      store.updatePipelineJob(jobId, { message: 'Sending image to Torii...', indeterminate: true });
      progressStatus.textContent = 'Sending image to Torii...';
      data = await fetchToriiAutoClean(file, signal);
    }
    
    store.updatePipelineJob(jobId, { message: 'Processing Torii text objects...', indeterminate: true });
    progressStatus.textContent = 'Processing Torii text objects...';
    toriiCleanedImage = data.inpainted;
    toriiCleanedCacheKey = cacheKey;
    toriiTextObjects = data.toriiTextObjects || [];
    
    if (!imagePreview.dataset.originalSrc) {
      imagePreview.dataset.originalSrc = imagePreview.src;
    }
    imagePreview.src = toriiCleanedImage;
    
    let finalBubbles = [];
    toriiTextObjects.forEach((obj, i) => {
      let x0 = obj.x;
      let y0 = obj.y;
      let x1 = obj.x + (obj.width || 0);
      let y1 = obj.y + (obj.height || 0);
      
      const oText = obj.originalText || obj.original_text || obj.text || "";
      const tText = obj.text || "";
      

      finalBubbles.push({
        id: Date.now() + i,
        sourceType: "torii_ocr",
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
    
    const finalData = { 
      lines: [], blocks: [], paragraphs: [], words: [], 
      text: finalBubbles.map(b => b.originalText).join('\\n\\n'), 
      preGroupedBubbles: finalBubbles 
    };
    
    ocrData = finalData;
    displayResults(finalData);
    
    store.completePipelineJob(jobId, {
      pagesProcessed: 1,
      bubblesProcessed: finalBubbles.length,
      duration: Date.now() - startedAt,
      output: null
    });
    
    showToast('Torii OCR completed!', 'success');
  } catch (err) {
    if (err.name === 'AbortError') return;
    console.error('Torii OCR Error:', err);
    showToast('Torii OCR failed.', 'error');
    progressStatus.textContent = 'Error: ' + err.message;
    store.failPipelineJob(jobId, err.message || 'Torii OCR failed');
  } finally {
    isProcessing = false;
  }
}

async function runHybridOCR(file, localMode) {
  isProcessing = true;
  const store = useStore.getState();
  const jobId = store.queuePipelineJob(PIPELINE_TYPES.OCR, { source: 'hybrid' });
  store.startPipelineJob(jobId);
  store.failPipelineJob(jobId, 'Hybrid mode not implemented yet.');

  showToast('Hybrid mode not implemented yet.', 'error');
  isProcessing = false;
  progressCard.classList.add('hidden');
  ocrControlsCard.classList.remove('hidden');
}

// --- Grok Vision OCR ---
async function runGrokOCR(file) {
  isProcessing = true;
  const store = useStore.getState();
  const jobId = store.queuePipelineJob(PIPELINE_TYPES.OCR, { source: 'grok' });
  store.startPipelineJob(jobId);
  const startedAt = Date.now();
  const signal = store.getPipelineAbortSignal(jobId);
  store.updatePipelineJob(jobId, { progress: 10, message: 'Uploading image...', indeterminate: false });
  try {
    const status = await checkGrokStatus();
    if (!status.ok) {
      throw new Error(status.error || 'Grok API not configured');
    }

    let imageDataUrl = await getBase64FromFile(file);

    let finalData = { lines: [], blocks: [], paragraphs: [], words: [], text: '', preGroupedBubbles: [] };
    
    // Step 1: Detect Bubbles
    progressStatus.textContent = 'Detecting text regions using Grok Vision...';
    progressPercent.textContent = '20%';
    progressBar.style.width = '20%';
    store.updatePipelineJob(jobId, { progress: 20, message: 'Detecting text regions using Grok Vision...' });

    const detectRes = await authFetch('/api/detect-bubbles', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image: imageDataUrl }),
      signal
    });
    
    if (!detectRes.ok) {
      const err = await detectRes.json().catch(()=>({}));
      throw new Error(err.error || 'Bubble detection failed');
    }
    
    const { regions } = await detectRes.json();

    if (regions.length === 0) {
      throw new Error('No text regions detected by Grok Vision.');
    }

    // Step 2: Populate finalData directly from single-pass results
    let rejectedCount = 0;
    
    progressStatus.textContent = 'Running Grok Vision OCR...';
    progressPercent.textContent = '50%';
    progressBar.style.width = '50%';
    store.updatePipelineJob(jobId, { progress: 50, message: 'Running Grok Vision OCR...' });
    
    for (let i = 0; i < regions.length; i++) {
      const r = regions[i];
      const text = r.text || '';

      if (text === '[NO_TEXT]' || !text.trim()) {
        rejectedCount++;
        continue;
      }

      finalData.preGroupedBubbles.push({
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
      finalData.text += text + '\n\n';
    }

    if (rejectedCount > 0) {
    }

    ocrData = finalData;
    displayResults(finalData);
    
    // React State Sync - Success
    store.completePipelineJob(jobId, {
      pagesProcessed: 1,
      bubblesProcessed: finalData.preGroupedBubbles.length,
      duration: Date.now() - startedAt,
      output: null
    });
    
    showToast('Grok Vision OCR completed!', 'success');

  } catch (err) {
    console.log('runGrokOCR catch block. Error name:', err.name, 'message:', err.message);
    if (err.name === 'AbortError') return;
    console.error('Grok OCR Error:', err);
    showToast(`OCR failed: ${err.message}`, 'error');
    progressStatus.textContent = 'Error: ' + err.message;
    
    // React State Sync - Error
    store.failPipelineJob(jobId, err.message || 'Grok OCR failed');
  } finally {
    console.log('runGrokOCR finally block executing!');
    isProcessing = false;
  }
}

// --- Local OCR Processing ---
async function runOCR(file) {
  isProcessing = true;
  const store = useStore.getState();
  const jobId = store.queuePipelineJob(PIPELINE_TYPES.OCR, { source: 'local' });
  store.startPipelineJob(jobId);
  const startedAt = Date.now();
  const signal = store.getPipelineAbortSignal(jobId);
  store.updatePipelineJob(jobId, { progress: 10, message: 'Initializing local OCR engine...', indeterminate: true });

  const lang = safeGetElementById('language-select')?.value || 'kor';

  try {
    const worker = await createWorker(lang, 1, {
      logger: (m) => {
        if (m.status) {
          store.updatePipelineJob(jobId, {
            progress: m.progress ? Math.round(m.progress * 100) : null,
            message: m.status
          });
          updateProgress(m);
        }
      }
    });

    await worker.setParameters({
      tessedit_pageseg_mode: '11',
      preserve_interword_spaces: '1'
    });

    const imgUrl = URL.createObjectURL(file);
    const img = new Image();
    await new Promise(resolve => {
      img.onload = resolve;
      img.src = imgUrl;
    });

    const fullCanvas = document.createElement('canvas');
    fullCanvas.width = img.naturalWidth;
    fullCanvas.height = img.naturalHeight;
    const fctx = fullCanvas.getContext('2d', { willReadFrequently: true });
    fctx.drawImage(img, 0, 0);

    let finalData = { lines: [], blocks: [], paragraphs: [], words: [], text: '', preGroupedBubbles: null };
    
    // --- Long-image visual slicing ---
    // For tall images, split into vertical slices for better bubble detection
    store.updatePipelineJob(jobId, { progress: null, message: 'Detecting speech bubbles visually...', indeterminate: true });
    progressStatus.textContent = 'Detecting speech bubbles visually...';
    const imgW = img.naturalWidth;
    const imgH = img.naturalHeight;
    
    let regions;
    if (imgH > 2500) {
      regions = detectSpeechBubbleRegionsSliced(fullCanvas);
    } else {
      regions = detectSpeechBubbleRegions(fullCanvas);
    }
    
    if (DEBUG_OCR) {
      console.table(regions.map((r, i) => ({
        region: i + 1,
        x0: Math.round(r.x0),
        y0: Math.round(r.y0),
        x1: Math.round(r.x1),
        y1: Math.round(r.y1),
        width: Math.round(r.x1 - r.x0),
        height: Math.round(r.y1 - r.y0)
      })));
    }

    if (regions.length > 0) {
      let finalBubbles = [];
      let rejectedCount = 0;
      let reviewCount = 0;
      
      for (let i = 0; i < regions.length; i++) {
        let r = regions[i];
        store.updatePipelineJob(jobId, { progress: Math.round((i / regions.length) * 100), message: `OCR on bubble ${i + 1} of ${regions.length}...` });
        progressStatus.textContent = `OCR on bubble ${i + 1} of ${regions.length}...`;
        
        try {
          let crop = cropBubbleCanvas(fullCanvas, r);
          let best = await recognizeBestBubbleText(worker, crop, i + 1);

          if (!best.accepted) {
            rejectedCount++;
            continue;
          }
          
          // Check OCR quality and non-Korean contamination
          const evalResult = evaluateOCRStatus(best, r);
          if (evalResult.status === 'needsReview') {
            console.warn(`[LensOCR] Region ${i + 1} flagged for review: ${evalResult.issues.join(', ')}`);
            reviewCount++;
          }
          
          finalBubbles.push({
            id: Date.now() + i,
            text: best.text,
            originalText: best.text,
            translatedText: '',
            ocrStatus: evalResult.status,
            ocrIssues: evalResult.issues,
            needsReview: evalResult.status === 'needsReview',
            bbox: { x0: r.x0, y0: r.y0, x1: r.x1, y1: r.y1 }
          });
          finalData.text += best.text + '\n\n';
        } catch (regionErr) {
          console.error(`[LensOCR] Error processing region ${i + 1}:`, regionErr);
          rejectedCount++;
        }
      }
      
      finalData.preGroupedBubbles = finalBubbles;

      if (DEBUG_OCR || finalBubbles.length > 0) {
        console.table(finalBubbles.map((b, i) => ({
          bubble: i + 1,
          text: b.originalText.substring(0, 60),
          needsReview: b.needsReview || false,
          x0: Math.round(b.bbox.x0),
          y0: Math.round(b.bbox.y0)
        })));
      }
    } else {
      // FULL PAGE OCR FALLBACK

    // Tesseract struggles with very tall images (like Webtoons). Chunk them.
    if (img.naturalHeight > 1500) {
      const fullCanvas = document.createElement('canvas');
      fullCanvas.width = img.naturalWidth;
      fullCanvas.height = img.naturalHeight;
      const fctx = fullCanvas.getContext('2d', { willReadFrequently: true });
      fctx.drawImage(img, 0, 0);
      const imgData = fctx.getImageData(0, 0, fullCanvas.width, fullCanvas.height).data;

      // Helper to find a uniform row for a clean cut
      function getRowVariance(y) {
        let rSum = 0, gSum = 0, bSum = 0;
        let count = fullCanvas.width;
        let offset = y * fullCanvas.width * 4;
        for (let x = 0; x < count; x++) {
          rSum += imgData[offset + x * 4];
          gSum += imgData[offset + x * 4 + 1];
          bSum += imgData[offset + x * 4 + 2];
        }
        let rAvg = rSum / count, gAvg = gSum / count, bAvg = bSum / count;
        let variance = 0;
        for (let x = 0; x < count; x++) {
          let dr = imgData[offset + x * 4] - rAvg;
          let dg = imgData[offset + x * 4 + 1] - gAvg;
          let db = imgData[offset + x * 4 + 2] - bAvg;
          variance += dr * dr + dg * dg + db * db;
        }
        return variance / count;
      }

      const MAX_CHUNK_HEIGHT = 1200;
      const OVERLAP_SEARCH = 300;
      let currentY = 0;
      let chunkIndex = 0;

      while (currentY < fullCanvas.height) {
        if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
        let nextY = currentY + MAX_CHUNK_HEIGHT;
        if (nextY < fullCanvas.height) {
          let minVar = Infinity;
          let bestY = nextY;
          let searchStart = Math.max(currentY + 100, nextY - OVERLAP_SEARCH);
          for (let y = searchStart; y <= nextY; y++) {
            let v = getRowVariance(y);
            if (v < minVar) {
              minVar = v;
              bestY = y;
            }
          }
          nextY = bestY;
        }

        let chunkHeight = nextY - currentY;
        const chunkCanvas = document.createElement('canvas');
        chunkCanvas.width = fullCanvas.width;
        chunkCanvas.height = chunkHeight;
        const cctx = chunkCanvas.getContext('2d');
        cctx.putImageData(fctx.getImageData(0, currentY, fullCanvas.width, chunkHeight), 0, 0);

        store.updatePipelineJob(jobId, { progress: Math.round((currentY / fullCanvas.height) * 100), message: `Processing image segment (${Math.round((currentY / fullCanvas.height) * 100)}%)...` });
        progressStatus.textContent = `Processing image segment (${Math.round((currentY / fullCanvas.height) * 100)}%)...`;

        const { data } = await worker.recognize(chunkCanvas);
        let chunkWords = data.words || [];
        if (chunkWords.length === 0 && data.blocks) {
          data.blocks.forEach(b => {
            if (b.paragraphs) b.paragraphs.forEach(p => {
              if (p.lines) p.lines.forEach(l => {
                if (l.words) chunkWords = chunkWords.concat(l.words);
              });
            });
          });
        }
        

        if (data.text) {
          finalData.text += data.text + '\n';
        }
        
        if (data.lines) {
          data.lines.forEach(line => {
            line.bbox.y0 += currentY;
            line.bbox.y1 += currentY;
            finalData.lines.push(line);
          });
        }
        if (data.blocks) {
          data.blocks.forEach(block => {
            block.bbox.y0 += currentY;
            block.bbox.y1 += currentY;
            finalData.blocks.push(block);
          });
        }
        if (data.paragraphs) {
          data.paragraphs.forEach(para => {
            para.bbox.y0 += currentY;
            para.bbox.y1 += currentY;
            finalData.paragraphs.push(para);
          });
        }
        if (chunkWords.length > 0) {
          chunkWords.forEach(word => {
            let localY0 = word.bbox.y0;
            word.bbox.y0 += currentY;
            word.bbox.y1 += currentY;
            if (DEBUG_OCR) {
            }
            finalData.words.push(word);
          });
        }
        
        currentY = nextY;
        chunkIndex++;
      }
      }
    }

    URL.revokeObjectURL(imgUrl);
    ocrData = finalData;

    // Display results
    displayResults(finalData);

    await worker.terminate();
    
    store.completePipelineJob(jobId, {
      pagesProcessed: 1,
      bubblesProcessed: finalData.preGroupedBubbles ? finalData.preGroupedBubbles.length : 0,
      duration: Date.now() - startedAt,
      output: null
    });
    
    showToast('Text extracted successfully!', 'success');
  } catch (err) {
    if (err.name === 'AbortError') return;
    console.error('OCR Error:', err);
    showToast('OCR processing failed. Please try again.', 'error');
    progressStatus.textContent = 'Error: ' + err.message;
    store.failPipelineJob(jobId, err.message || 'Local OCR failed');
  } finally {
    isProcessing = false;
  }
}

function updateProgress(message) {
  const statusMap = {
    'loading tesseract core': 'Loading OCR engine core...',
    'initializing tesseract': 'Initializing recognition engine...',
    'loading language traineddata': 'Downloading language data...',
    'initializing api': 'Preparing recognition API...',
    'recognizing text': 'Analyzing image & extracting text...',
  };

  const displayStatus = statusMap[message.status] || message.status;
  progressStatus.textContent = displayStatus;

  if (typeof message.progress === 'number') {
    const percent = Math.round(message.progress * 100);
    progressBar.style.width = percent + '%';
    progressPercent.textContent = percent + '%';
  }
}

function updateOCRSummaryStats() {
  const total = bubbles.length;
  const ok = bubbles.filter(b => b.ocrStatus === 'ok').length;
  const needsReview = bubbles.filter(b => b.ocrStatus === 'needsReview').length;
  const rejected = bubbles.filter(b => b.ocrStatus === 'rejected').length;
  const manuallyAdded = bubbles.filter(b => b.manuallyAdded).length;

  resultsStats.innerHTML = `
    <span class="stat">Total: <span class="stat-value">${total}</span></span>
    <span class="stat">OK: <span class="stat-value">${ok}</span></span>
    <span class="stat">Needs Review: <span class="stat-value" style="color:${needsReview > 0 ? '#ffb432' : 'inherit'}">${needsReview}</span></span>
    <span class="stat">Rejected: <span class="stat-value" style="color:${rejected > 0 ? '#ff4757' : 'inherit'}">${rejected}</span></span>
    ${manuallyAdded > 0 ? `<span class="stat">Manual: <span class="stat-value" style="color:var(--accent-primary)">${manuallyAdded}</span></span>` : ''}
  `;

  if (needsReview > 0) {
    ocrReviewWarning.classList.remove('hidden');
  } else {
    ocrReviewWarning.classList.add('hidden');
  }
  
  if (typeof renderTextLayersPreview === 'function') renderTextLayersPreview();
}

function displayResults(data) {
  // Hide progress
  progressCard.classList.add('hidden');

  // Unlock Steps 2-5
  resultsCard.classList.remove('disabled');
  resultsCard.classList.add('active');
  safeGetElementById('step-2-body').classList.remove('hidden');
  const s2Actions = safeGetElementById('step-2-actions');
  if (s2Actions) s2Actions.style.display = 'flex';

  translateCard.classList.remove('disabled');
  translateCard.classList.add('active');
  safeGetElementById('step-3-body').classList.remove('hidden');

  overlayCard.classList.remove('disabled');
  overlayCard.classList.add('active');
  safeGetElementById('step-4-body').classList.remove('hidden');

  if (exportCard) {
    exportCard.classList.remove('disabled');
    exportCard.classList.add('active');
    safeGetElementById('step-5-body').classList.remove('hidden');
  }

  const text = data.text.trim();
  
  
  // Create bubbles from lines and populate containers
  createBubblesFromOCR(data);

  // Stats
  updateOCRSummaryStats();

  if (bubbles.length === 0) {
    extractedTextContainer.innerHTML = '<p class="placeholder-text" style="color: var(--text-tertiary);">No text detected in this image. Try adjusting the language setting or using a clearer image.</p>';
  }

  // --- Auto Inpaint Trigger ---
  if (autoInpaintToggle && autoInpaintToggle.checked && bubbles.length > 0) {
    setTimeout(() => {
      if (typeof btnApplyTorii !== 'undefined' && btnApplyTorii) {
        btnApplyTorii.click();
      }
    }, 500);
  }
}

// --- Actions ---
btnCopy.addEventListener('click', async () => {
  const text = bubbles.map(b => b.uiExtractedText.value.trim()).filter(t => t.length > 0).join('\n\n');
  if (!text) return;

  try {
    await navigator.clipboard.writeText(text);
    btnCopy.classList.add('copied');
    btnCopy.querySelector('span').textContent = 'Copied!';
    showToast('Text copied to clipboard', 'success');

    setTimeout(() => {
      btnCopy.classList.remove('copied');
      btnCopy.querySelector('span').textContent = 'Copy';
    }, 2000);
  } catch {
    // Fallback
    const textArea = document.createElement('textarea');
    textArea.value = text;
    document.body.appendChild(textArea);
    textArea.select();
    document.execCommand('copy');
    document.body.removeChild(textArea);
    showToast('Text copied to clipboard', 'success');
  }
});

btnDownload.addEventListener('click', () => {
  const text = bubbles.map(b => b.uiExtractedText.value.trim()).filter(t => t.length > 0).join('\n\n');
  if (!text) return;

  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const baseName = currentFile ? currentFile.name.replace(/\.[^.]+$/, '') : 'extracted';
  a.href = url;
  a.download = `${baseName}_ocr.txt`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  showToast('Text file downloaded', 'success');
});

// --- Language Change → Re-run OCR ---
languageSelect.addEventListener('change', () => {
  if (currentFile && !isProcessing) {
    // Reset and re-run
    progressCard.classList.remove('hidden');
    resultsCard.classList.add('hidden');
    progressBar.style.width = '0%';
    progressPercent.textContent = '0%';
    progressStatus.textContent = 'Switching language...';
    runOCR(currentFile);
  }
});

// --- Translation Output Sanitizer ---
function cleanTranslationOutput(text) {
  return String(text || "")
    .replace(/^here is the translation[:：]?\s*/i, "")
    .replace(/^translation[:：]?\s*/i, "")
    .replace(/^translated text[:：]?\s*/i, "")
    .replace(/^here'?s the translation[:：]?\s*/i, "")
    .replace(/^result[:：]?\s*/i, "")
    .replace(/^output[:：]?\s*/i, "")
    .replace(/^「|」$/g, "")
    .trim();
}

function cleanOllamaContextOutput(text) {
  return cleanTranslationOutput(text)
    .replace(/^current bubble[:：]?\s*/i, "")
    .replace(/^translation[:：]?\s*/i, "")
    .trim();
}

function looksLikeBadContextOutput(text) {
  const raw = String(text || "");
  if (/\[\d+\]/.test(raw)) return true;
  if (/previous bubbles?/i.test(raw)) return true;
  if (/next bubbles?/i.test(raw)) return true;
  if (/current bubble/i.test(raw)) return true;
  if (raw.split("\n").filter(Boolean).length > 4) return true;
  return false;
}

function cleanPolishOutput(text, originalText) {
  let cleaned = String(text || "").trim();
  
  // Remove common meta prefixes
  const metaPrefixes = [
    /^(here is|here's)\s+the\s+polished\s+english\s*(result)?[:：]?\s*/i,
    /^polished\s+(english|version|line|result)[:：]?\s*/i,
    /^the\s+polished\s+line\s+is[:：]?\s*/i,
    /^result[:：]?\s*/i,
    /^edited[:：]?\s*/i
  ];
  
  for (const regex of metaPrefixes) {
    cleaned = cleaned.replace(regex, "");
  }
  
  cleaned = cleaned.trim();
  
  // Strip surrounding quotes if original didn't have them
  const o = String(originalText || "").trim();
  const originalHasQuotes = /^["“”']|["“”']$/.test(o);
  if (!originalHasQuotes) {
    cleaned = cleaned.replace(/^["“”']|["“”']$/g, "").trim();
  }
  
  return cleaned;
}

function hasMetaText(rawText) {
  const t = String(rawText || "").toLowerCase();
  return t.includes("here is") || t.includes("here's") || t.includes("polished english") || t.includes("the polished line");
}

function containsAddedFramingPhrase(original, polished) {
  const p = String(polished || "").toLowerCase().trim();
  const o = String(original || "").toLowerCase();

  const phrases = [
    "do you mean",
    "i mean",
    "so,",
    "well,",
    "actually,",
    "you mean"
  ];

  return phrases.some(ph => p.includes(ph) && !o.includes(ph));
}

function isOverFormalizedWording(original, polished) {
  const p = String(polished || "").toLowerCase().trim();
  const o = String(original || "").toLowerCase();

  const formalWords = [
    "affirmative",
    "negative",
    "allegedly",
    "concluded",
    "proceeded",
    "departed",
    "visited"
  ];

  return formalWords.some(fw => p.includes(fw) && !o.includes(fw));
}

function isShortReplyAddition(original, polished) {
  const shortReplies = ["yes.", "no.", "okay.", "i see.", "what?", "why?"];
  const o = original.trim().toLowerCase();
  const p = polished.trim().toLowerCase();
  
  if (shortReplies.includes(o)) {
    // If polished adds any new words
    const oWords = o.split(/\s+/).filter(Boolean).length;
    const pWords = p.split(/\s+/).filter(Boolean).length;
    return pWords > oWords;
  }
  return false;
}

function isQuestionLike(text) {
  const t = String(text || "").trim();
  if (t.endsWith('?')) return true;
  return /^(did|do|does|is|are|was|were|can|could|would|should|will|what|why|where|when|who|how|have|has)\b/i.test(t);
}

function detectFormalContext(text) {
  const t = String(text || "").toLowerCase();
  const formalKeywords = ["his majesty", "your majesty", "majesty", "palace", "contract", "agreement", "master", "lady", "lord", "emperor", "empress"];
  return formalKeywords.some(kw => t.includes(kw));
}

function containsCasualWords(text) {
  const t = String(text || "").toLowerCase();
  const casualWords = ["yep", "yeah", "nah", "gonna", "wanna", "gotta", "took off", "what's up"];
  return casualWords.some(cw => t.includes(cw));
}

function containsAddedNuancePhrase(original, polished) {
  const o = String(original || "").toLowerCase();
  const p = String(polished || "").toLowerCase();

  const addedPhrases = [
    "as you're saying",
    "as you said",
    "as you mentioned",
    "do you mean",
    "you mean",
    "i mean",
    "so,",
    "well,"
  ];

  return addedPhrases.some(ph => p.includes(ph) && !o.includes(ph));
}

function checkProtectedWording(original, polished) {
  const o = String(original || "").toLowerCase();
  const p = String(polished || "").toLowerCase();

  if (o.includes("go to jeong-an palace") && (p.includes("visit jeong-an palace") || p.includes("visited jeong-an palace"))) {
    return true;
  }
  return false;
}

const POLISH_GLOSSARY_TERMS = [
  "Jeong-an Palace",
  "His Majesty",
  "Your Majesty",
  "morning audience"
];

function hasAddedQuotes(original, polished) {
  const o = String(original || "").trim();
  const p = String(polished || "").trim();
  const originalHasQuotes = /^["“”']|["“”']$/.test(o);
  const polishedHasQuotes = /^["“”']|["“”']$/.test(p);
  return !originalHasQuotes && polishedHasQuotes;
}

function checkGlossaryPreservation(original, polished) {
  if (glossaryTerms.length > 0) {
    const warnings = getGlossaryWarningsForBubble({ translatedText: original }, polished);
    return warnings.length > 0;
  }

  const legacyTerms = [
    "Jeong-an Palace",
    "His Majesty",
    "Your Majesty",
    "morning audience"
  ];
  for (const term of legacyTerms) {
    if (original.includes(term) && !polished.includes(term)) {
      return true;
    }
  }
  
  // Specific term change checks
  const p = polished.toLowerCase();
  const o = original.toLowerCase();
  if (o.includes("morning audience")) {
    if (p.includes("morning assembly") || p.includes("court meeting") || (p.includes("assembly") && !o.includes("assembly"))) {
      return true;
    }
  }
  
  return false;
}

function checkReportingPreservation(original, polished) {
  const phrases = ["they said", "i heard", "apparently", "he said", "she said", "it seems", "i was told"];
  const lowerO = original.toLowerCase();
  const lowerP = polished.toLowerCase();
  for (const phrase of phrases) {
    if (lowerO.includes(phrase) && !lowerP.includes(phrase)) {
      return true;
    }
  }
  return false;
}

function checkTimingPreservation(original, polished) {
  const phrases = ["right after", "as soon as", "immediately", "just now", "already"];
  const lowerO = original.toLowerCase();
  const lowerP = polished.toLowerCase();
  for (const phrase of phrases) {
    if (lowerO.includes(phrase) && !lowerP.includes(phrase)) {
      return true;
    }
  }
  return false;
}

function isOverFormalizedShortReply(original, polished) {
  const shortReplies = ["yes.", "no.", "what?", "why?", "okay.", "i see."];
  const o = original.trim().toLowerCase();
  const p = polished.trim().toLowerCase();
  
  const isShort = shortReplies.includes(o) || /^(yes|no|what|why|okay|i see)[.?!]*$/i.test(o);
  
  if (isShort) {
    if (o.startsWith("yes") && (p.includes("indeed") || p.includes("affirmative") || p.includes("yep"))) return true;
    if (o.startsWith("no") && (p.includes("negative"))) return true;
    
    // Identical or extremely close check for short replies
    if (o !== p && p.length > o.length + 5) return true;
  }
  return false;
}

function getRewriteRatio(original, polished) {
  const oWords = original.toLowerCase().split(/\s+/).filter(Boolean);
  const pWords = polished.toLowerCase().split(/\s+/).filter(Boolean);
  
  if (oWords.length === 0) return 0;
  
  let changes = 0;
  const maxLen = Math.max(oWords.length, pWords.length);
  
  // Simple word-by-word difference check
  for (let i = 0; i < maxLen; i++) {
    if (oWords[i] !== pWords[i]) changes++;
  }
  
  return changes / oWords.length;
}

function looksLikeBadPolishOutput(text, currentFinalText) {
  const raw = String(text || "");
  if (raw.toLowerCase().includes("here is")) return true;
  if (raw.toLowerCase().includes("translation:")) return true;
  if (/[가-힣]/.test(raw)) return true; // Korean characters
  if (/\[Context \d+\]/i.test(raw)) return true;
  if (/\[ID: \d+\]/i.test(raw)) return true;
  if (raw.split("\n").filter(Boolean).length > 4) return true;
  
  if (currentFinalText && raw.length > currentFinalText.length * 2.2) return true;
  
  return false;
}

// --- Ollama Context Helpers ---
function getOllamaContextSettings() {
  return {
    mode: ollamaContextMode.value || "nearby",
    previousCount: Number(ollamaPrevCount.value || 2),
    nextCount: Number(ollamaNextCount.value || 2),
    useToriiDraft: ollamaUseToriiDraft.checked,
    useAcceptedTranslations: ollamaUseAcceptedTranslations.checked
  };
}

function isBubbleSafeForOllamaContext(bubble) {
  return (
    bubble &&
    bubble.originalText &&
    bubble.originalText.trim() &&
    bubble.ocrStatus === "ok" &&
    bubble.skipTranslation !== true &&
    bubble.ocrStatus !== "rejected"
  );
}

function buildNearbyOllamaContext(currentBubble, allBubbles, settings) {
  // Bubbles are already sorted top-to-bottom in the 'bubbles' array usually, 
  // but let's be safe if they aren't. In this app, bubbles array is usually in order.
  const currentIndex = allBubbles.findIndex(b => b.id === currentBubble.id);
  if (currentIndex === -1) return { current: currentBubble, previous: [], next: [], settings };

  const previous = [];
  let pIdx = currentIndex - 1;
  while (pIdx >= 0 && previous.length < settings.previousCount) {
    const b = allBubbles[pIdx];
    if (isBubbleSafeForOllamaContext(b)) {
      const item = {
        id: b.id,
        originalText: b.originalText
      };
      if (settings.useAcceptedTranslations && b.translatedText) {
        item.translatedText = b.translatedText;
        item.finalTranslationSource = b.finalTranslationSource;
      }
      previous.unshift(item);
    }
    pIdx--;
  }

  const next = [];
  let nIdx = currentIndex + 1;
  while (nIdx < allBubbles.length && next.length < settings.nextCount) {
    const b = allBubbles[nIdx];
    if (isBubbleSafeForOllamaContext(b)) {
      next.push({
        id: b.id,
        originalText: b.originalText
      });
    }
    nIdx++;
  }

  return {
    current: {
      id: currentBubble.id,
      originalText: currentBubble.originalText,
      sourceType: currentBubble.sourceType,
      toriiDraft: settings.useToriiDraft ? currentBubble.toriiTranslatedText : null
    },
    previous,
    next,
    settings
  };
}

// --- Manga-Specific Prompt Engineering ---

/**
 * Build a rich system prompt for manga/manhwa translation.
 * Used by both Grok and Ollama engines.
 */
function buildMangaSystemPrompt(targetLang) {
  let sys = `You are an expert manga/manhwa translator specializing in Korean → ${targetLang} translation.
You produce natural, publication-quality translations that read fluently in ${targetLang}.

## Core Rules
- Return ONLY the translated dialogue — nothing else
- No introductions, explanations, notes, or romanization
- No "Here is the translation" or similar framing
- Keep translations concise — they must fit inside comic speech bubbles
- Preserve the character's voice, tone, and personality
- Do NOT add quotes unless they exist in the source

## Korean-Specific Guidelines
- Handle Korean honorifics appropriately for ${targetLang} audience:
  · 폐하 (pyeha) → "Your Majesty" / "His Majesty" (based on who is speaking/addressed)
  · 전하 (jeonha) → "Your Highness" / "His Highness"
  · 아가씨 (agassi) → "My lady" / "Miss" (context-dependent)
  · 도련님 (doryeonnim) → "Young master"
  · ~님 (-nim) → honorific suffix, adapt naturally
- Korean onomatopoeia: Translate the MEANING, not the sound
  · 두근두근 → heart pounding / thump thump
  · 쿵 → thud / crash
  · 킁 → hmph / snort
- Preserve emotional intensity:
  · 하... → "Hah..." or "Sigh..."
  · ...! → keep the exclamation
  · ??? → keep the question marks
- Sound effects (SFX) in bubbles: translate naturally
- Internal monologue: use a slightly different tone than spoken dialogue`;

  // Add glossary to system prompt if available
  if (glossaryTerms.length > 0) {
    sys += `\n\n## Glossary / Protected Terms\nYou MUST use these exact translations consistently:`;
    glossaryTerms.forEach(t => {
      sys += `\n- ${t.source} = ${t.target}${t.notes ? ` (${t.notes})` : ""}`;
    });
    sys += `\n- Do NOT invent alternative spellings or translations for these terms.`;
  }

  // Add chapter context if available
  if (window.chapterContext) {
    sys += `\n\n## Story Context (from previous pages)\n${window.chapterContext}`;
  }

  return sys;
}

function buildBatchSystemPrompt(targetLang) {
  let sys = buildMangaSystemPrompt(targetLang);
  sys += `\n\n## Structured JSON Output
You MUST return your response as a strictly valid JSON object matching this schema exactly:
{
  "translations": [
    {
      "id": 123,
      "source": "Korean text...",
      "translation": "English text..."
    }
  ]
}
Do not output markdown code blocks. Do not output any explanation. Output ONLY the JSON.`;
  return sys;
}

function buildBatchUserPrompt(eligibleBubbles) {
  const payload = eligibleBubbles.map(b => ({
    id: b.id,
    source: b.originalText
  }));
  return JSON.stringify({ bubbles: payload }, null, 2);
}

function buildSimpleOllamaPrompt(currentBubble, targetLang) {
  return `${buildMangaSystemPrompt(targetLang)}

Source (Korean):
${currentBubble.originalText}

Translate to ${targetLang}:`;
}

function buildNearbyOllamaPrompt(context, targetLang) {
  let prompt = `You are translating Korean webtoon dialogue into ${targetLang}.\n\n`;
  prompt += `Use the surrounding bubbles only as context.\n`;
  prompt += `Translate ONLY the CURRENT bubble.\n`;
  prompt += `Do not translate previous bubbles.\n`;
  prompt += `Do not translate next bubbles.\n`;
  prompt += `Return ONLY the final translation for the CURRENT bubble.\n`;
  prompt += `Do not add explanations.\n`;
  prompt += `Do not add notes.\n`;
  prompt += `Do not add romanization.\n`;
  prompt += `Do not include Korean.\n`;
  prompt += `Keep it natural, concise, and suitable for a comic speech bubble.\n\n`;

  if (glossaryTerms.length > 0) {
    prompt += `Glossary / protected terms:\n`;
    glossaryTerms.forEach(t => {
      prompt += `- ${t.source} = ${t.target}${t.notes ? ` (${t.notes})` : ""}\n`;
    });
    prompt += `\nRules:\n`;
    prompt += `- Use these terms consistently.\n`;
    prompt += `- Do not alter protected English terms.\n`;
    prompt += `- If a term has multiple possible targets, choose based on context.\n`;
    prompt += `- Do not invent alternative spellings.\n\n`;
  }

  if (context.previous.length > 0) {
    prompt += `Previous bubbles:\n`;
    context.previous.forEach((b, i) => {
      prompt += `[Context ${i+1}] Source: ${b.originalText}\n`;
      if (b.translatedText) {
        prompt += `[Context ${i+1}] Accepted Translation: ${b.translatedText}\n`;
      }
    });
    prompt += `\n`;
  }

  prompt += `CURRENT bubble:\n`;
  prompt += `[ID: ${context.current.id}] Source: ${context.current.originalText}\n`;
  
  if (context.current.toriiDraft) {
    prompt += `Optional Torii draft for CURRENT bubble:\n`;
    prompt += `"${context.current.toriiDraft}"\n`;
    prompt += `This draft may be wrong. Use it only as a reference.\n`;
  }
  prompt += `\n`;

  if (context.next.length > 0) {
    prompt += `Next bubbles:\n`;
    context.next.forEach((b, i) => {
      prompt += `[Context Next ${i+1}] Source: ${b.originalText}\n`;
    });
    prompt += `\n`;
  }

  prompt += `Return only the translation for CURRENT bubble [ID: ${context.current.id}].`;
  return prompt;
}

function buildOllamaPromptForBubble(currentBubble, allBubbles, targetLang, forceSettings = null) {
  let settings = forceSettings || getOllamaContextSettings();

  if (settings.mode === "none") {
    const prompt = buildSimpleOllamaPrompt(currentBubble, targetLang);
    return prompt;
  }

  let context = buildNearbyOllamaContext(currentBubble, allBubbles, settings);
  let prompt = buildNearbyOllamaPrompt(context, targetLang);

  // Adaptive Context
  if (prompt.length > 4000) {
    console.warn(`[Ollama] Prompt too large (${prompt.length} chars). Automatically falling back to "None" mode.`);
    return buildSimpleOllamaPrompt(currentBubble, targetLang);
  } else if (prompt.length > 2500) {
    console.warn(`[Ollama] Prompt large (${prompt.length} chars). Automatically reducing context.`);
    const reducedSettings = { 
      ...settings, 
      previousCount: 1, 
      nextCount: 1, 
      useToriiDraft: false 
    };
    context = buildNearbyOllamaContext(currentBubble, allBubbles, reducedSettings);
    prompt = buildNearbyOllamaPrompt(context, targetLang);
  }

  // Diagnostics

  if (prompt.length > 3000) {
    console.warn(`[Ollama] Prompt is very large (${prompt.length} chars). This may slow down Ollama or cause timeouts.`);
  }

  return prompt;
}

function buildPolishPromptForBubble(bubble, bubbles, targetLang) {
  const settings = getOllamaContextSettings();
  const context = (settings.mode === "nearby") ? buildNearbyOllamaContext(bubble, bubbles, settings) : null;
  
  let prompt = `You are editing English webtoon dialogue.\n\n`;
  prompt += `Your task is NOT to retranslate from scratch.\n`;
  prompt += `Polish the CURRENT English translation so it sounds natural, concise, and suitable for a comic speech bubble.\n\n`;
  prompt += `Rules:\n`;
  prompt += `- Preserve the meaning of the Korean source.\n`;
  prompt += `- Preserve the character tone.\n`;
  prompt += `- Keep it short enough for the bubble.\n`;
  prompt += `- Do not add new information.\n`;
  prompt += `- Do not remove important meaning.\n`;
  prompt += `- Do not add explanations.\n`;
  prompt += `- Do not include Korean.\n`;
  prompt += `- Do not include notes.\n`;
  prompt += `- Return only the polished English line.\n\n`;

  prompt += `Korean source:\n${bubble.originalText}\n\n`;
  prompt += `Current English translation:\n${bubble.translatedText}\n\n`;
  
  if (bubble.toriiTranslatedText) {
    prompt += `Optional Torii draft:\n${bubble.toriiTranslatedText}\n\n`;
  }
  
  if (bubble.translationCandidates.ollama.text) {
    prompt += `Optional Ollama draft:\n${bubble.translationCandidates.ollama.text}\n\n`;
  }

  if (context && context.previous.length > 0) {
    prompt += `Nearby context (Accepted Translations):\n`;
    context.previous.forEach((b, i) => {
      if (b.translatedText) prompt += `[Context ${i+1}] ${b.translatedText}\n`;
    });
    prompt += `\n`;
  }

  prompt += `Return only the polished English translation.`;
  return prompt;
}

// --- Translation (Grok API / Local Ollama) ---
translateEngine.addEventListener('change', () => {
  const engine = translateEngine.value;
  if (engine === 'ollama') {
    if (ollamaModelField) ollamaModelField.style.display = 'block';
    if (ollamaStatusContainer) ollamaStatusContainer.style.display = 'flex';
    if (ollamaContextSettings) ollamaContextSettings.style.display = 'block';
    if (grokStatusContainer) grokStatusContainer.style.display = 'none';
    if (openrouterModelField) openrouterModelField.style.display = 'none';
    if (openrouterReasoningField) openrouterReasoningField.style.display = 'none';
    if (openrouterStatusContainer) openrouterStatusContainer.style.display = 'none';
    checkOllamaStatus();
  } else if (engine === 'grok') {
    if (ollamaModelField) ollamaModelField.style.display = 'none';
    if (ollamaStatusContainer) ollamaStatusContainer.style.display = 'none';
    if (ollamaContextSettings) ollamaContextSettings.style.display = 'none';
    if (grokStatusContainer) grokStatusContainer.style.display = 'flex';
    if (openrouterModelField) openrouterModelField.style.display = 'none';
    if (openrouterReasoningField) openrouterReasoningField.style.display = 'none';
    if (openrouterStatusContainer) openrouterStatusContainer.style.display = 'none';
    checkGrokStatus();
  } else if (engine === 'openrouter') {
    if (ollamaModelField) ollamaModelField.style.display = 'none';
    if (ollamaStatusContainer) ollamaStatusContainer.style.display = 'none';
    if (ollamaContextSettings) ollamaContextSettings.style.display = 'none';
    if (grokStatusContainer) grokStatusContainer.style.display = 'none';
    if (openrouterModelField) openrouterModelField.style.display = 'block';
    if (openrouterReasoningField) openrouterReasoningField.style.display = 'block';
    if (openrouterStatusContainer) openrouterStatusContainer.style.display = 'flex';
    checkOpenRouterStatus();
  } else {
    if (ollamaModelField) ollamaModelField.style.display = 'none';
    if (ollamaStatusContainer) ollamaStatusContainer.style.display = 'none';
    if (ollamaContextSettings) ollamaContextSettings.style.display = 'none';
    if (grokStatusContainer) grokStatusContainer.style.display = 'none';
    if (openrouterModelField) openrouterModelField.style.display = 'none';
    if (openrouterReasoningField) openrouterReasoningField.style.display = 'none';
    if (openrouterStatusContainer) openrouterStatusContainer.style.display = 'none';
  }
});
async function checkOpenRouterStatus() {
  if (!openrouterStatusDot || !openrouterStatusText) return { ok: false };
  openrouterStatusDot.style.background = '#ccc';
  openrouterStatusText.textContent = 'Checking OpenRouter API...';
  openrouterStatusText.style.color = 'rgba(255,255,255,0.7)';

  try {
    const response = await authFetch('/api/openrouter/status');
    const data = await response.json();

    if (data.configured && data.valid) {
      openrouterStatusDot.style.background = '#10b981';
      openrouterStatusText.textContent = 'OpenRouter API ready';
      openrouterStatusText.style.color = '#10b981';
      return { ok: true };
    } else if (data.configured && !data.valid) {
      openrouterStatusDot.style.background = '#f59e0b';
      openrouterStatusText.textContent = data.error || 'API key invalid';
      openrouterStatusText.style.color = '#f59e0b';
      return { ok: false, error: data.error };
    } else {
      openrouterStatusDot.style.background = '#ef4444';
      openrouterStatusText.textContent = 'API key not configured';
      openrouterStatusText.style.color = '#ef4444';
      return { ok: false, error: 'OPENROUTER_API_KEY not set' };
    }
  } catch (err) {
    openrouterStatusDot.style.background = '#ef4444';
    openrouterStatusText.textContent = 'Failed to connect to backend';
    openrouterStatusText.style.color = '#ef4444';
    return { ok: false, error: 'Backend not running' };
  }
}

async function checkGrokStatus() {
  if (!grokStatusDot || !grokStatusText) return { ok: false };
  grokStatusDot.style.background = '#ccc';
  grokStatusText.textContent = 'Checking Grok API...';
  grokStatusText.style.color = 'rgba(255,255,255,0.7)';

  try {
    const response = await authFetch('/api/grok/status');
    const data = await response.json();

    if (data.configured && data.valid) {
      grokStatusDot.style.background = '#10b981';
      grokStatusText.textContent = 'Grok API ready';
      grokStatusText.style.color = '#10b981';
      return { ok: true };
    } else if (data.configured && !data.valid) {
      grokStatusDot.style.background = '#f59e0b';
      grokStatusText.textContent = data.error || 'API key invalid';
      grokStatusText.style.color = '#f59e0b';
      return { ok: false, error: data.error };
    } else {
      grokStatusDot.style.background = '#ef4444';
      grokStatusText.textContent = 'API key not configured — add XAI_API_KEY to .env';
      grokStatusText.style.color = '#ef4444';
      return { ok: false, error: 'XAI_API_KEY not set' };
    }
  } catch (err) {
    grokStatusDot.style.background = '#ef4444';
    grokStatusText.textContent = 'Failed to connect to backend';
    grokStatusText.style.color = '#ef4444';
    return { ok: false, error: 'Backend not running' };
  }
}

// Check Grok status on load if it's the default engine
if (translateEngine.value === 'grok') {
  setTimeout(checkGrokStatus, 500);
}

ollamaContextMode.addEventListener('change', () => {
  ollamaNearbyControls.style.display = ollamaContextMode.value === 'nearby' ? 'block' : 'none';
});

polishMode.addEventListener('change', () => {
  const mode = polishMode.value;
  btnPolishAllText.textContent = mode === 'page' ? 'Polish Full Page' : 'Polish Eligible Finals';
  pagePolishOptions.style.display = mode === 'page' ? 'flex' : 'none';
  if (mode === 'bubble') {
    btnApplyAllPolish.style.display = 'none';
  }
});

async function checkOllamaStatus() {
  const currentModel = ollamaModel.value.trim();
  ollamaStatusDot.style.background = '#ccc';
  ollamaStatusText.textContent = 'Checking Ollama...';
  ollamaStatusText.style.color = 'rgba(255,255,255,0.7)';

  try {
    const response = await authFetch('/api/ollama/status');
    const data = await response.json();

    if (data.running) {
      const hasModel = data.models.includes(currentModel);
      if (hasModel) {
        ollamaStatusDot.style.background = '#10b981'; // Green
        ollamaStatusText.textContent = `Ollama running • ${currentModel} ready`;
        ollamaStatusText.style.color = '#10b981';
        return { ok: true };
      } else {
        ollamaStatusDot.style.background = '#f59e0b'; // Amber
        const msg = `Model ${currentModel} not found. Run: ollama pull ${currentModel}`;
        ollamaStatusText.textContent = msg;
        ollamaStatusText.style.color = '#f59e0b';
        return { ok: false, error: msg };
      }
    } else {
      ollamaStatusDot.style.background = '#ef4444'; // Red
      ollamaStatusText.textContent = data.error || 'Ollama not running';
      ollamaStatusText.style.color = '#ef4444';
      return { ok: false, error: data.error };
    }
  } catch (err) {
    ollamaStatusDot.style.background = '#ef4444';
    ollamaStatusText.textContent = 'Failed to connect to backend';
    ollamaStatusText.style.color = '#ef4444';
    return { ok: false, error: 'Failed to connect to backend' };
  }
}

ollamaModel.addEventListener('input', () => {
  if (translateEngine.value === 'ollama') {
    clearTimeout(ollamaModel._timer);
    ollamaModel._timer = setTimeout(checkOllamaStatus, 500);
  }
});

function setTranslateLoading(loading) {
  isTranslating = loading;
  btnTranslate.disabled = loading;
  translateIconSend.classList.toggle('hidden', loading);
  translateSpinner.classList.toggle('hidden', !loading);
  translateBtnText.textContent = loading ? 'Translating...' : 'Translate';
}

btnTranslate.addEventListener('click', async () => {
  console.log("[TRACE] main.js btnTranslate clicked!");
  const includeNeedsReview = true; // Forced for E2E
  const engine = translateEngine.value;
  console.log(`[TRACE] Legacy translateEngine.value is: ${engine}`);

  const eligibleBubbles = bubbles.filter(b => {
    const reason = getBubbleTranslationBlockReason(b, includeNeedsReview);
    return reason === "";
  });

  console.log(`[TRACE] eligibleBubbles length in legacy: ${eligibleBubbles.length}`);

  if (eligibleBubbles.length === 0) {
    console.log("[TRACE] Aborting: No eligible bubbles in legacy");
    showToast('No reviewed/OK bubbles available for translation.', 'error');
    return;
  }

  if (engine === 'ollama') {
    console.log("[TRACE] Checking ollama status...");
    const status = await checkOllamaStatus();
    if (!status.ok) {
      console.log(`[TRACE] Ollama status failed: ${status.error}`);
      showToast(status.error, 'error');
      return;
    }
    console.log("[TRACE] Ollama status OK");
  } else if (engine === 'grok') {
    const status = await checkGrokStatus();
    if (!status.ok) {
      showToast(status.error || 'Grok API not configured', 'error');
      return;
    }
  }

  setTranslateLoading(true);

  try {
    const success = await runBatchTranslation(eligibleBubbles);
    if (success) {
      showToast('Batch translation complete!', 'success');
    } else {
      showToast('Batch translation failed. Check console for details.', 'error');
    }
  } catch (globalErr) {
    console.error(`[LensOCR] Global translation error:`, globalErr);
    showToast(`Translation failed: ${globalErr.message}`, 'error');
  } finally {
    setTranslateLoading(false);
    renderTranslationWorkspace();
    updateTranslationSummary();
    if (typeof renderTextLayersPreview === 'function') renderTextLayersPreview();
    if (typeof refreshQualityReport === "function") refreshQualityReport();
  }
});

translateEngine.addEventListener('change', () => {
  renderTranslationWorkspace();
  updateTranslationSummary();
});

async function runBatchTranslation(eligibleBubbles) {
  const engine = translateEngine.value;
  const targetLang = translateTarget.value;
  const engineKey = engine === 'grok' ? 'gemini' : (engine === 'openrouter' ? 'gemini' : (engine === 'ollama' ? 'ollama' : 'gemini'));

  // Pre-mark all candidates as pending
  eligibleBubbles.forEach(b => {
    if (b.translationCandidates && b.translationCandidates[engineKey]) {
      b.translationCandidates[engineKey].status = "pending";
      b.translationCandidates[engineKey].warning = "Running in batch...";
    }
  });
  renderTranslationWorkspace();

  const systemPrompt = buildBatchSystemPrompt(targetLang);
  const userPrompt = buildBatchUserPrompt(eligibleBubbles);

  try {
    const payload = { prompt: userPrompt, engine, systemPrompt };
    if (engine === 'ollama') payload.ollamaModel = ollamaModel.value;
    if (engine === 'openrouter') {
      payload.openrouterModel = openrouterModel ? openrouterModel.value : 'x-ai/grok-4.20';
      payload.openrouterReasoning = openrouterReasoning ? openrouterReasoning.value : 'low';
    }

    const response = await authFetch('/api/translate/batch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    if (!response.ok) {
      const errData = await response.json().catch(() => ({}));
      throw new Error(errData?.error || `HTTP ${response.status}`);
    }

    const data = await response.json();
    let rawText = data.translatedText || "";
    
    // Clean potential markdown blocks
    rawText = rawText.replace(/^```(json)?/mi, '').replace(/```$/m, '').trim();

    if (DEBUG_BATCH_TRANSLATION) {
    }

    let parsed;
    try {
      parsed = JSON.parse(rawText);
    } catch (parseErr) {
      throw new Error("Failed to parse JSON from model response.");
    }

    if (DEBUG_BATCH_TRANSLATION) {
    }

    if (!parsed.translations || !Array.isArray(parsed.translations)) {
      throw new Error("JSON response missing 'translations' array.");
    }

    let appliedCount = 0;
    let missingIds = [];

    parsed.translations.forEach(t => {
      const bubble = bubbles.find(b => b.id === t.id);
      if (bubble) {
        if (bubble.translationCandidates && bubble.translationCandidates[engineKey]) {
          bubble.translationCandidates[engineKey].text = t.translation;
          bubble.translationCandidates[engineKey].status = "done";
          bubble.translationCandidates[engineKey].error = "";
          bubble.translationCandidates[engineKey].warning = "";
        }
        
        // Auto-apply
        bubble.translatedText = t.translation;
        bubble.finalTranslationSource = engineKey;
        bubble.toriiDraftUsed = false;
        bubble.translationError = null;

        if (useStore) useStore.getState().updateBubble(bubble.id, { translatedText: t.translation });
        appliedCount++;
      }
    });

    // Check for missing
    eligibleBubbles.forEach(b => {
      const found = parsed.translations.find(t => t.id === b.id);
      if (!found) {
        missingIds.push(b.id);
        if (b.translationCandidates && b.translationCandidates[engineKey]) {
          b.translationCandidates[engineKey].status = "error";
          b.translationCandidates[engineKey].error = "Dropped from batch response.";
        }
      }
    });

    if (DEBUG_BATCH_TRANSLATION) {
      if (missingIds.length > 0) console.warn("[Batch Translation] Missing Bubble IDs:", missingIds);
    }

    return appliedCount > 0;
  } catch (err) {
    console.error(`[Batch Translation] FAILED:`, err);
    eligibleBubbles.forEach(b => {
      b.translationError = err.message;
      if (b.translationCandidates && b.translationCandidates[engineKey]) {
        b.translationCandidates[engineKey].status = "error";
        b.translationCandidates[engineKey].error = err.message;
      }
    });
    return false;
  }
}

async function runOllamaForBubble(bubble, isRetry = false) {
  const engine = translateEngine.value;
  const targetLang = translateTarget.value;
  const model = ollamaModel.value;
  const engineKey = engine === 'grok' ? 'gemini' : (engine === 'openrouter' ? 'gemini' : (engine === 'ollama' ? 'ollama' : 'gemini'));

  if (bubble.translationCandidates && bubble.translationCandidates[engineKey]) {
    bubble.translationCandidates[engineKey].status = isRetry ? "retrying" : "pending";
    if (!isRetry) bubble.translationCandidates[engineKey].warning = "";
    renderTranslationWorkspace();
  }

  let prompt;
  let systemPrompt = null;

  if (engine === 'grok' || engine === 'openrouter') {
    // Both use separate system prompt + user message
    systemPrompt = buildMangaSystemPrompt(targetLang);
    // Build user-level prompt with context
    let userPrompt = '';
    const settings = getOllamaContextSettings();
    if (settings.mode === 'nearby') {
      const context = buildNearbyOllamaContext(bubble, bubbles, settings);
      if (context.previous.length > 0) {
        userPrompt += 'Previous dialogue (for context):\n';
        context.previous.forEach((b, i) => {
          userPrompt += `[${i+1}] ${b.originalText}`;
          if (b.translatedText) userPrompt += ` → ${b.translatedText}`;
          userPrompt += '\n';
        });
        userPrompt += '\n';
      }
      if (context.next.length > 0) {
        userPrompt += 'Next dialogue (for context):\n';
        context.next.forEach((b, i) => {
          userPrompt += `[${i+1}] ${b.originalText}\n`;
        });
        userPrompt += '\n';
      }
    }
    userPrompt += `Translate this speech bubble:\n${bubble.originalText}`;
    if (bubble.toriiTranslatedText) {
      userPrompt += `\n\nReference draft (may be inaccurate): ${bubble.toriiTranslatedText}`;
    }
    prompt = userPrompt;
  } else if (engine === 'ollama') {
    if (isRetry) {
      prompt = buildOllamaPromptForBubble(bubble, bubbles, targetLang, { mode: "none" });
    } else {
      prompt = buildOllamaPromptForBubble(bubble, bubbles, targetLang);
    }
  } else {
    prompt = buildSimpleOllamaPrompt(bubble, targetLang);
  }

  try {
    const payload = { prompt, engine };
    if (engine === 'ollama') payload.ollamaModel = model;
    if (engine === 'openrouter') {
      payload.openrouterModel = openrouterModel ? openrouterModel.value : 'x-ai/grok-4.20';
      payload.openrouterReasoning = openrouterReasoning ? openrouterReasoning.value : 'low';
    }
    if ((engine === 'grok' || engine === 'openrouter') && systemPrompt) payload.systemPrompt = systemPrompt;

    const response = await authFetch('/api/translate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    if (!response.ok) {
      const errData = await response.json().catch(() => ({}));
      throw new Error(errData?.error || `HTTP ${response.status}`);
    }

    const data = await response.json();
    let translation = (engine === 'ollama') 
      ? cleanOllamaContextOutput(data.translatedText || "")
      : cleanTranslationOutput(data.translatedText || "");

    const isSuspicious = (engine === 'ollama') && looksLikeBadContextOutput(translation);

    if (bubble.translationCandidates && bubble.translationCandidates[engineKey]) {
      bubble.translationCandidates[engineKey].text = translation;
      bubble.translationCandidates[engineKey].status = "done";
      bubble.translationCandidates[engineKey].error = "";
      if (isRetry && !isSuspicious) {
        bubble.translationCandidates[engineKey].warning = "Recovered after timeout using reduced context";
      } else if (isSuspicious) {
        bubble.translationCandidates[engineKey].warning = "Output may include context or multiple bubbles";
      }
    }

    // Auto-apply rules
    const shouldAutoApply = !isSuspicious && 
      (bubble.translatedText === "" || bubble.finalTranslationSource === engineKey);

    if (shouldAutoApply) {
      bubble.translatedText = translation;
      bubble.finalTranslationSource = engineKey;
      bubble.toriiDraftUsed = false;
      bubble.translationError = null;

      if (useStore) useStore.getState().updateBubble(bubble.id, { translatedText: translation });
    }

    return true;
  } catch (err) {
    // Retry logic for timeouts
    if (!isRetry && err.message.includes('timed out')) {
      console.warn(`[${engine}] Timeout for bubble ${bubble.id}. Retrying once with reduced context...`);
      return await runOllamaForBubble(bubble, true);
    }

    console.error(`[LensOCR] Translation FAILED for bubble ${bubble.id}:`, err);
    bubble.translationError = err.message;
    if (bubble.translationCandidates && bubble.translationCandidates[engineKey]) {
      bubble.translationCandidates[engineKey].status = "error";
      bubble.translationCandidates[engineKey].error = err.message;
    }
    return false;
  } finally {
    renderTranslationWorkspace();
    updateTranslationSummary();
    if (typeof refreshQualityReport === "function") refreshQualityReport();
  }
}

async function runPolishForBubble(bubble) {
  if (!bubble.translatedText || !bubble.translatedText.trim()) {
    showToast('Bubble must have a translation to polish.', 'error');
    return false;
  }

  const engine = translateEngine.value;
  const targetLang = translateTarget.value;
  const model = ollamaModel.value;

  if (bubble.translationCandidates && bubble.translationCandidates.polish) {
    bubble.translationCandidates.polish.status = "pending";
    bubble.translationCandidates.polish.warning = "";
    bubble.translationCandidates.polish.source = "bubble";
    renderTranslationWorkspace();
  }

  const prompt = buildPolishPromptForBubble(bubble, bubbles, targetLang);

  try {
    const payload = { prompt, engine };
    if (engine === 'ollama') payload.ollamaModel = model;
    if (engine === 'openrouter') {
      payload.openrouterModel = openrouterModel ? openrouterModel.value : 'x-ai/grok-4.20';
      payload.openrouterReasoning = openrouterReasoning ? openrouterReasoning.value : 'low';
    }

    const response = await authFetch('/api/translate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    if (!response.ok) {
      const errData = await response.json().catch(() => ({}));
      throw new Error(errData?.error || `HTTP ${response.status}`);
    }

    const data = await response.json();
    let polished = cleanPolishOutput(data.translatedText || "");
    const isSuspicious = looksLikeBadPolishOutput(polished, bubble.translatedText);

    if (bubble.translationCandidates && bubble.translationCandidates.polish) {
      bubble.translationCandidates.polish.text = polished;
      bubble.translationCandidates.polish.status = "done";
      bubble.translationCandidates.polish.error = "";
      if (isSuspicious) {
        bubble.translationCandidates.polish.warning = "Output may include context or meta-text";
      }
    }

    return true;
  } catch (err) {
    console.error(`[LensOCR] Polish FAILED for bubble ${bubble.id}:`, err);
    if (bubble.translationCandidates && bubble.translationCandidates.polish) {
      bubble.translationCandidates.polish.status = "error";
      bubble.translationCandidates.polish.error = err.message;
    }
    return false;
  } finally {
    renderTranslationWorkspace();
  }
}

btnPolishAll.addEventListener('click', async () => {
  const mode = polishMode.value;
  
  if (mode === 'page') {
    return await runPagePolish();
  }

  const eligibleBubbles = bubbles.filter(b => {
    if (b.skipTranslation) return false;
    if (b.ocrStatus === 'rejected') return false;
    return b.translatedText && b.translatedText.trim().length > 0;
  });

  if (eligibleBubbles.length === 0) {
    showToast('No translated bubbles available to polish.', 'error');
    return;
  }

  setTranslateLoading(true);
  btnPolishAllText.textContent = 'Polishing Bubbles...';
  
  try {
    for (let i = 0; i < eligibleBubbles.length; i++) {
      await runPolishForBubble(eligibleBubbles[i]);
    }
    showToast('Global bubble polish complete!', 'success');
  } catch (err) {
    console.error(`[LensOCR] Global polish error:`, err);
    showToast(`Global polish failed: ${err.message}`, 'error');
  } finally {
    setTranslateLoading(false);
    btnPolishAllText.textContent = 'Polish Full Page';
  }
});

async function runPagePolish() {
  const engineKey = translateEngine.value === "ollama" ? "ollama" : "gemini";
  

  if (engineKey === "ollama") {
    return await runPagePolishSequentialOllama();
  }

  const eligibleBubbles = bubbles.filter(b => {
    if (b.skipTranslation) return false;
    if (b.ocrStatus === 'rejected') return false;
    return b.translatedText && b.translatedText.trim().length > 0;
  });

  if (eligibleBubbles.length === 0) {
    showToast('No translated bubbles available to polish.', 'error');
    return;
  }

  setTranslateLoading(true);
  btnPolishAllText.textContent = 'Polishing Page...';

  const config = {
    useKorean: engineKey === "ollama" ? false : pagePolishUseKorean.checked,
    useDrafts: engineKey === "ollama" ? false : pagePolishUseDrafts.checked,
    chunkSize: 3 // New default
  };

  try {
    const chunks = [];
    for (let i = 0; i < eligibleBubbles.length; i += config.chunkSize) {
      chunks.push(eligibleBubbles.slice(i, i + config.chunkSize));
    }


    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i];
      const prevContext = i > 0 ? chunks[i-1][chunks[i-1].length - 1] : null;
      // No next context by default as per requirement
      
      btnPolishAllText.textContent = `Chunk ${i + 1}/${chunks.length}...`;
      await runPagePolishRecursive(chunk, prevContext, config);
    }

    showToast('Full page polish complete!', 'success');
    btnApplyAllPolish.style.display = 'block';
  } catch (err) {
    console.error(`[LensOCR] Page polish error:`, err);
    showToast(`Page polish failed: ${err.message}`, 'error');
  } finally {
    setTranslateLoading(false);
    btnPolishAllText.textContent = 'Polish Full Page';
    renderTranslationWorkspace();
  }
}

async function runPagePolishSequentialOllama() {
  const eligibleBubbles = bubbles.filter(b => 
    b.translatedText && 
    b.translatedText.trim() && 
    b.ocrStatus !== "rejected" && 
    b.skipTranslation !== true
  );

  if (eligibleBubbles.length === 0) {
    showToast('No translated bubbles available to polish.', 'error');
    return;
  }

  setTranslateLoading(true);
  
  const model = ollamaModel.value;
  const polishOptions = {
    temperature: 0.15,
    top_p: 0.8,
    top_k: 30,
    repeat_penalty: 1.1,
    num_predict: 100
  };

  try {
    for (let i = 0; i < eligibleBubbles.length; i++) {
      const bubble = eligibleBubbles[i];
      btnPolishAllText.textContent = `Polishing ${i + 1}/${eligibleBubbles.length}`;
      
      if (bubble.translationCandidates.polish) {
        bubble.translationCandidates.polish.status = "pending";
        bubble.translationCandidates.polish.warning = "";
        bubble.translationCandidates.polish.source = "page_sequential";
      }
      renderTranslationWorkspace();

      const prompt = buildSequentialPolishPrompt(bubble, eligibleBubbles);
      

      try {
        const response = await authFetch('/api/translate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt,
            engine: 'ollama',
            ollamaModel: model,
            taskType: "page_polish_sequential",
            options: polishOptions
          })
        });

        if (!response.ok) {
          const errData = await response.json().catch(() => ({}));
          throw new Error(errData?.error || `HTTP ${response.status}`);
        }

        const data = await response.json();
        const rawOutput = data.translatedText || "";
        let polished = cleanPolishOutput(rawOutput, bubble.translatedText);
        
        if (bubble.translationCandidates.polish) {
          bubble.translationCandidates.polish.text = polished;
          bubble.translationCandidates.polish.status = "done";
          bubble.translationCandidates.polish.error = "";
          
          if (polished.trim() === bubble.translatedText.trim()) {
            bubble.translationCandidates.polish.warning = "";
            bubble.translationCandidates.polish.status = "done";
            // The UI will show "Already good" if warning is empty and status is done and output identical
          }

          let warning = "";
          if (hasMetaText(rawOutput)) {
            warning = "Polish included meta text";
          } else if (looksLikeBadPolishOutput(polished, bubble.translatedText)) {
            warning = "Output may include meta-text or context labels";
          } else {
            // Nuance & over-editing checks
            const originalIsQ = isQuestionLike(bubble.translatedText);
            const polishedIsQ = isQuestionLike(polished);
            
            if (originalIsQ && !polishedIsQ) {
              warning = "Polish may have changed a question into a statement";
            } else if (!originalIsQ && polishedIsQ) {
              warning = "Polish may have changed a statement into a question";
            } else if (hasAddedQuotes(bubble.translatedText, polished)) {
              warning = "Polish added quotation marks";
            } else if (containsAddedNuancePhrase(bubble.translatedText, polished)) {
              warning = "Polish may have added extra nuance";
            } else if (checkProtectedWording(bubble.translatedText, polished)) {
              warning = "Polish may have changed wording unnecessarily";
            } else if (checkGlossaryPreservation(bubble.translatedText, polished)) {
              warning = "Polish may have changed an important term";
            } else if (checkReportingPreservation(bubble.translatedText, polished)) {
              warning = "Polish changed reporting source";
            } else if (checkTimingPreservation(bubble.translatedText, polished)) {
              warning = "Polish may have weakened timing nuance";
            } else if (isOverFormalizedShortReply(bubble.translatedText, polished)) {
              warning = "Polish changed a short reply unnecessarily";
            } else if (getRewriteRatio(bubble.translatedText, polished) > 0.4) {
              warning = "Polish may have rewritten too much";
            } else {
              const context = prompt.toLowerCase();
              if (detectFormalContext(context) && containsCasualWords(polished)) {
                warning = "Polish may be too casual for the scene";
              }
            }
          }
          
          bubble.translationCandidates.polish.warning = warning;
        }
      } catch (err) {
        console.error(`[Page Polish Sequential] Bubble ${bubble.id} failed:`, err);
        if (bubble.translationCandidates.polish) {
          bubble.translationCandidates.polish.status = "error";
          bubble.translationCandidates.polish.error = err.message.includes('timed out') 
            ? "Ollama timed out while polishing this bubble. Try Bubble Polish or a faster model."
            : err.message;
        }
        btnPolishAllText.textContent = `Bubble timeout, continuing...`;
        await new Promise(r => setTimeout(r, 500)); // Small pause after error
      }
      
      renderTranslationWorkspace();
    }

    showToast('Sequential page polish complete!', 'success');
    btnApplyAllPolish.style.display = 'block';
  } catch (err) {
    console.error(`[LensOCR] Sequential Page Polish FATAL:`, err);
    showToast(`Sequential polish failed: ${err.message}`, 'error');
  } finally {
    setTranslateLoading(false);
    btnPolishAllText.textContent = 'Polish Full Page';
    renderTranslationWorkspace();
    if (typeof refreshQualityReport === "function") refreshQualityReport();
  }
}

function buildSequentialPolishPrompt(bubble, eligibleBubbles) {
  const currentIndex = eligibleBubbles.indexOf(bubble);
  const previousLine = currentIndex > 0 ? eligibleBubbles[currentIndex - 1].translatedText : "None (start of scene)";
  const currentLine = bubble.translatedText;

  let prompt = `You are a conservative English dialogue editor for webtoon/manhwa text.\n\n`;
  prompt += `Your job is to lightly polish ONLY the CURRENT line.\n\n`;
  prompt += `This is NOT translation.\n`;
  prompt += `This is NOT rewriting.\n`;
  prompt += `This is NOT creative editing.\n\n`;
  prompt += `Use the previous line only to understand tone.\n`;
  prompt += `Do not borrow meaning from it.\n`;
  prompt += `Do not add anything from context.\n\n`;
  prompt += `Most of the time, the best answer is the original line unchanged.\n\n`;
  prompt += `Return the CURRENT line unchanged if it is already:\n`;
  prompt += `- clear\n`;
  prompt += `- natural\n`;
  prompt += `- grammatically correct\n`;
  prompt += `- concise\n`;
  prompt += `- suitable for a comic speech bubble\n\n`;
  prompt += `STRICT RULES:\n`;
  prompt += `- Make the smallest possible edit.\n`;
  prompt += `- Preserve the exact meaning.\n`;
  prompt += `- Preserve the speech function.\n`;
  prompt += `- A question must stay a question.\n`;
  prompt += `- A statement must stay a statement.\n`;
  prompt += `- A short reply must stay short.\n`;
  prompt += `- Do not add new information.\n`;
  prompt += `- Do not remove important information.\n`;
  prompt += `- Do not add framing phrases.\n`;
  prompt += `- Do not add phrases like:\n`;
  prompt += `  "as you're saying",\n`;
  prompt += `  "do you mean",\n`;
  prompt += `  "you mean",\n`;
  prompt += `  "I mean",\n`;
  prompt += `  "so",\n`;
  prompt += `  "well",\n`;
  prompt += `  "apparently"\n`;
  prompt += `  unless already present in the CURRENT line.\n`;
  prompt += `- Do not replace simple words with synonyms unless necessary.\n`;
  prompt += `- Do not change "go" to "visit".\n`;
  prompt += `- Do not change "They said" to "I was told".\n`;
  prompt += `- Do not change "morning audience" to "morning assembly" or "court meeting".\n`;
  prompt += `- Do not change "Yes." to "Indeed.", "Affirmative.", "Yep.", or "Yes, okay."\n`;
  prompt += `- Do not add quotation marks unless they already exist.\n`;
  prompt += `- Do not include labels.\n`;
  prompt += `- Do not include explanations.\n`;
  prompt += `- Do not include JSON.\n`;
  prompt += `- Return only the polished CURRENT line.\n\n`;

  const protectedTerms = glossaryTerms.filter(t => t.protected && t.target).map(t => t.target);
  if (protectedTerms.length > 0) {
    prompt += `Protected English terms:\n`;
    protectedTerms.forEach(pt => {
      prompt += `- ${pt}\n`;
    });
    prompt += `\nRules:\n`;
    prompt += `- Do not change protected terms.\n`;
    prompt += `- Do not replace them with synonyms.\n`;
    prompt += `- Do not alter spelling or hyphenation.\n\n`;
  } else {
    prompt += `Protected terms:\n`;
    prompt += `- Jeong-an Palace\n`;
    prompt += `- His Majesty\n`;
    prompt += `- Your Majesty\n`;
    prompt += `- morning audience\n\n`;
  }

  prompt += `Previous line for tone only:\n${previousLine}\n\n`;
  prompt += `CURRENT line:\n${currentLine}\n\n`;
  prompt += `Return only the CURRENT line, lightly polished if necessary.`;

  return prompt;
}

async function runPagePolishRecursive(chunk, prevContext, config, depth = 0) {
  if (chunk.length === 0) return;

  // If chunk size is 1, fall back to individual bubble polish
  if (chunk.length === 1) {
    const bubble = chunk[0];
    console.warn("[Page Polish] Falling back to Bubble Polish", { bubbleId: bubble.id });
    btnPolishAllText.textContent = `Bubble fallback: ${bubble.id}`;
    const success = await runPolishForBubble(bubble);
    if (!success) {
      if (bubble.translationCandidates.polish) {
        bubble.translationCandidates.polish.status = "error";
        bubble.translationCandidates.polish.error = "Failed after Bubble Polish fallback.";
      }
    }
    return;
  }

  try {
    await runPagePolishChunk(chunk, prevContext, config);
    
    // Check if any bubble in the chunk failed with a timeout
    const hasTimeout = chunk.some(b => b.translationCandidates.polish.error && b.translationCandidates.polish.error.includes('timed out'));
    
    if (hasTimeout && depth < 3) {
      throw new Error("CHUNK_TIMEOUT");
    }
  } catch (err) {
    if (err.message === "CHUNK_TIMEOUT" || (err.message && err.message.includes("timed out"))) {
      console.warn("[Page Polish] Chunk timeout, splitting into smaller chunks", {
        targetIds: chunk.map(b => b.id),
        size: chunk.length
      });
      
      const mid = Math.ceil(chunk.length / 2);
      const left = chunk.slice(0, mid);
      const right = chunk.slice(mid);
      
      btnPolishAllText.textContent = `Retrying smaller...`;
      await runPagePolishRecursive(left, prevContext, config, depth + 1);
      
      const newPrevContext = left[left.length - 1];
      await runPagePolishRecursive(right, newPrevContext, config, depth + 1);
    } else {
      // Non-timeout error, mark as error and move on
      chunk.forEach(b => {
        if (b.translationCandidates.polish.status === "pending") {
          b.translationCandidates.polish.status = "error";
          b.translationCandidates.polish.error = err.message;
        }
      });
    }
  }
}

async function runPagePolishChunk(chunk, prevContext, config) {
  const engine = translateEngine.value;
  const targetLang = translateTarget.value;
  const model = ollamaModel.value;

  // Mark pending
  chunk.forEach(b => {
    if (b.translationCandidates.polish) {
      b.translationCandidates.polish.status = "pending";
      b.translationCandidates.polish.warning = "";
      b.translationCandidates.polish.source = "page";
    }
  });
  renderTranslationWorkspace();

  const batchData = chunk.map((b) => {
    const item = {
      id: b.id,
      index: bubbles.indexOf(b) + 1,
      currentTranslation: b.translatedText
    };
    if (config.useKorean) {
      item.sourceText = b.originalText;
    }
    if (config.useDrafts) {
      if (b.toriiTranslatedText) item.toriiDraft = b.toriiTranslatedText;
      if (b.translationCandidates.ollama.text) item.ollamaDraft = b.translationCandidates.ollama.text;
    }
    return item;
  });

  let prompt = `You are editing English webtoon dialogue.\n\n`;
  prompt += `Polish the existing English dialogue so it sounds natural, concise, and consistent across the scene.\n\n`;
  prompt += `Do NOT retranslate.\n`;
  prompt += `Do NOT add new meaning.\n`;
  prompt += `Do NOT merge bubbles.\n`;
  prompt += `Do NOT split bubbles.\n`;
  prompt += `Preserve IDs exactly.\n\n`;
  prompt += `Return strict JSON only:\n`;
  prompt += `[ { "id": "...", "polished": "..." } ]\n\n`;

  if (prevContext) {
    prompt += `CONTEXT BEFORE (Reference only):\n`;
    const ctx = {
      id: prevContext.id,
      currentTranslation: prevContext.translatedText
    };
    prompt += `${JSON.stringify(ctx)}\n\n`;
  }

  prompt += `TARGET BUBBLES:\n${JSON.stringify(batchData, null, 2)}\n\n`;
  prompt += `Return strict JSON only for target bubbles.`;

  // Diagnostics

  if (prompt.length > 4000) {
    console.warn(`[Page Polish] Prompt is very large (${prompt.length} chars). This may cause timeouts.`);
  }

  try {
    const payload = { 
      prompt, 
      engine, 
      taskType: "page_polish" 
    };
    if (engine === 'ollama') payload.ollamaModel = model;
    if (engine === 'openrouter') {
      payload.openrouterModel = openrouterModel ? openrouterModel.value : 'x-ai/grok-4.20';
      payload.openrouterReasoning = openrouterReasoning ? openrouterReasoning.value : 'low';
    }

    const response = await authFetch('/api/translate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    if (!response.ok) {
      const errorText = await response.text();
      let errorMsg = `HTTP ${response.status}`;
      try {
        const errorJson = JSON.parse(errorText);
        errorMsg = errorJson.error || errorMsg;
      } catch (e) {}
      
      console.error("[Page Polish] backend error", {
        status: response.status,
        body: errorText
      });
      throw new Error(errorMsg);
    }

    const data = await response.json();
    
    // Clean JSON if needed (sometimes models wrap it)
    let raw = (data.translatedText || "").trim();
    if (raw.includes('```json')) raw = raw.split('```json')[1].split('```')[0].trim();
    else if (raw.includes('```')) raw = raw.split('```')[1].split('```')[0].trim();

    const results = JSON.parse(raw);
    if (!Array.isArray(results)) throw new Error("Output is not an array");

    results.forEach(res => {
      const bubble = chunk.find(b => String(b.id) === String(res.id));
      if (bubble && bubble.translationCandidates.polish) {
        let polished = cleanPolishOutput(res.polished || "");
        const isSuspicious = looksLikeBadPolishOutput(polished, bubble.translatedText);
        
        bubble.translationCandidates.polish.text = polished;
        bubble.translationCandidates.polish.status = "done";
        bubble.translationCandidates.polish.error = "";
        if (isSuspicious) {
          bubble.translationCandidates.polish.warning = "Output may include context or meta-text";
        }
      }
    });

    // Check for missing bubbles in output
    chunk.forEach(b => {
      if (b.translationCandidates.polish.status === "pending") {
        b.translationCandidates.polish.status = "error";
        b.translationCandidates.polish.error = "No polish suggestion returned in batch.";
      }
    });

  } catch (err) {
    console.error(`[LensOCR] Chunk polish error:`, err);
    chunk.forEach(b => {
      if (b.translationCandidates.polish.status === "pending") {
        b.translationCandidates.polish.status = "error";
        b.translationCandidates.polish.error = err.message;
      }
    });
  }
}

btnApplyAllPolish.addEventListener('click', () => {
  const eligibleBubbles = bubbles.filter(b => 
    b.translationCandidates.polish && 
    b.translationCandidates.polish.status === "done" &&
    b.translationCandidates.polish.text &&
    !b.translationCandidates.polish.warning && // Skip those with warnings
    b.translationCandidates.polish.source.startsWith("page")
  );

  if (eligibleBubbles.length === 0) {
    showToast('No safe page polish suggestions available to apply. Suggestions with warnings must be applied manually.', 'warning');
    return;
  }

  const confirmApply = confirm(`Apply polish suggestions to ${eligibleBubbles.length} bubbles? This will overwrite your current final translations.`);
  if (!confirmApply) return;

  eligibleBubbles.forEach(b => {
    b.translatedText = b.translationCandidates.polish.text;
    b.finalTranslationSource = "polish";
    b.toriiDraftUsed = false;
    if (b.uiTranslationText) b.uiTranslationText.value = b.translatedText;
  });

  updateOverlayText();
  renderTranslationWorkspace();
  updateTranslationSummary();
  if (typeof renderTextLayersPreview === 'function') renderTextLayersPreview();
  showToast(`Applied ${eligibleBubbles.length} polish suggestions`, 'success');
  btnApplyAllPolish.style.display = 'none';
});

function updateTranslationSummary() {
  if (!summaryTotal) return;

  const total = bubbles.length;
  const includeNeedsReview = translateNeedsReview.checked;
  
  const eligible = bubbles.filter(b => {
    if (b.skipTranslation) return false;
    if (b.originalText.trim().length === 0) return false;
    if (b.ocrStatus === 'rejected') return false;
    if (b.manuallyAdded && !b.reviewed) return false;
    if (b.sourceType === 'torii_ocr' && !b.reviewed) return false;
    if (b.ocrStatus === 'needsReview' && !includeNeedsReview) return false;
    return true;
  }).length;

  const torii = bubbles.filter(b => b.toriiTranslatedText).length;
  const translated = bubbles.filter(b => b.translatedText && b.translatedText.trim().length > 0).length;
  const missing = total - translated;

  summaryTotal.textContent = total;
  summaryEligible.textContent = eligible;
  summaryTorii.textContent = torii;
  summaryTranslated.textContent = translated;
  summaryMissing.textContent = missing;
  summaryMissing.style.color = missing > 0 ? 'var(--error)' : 'var(--success)';
}

function renderTranslationWorkspace() {
  // 💡 REACT MIGRATION POLYFILL:
  // Handled by React ReviewTextPanel automatically through store sync.
  useStore.getState().setBubbles([...bubbles]);
}

// --- Copy Translation Result ---
btnCopyTranslation.addEventListener('click', async () => {
  const text = bubbles.map(b => b.translatedText || '').filter(t => t.length > 0).join('\n\n');
  if (!text) {
    showToast('No translation to copy yet.', 'error');
    return;
  }

  try {
    await navigator.clipboard.writeText(text);
    btnCopyTranslation.classList.add('copied');
    btnCopyTranslation.querySelector('span').textContent = 'Copied!';
    showToast('Translation copied to clipboard', 'success');

    setTimeout(() => {
      btnCopyTranslation.classList.remove('copied');
      btnCopyTranslation.querySelector('span').textContent = 'Copy All';
    }, 2000);
  } catch {
    const textArea = document.createElement('textarea');
    textArea.value = text;
    document.body.appendChild(textArea);
    textArea.select();
    document.execCommand('copy');
    document.body.removeChild(textArea);
    showToast('Translation copied to clipboard', 'success');
  }
});

// --- Reset ---
function resetToUpload() {
  currentFile = null;
  fileInput.value = '';
  ocrData = null;
  bubbles.forEach(b => { if (b.element) b.element.remove(); });
  bubbles = [];
  manualTypesettingBubbles = [];
  toriiCleanedImage = null;

  // Clean up batch mode if active
  if (isBatchModeActive()) {
    resetBatchMode();
  }

  processingPanel.classList.add('hidden');
  uploadZone.classList.remove('hidden');
  heroSection.style.display = '';

  const ctx = scratchCanvas.getContext('2d');
  ctx.clearRect(0, 0, scratchCanvas.width, scratchCanvas.height);
  imagePreview.src = '';
  imageMeta.innerHTML = '';
  extractedTextContainer.innerHTML = '<p class="placeholder-text" id="extracted-placeholder">Extracted text will appear here...</p>';
  resultsStats.innerHTML = '';
  progressBar.style.width = '0%';
  progressPercent.textContent = '0%';
  
  clearAllCutLines();
  if (longImageHint) longImageHint.classList.add('hidden');
  if (cutLineControls) cutLineControls.classList.add('hidden');
  if (ocrModeAuto) ocrModeAuto.checked = true;

  if (typeof refreshQualityReport === "function") refreshQualityReport();

  // Reset translation
  if (translationWorkspaceList) translationWorkspaceList.innerHTML = '<p class="placeholder-text">No bubbles detected. Run OCR in Step 1 first.</p>';
  updateTranslationSummary();
}

// --- Batch Mode Event Listeners ---
// When batch-ui loads a new page, it fires 'batch:page-loaded' to update main.js state
window.addEventListener('batch:page-loaded', (e) => {
  const { page, pageIndex, totalPages, bubbles: pageBubbles, manualBubbles } = e.detail;

  // Clear current DOM bubbles
  bubbles.forEach(b => { if (b.element) b.element.remove(); });
  manualTypesettingBubbles.forEach(b => { if (b.element) b.element.remove(); });
  bubbles = [];
  manualTypesettingBubbles = [];

  // If the page has been OCR'd, use the proper rendering pipeline
  if (pageBubbles.length > 0) {
    // Route through displayResults → createBubblesFromOCR for proper DOM creation,
    // review items, event bindings, stats, and step unlocking.
    const ocrPayload = {
      text: pageBubbles.map(b => b.originalText || '').join('\n\n'),
      preGroupedBubbles: pageBubbles
    };
    displayResults(ocrPayload);
  } else {
    // Page hasn't been OCR'd yet — reset to clean state
    const textOverlayContainer = safeGetElementById('text-overlay-container');
    if (textOverlayContainer) textOverlayContainer.innerHTML = '';
    extractedTextContainer.innerHTML = '<p class="placeholder-text">No OCR results for this page yet. Run Batch OCR to process.</p>';

    // Keep Step 1 active but lock Steps 2-5
    if (resultsCard) {
      resultsCard.classList.add('disabled');
      safeGetElementById('step-2-body')?.classList.add('hidden');
      const s2Actions = safeGetElementById('step-2-actions');
      if (s2Actions) s2Actions.style.display = 'none';
    }
    if (translateCard) {
      translateCard.classList.add('disabled');
      safeGetElementById('step-3-body')?.classList.add('hidden');
    }
    if (overlayCard) {
      overlayCard.classList.add('disabled');
      safeGetElementById('step-4-body')?.classList.add('hidden');
    }
    if (exportCard) {
      exportCard.classList.add('disabled');
      safeGetElementById('step-5-body')?.classList.add('hidden');
    }
  }
});

// When batch-ui needs to save current page state before switching
window.addEventListener('batch:save-page-state', (e) => {
  const currentBubbles = bubbles.map(b => {
    const { element, contentElement, coverElement, handleElement, uiExtractedText, uiTranslationText, ...rest } = b;
    return rest;
  });
  const currentManualBubbles = manualTypesettingBubbles.map(b => {
    const { element, contentElement, ...rest } = b;
    return rest;
  });

  window.dispatchEvent(new CustomEvent('batch:page-state-response', {
    detail: {
      pageId: e.detail.pageId,
      bubbles: currentBubbles,
      manualBubbles: currentManualBubbles
    }
  }));
});

// When the batch pipeline needs OCR for a page, it delegates here
// so we can use the full visual detection + per-bubble OCR pipeline.
window.addEventListener('batch:ocr-page', async (e) => {
  const { pageId, canvas, fileName } = e.detail;

  try {
    const lang = safeGetElementById('language-select')?.value || 'kor';

    // Create a dedicated worker for this page (same approach as single-image flow)
    const worker = await createWorker(lang, 1, {
      logger: () => {}
    });
    await worker.setParameters({
      tessedit_pageseg_mode: '11',
      preserve_interword_spaces: '1'
    });

    // Step 1: Visual bubble detection (same as single-image flow)
    let regions;
    if (canvas.height > 2500) {
      regions = detectSpeechBubbleRegionsSliced(canvas);
    } else {
      regions = detectSpeechBubbleRegions(canvas);
    }

    // Step 2: Per-bubble OCR with scoring (same as single-image flow)
    const finalBubbles = [];
    let rejectedCount = 0;

    for (let i = 0; i < regions.length; i++) {
      const r = regions[i];
      const crop = cropBubbleCanvas(canvas, r);
      const best = await recognizeBestBubbleText(worker, crop, i + 1);

      if (!best.accepted) {
        rejectedCount++;
        continue;
      }

      const evalResult = evaluateOCRStatus(best, r);

      finalBubbles.push({
        id: `batch-${pageId}-${i}-${Date.now()}`,
        sourceType: 'local_ocr',
        text: best.text,
        originalText: best.text,
        translatedText: '',
        ocrStatus: evalResult.status,
        ocrIssues: evalResult.issues,
        needsReview: evalResult.status === 'needsReview',
        manuallyAdded: false,
        manuallyEdited: false,
        reviewed: false,
        skipTranslation: false,
        bbox: { x0: r.x0, y0: r.y0, x1: r.x1, y1: r.y1 },
        translationCandidates: {
          torii: { text: '', status: 'empty', error: '' },
          ollama: { text: '', status: 'idle', error: '' },
          gemini: { text: '', status: 'idle', error: '' },
          manual: { text: '', status: 'idle' },
          polish: { text: '', status: 'idle', error: '', warning: '', source: '' }
        },
        finalTranslationSource: '',
        toriiTranslatedText: '',
        toriiDraftUsed: false,
        customStyle: null
      });
    }

    await worker.terminate();


    // Respond to the pipeline
    window.dispatchEvent(new CustomEvent('batch:ocr-page-response', {
      detail: { pageId, bubbles: finalBubbles }
    }));

  } catch (err) {
    console.error(`[Batch OCR] Error processing ${fileName}:`, err);
    window.dispatchEvent(new CustomEvent('batch:ocr-page-response', {
      detail: { pageId, bubbles: [] }
    }));
  }
});

// --- Paste Support ---
document.addEventListener('paste', (e) => {
  if (isProcessing) return;

  const items = e.clipboardData?.items;
  if (!items) return;

  for (const item of items) {
    if (item.type.startsWith('image/')) {
      e.preventDefault();
      const file = item.getAsFile();
      if (file) handleFile(file);
      break;
    }
  }
});

// --- Global drag/drop prevention (avoid opening images in browser) ---
document.addEventListener('dragover', (e) => e.preventDefault());
document.addEventListener('drop', (e) => e.preventDefault());

// --- Algorithmic Bubble Detection (Two-Stage Layout) ---


function gap1D(a0, a1, b0, b1) {
  return Math.max(0, Math.max(a0, b0) - Math.min(a1, b1));
}

function overlapRatio(a0, a1, b0, b1) {
  let overlap = Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));
  let hA = a1 - a0;
  let hB = b1 - b0;
  if (hA === 0 && hB === 0) return 0;
  return overlap / Math.min(hA, hB);
}

function getCoord(item, key) {
  return item[key] ?? item.bbox?.[key] ?? 0;
}

function boxFromItems(items) {
  if (!items || items.length === 0) {
    return { x0: 0, y0: 0, x1: 0, y1: 0, width: 0, height: 0 };
  }

  const x0 = Math.min(...items.map(i => getCoord(i, "x0")));
  const y0 = Math.min(...items.map(i => getCoord(i, "y0")));
  const x1 = Math.max(...items.map(i => getCoord(i, "x1")));
  const y1 = Math.max(...items.map(i => getCoord(i, "y1")));

  return {
    x0,
    y0,
    x1,
    y1,
    width: x1 - x0,
    height: y1 - y0
  };
}

function robustMedian(values, fallback) {
  if (!values || values.length === 0) return fallback;
  let sorted = [...values].sort((a,b) => a-b);
  // Remove top and bottom 10% outliers
  let start = Math.floor(sorted.length * 0.1);
  let end = Math.ceil(sorted.length * 0.9);
  let trimmed = sorted.slice(start, end);
  if (trimmed.length === 0) trimmed = sorted;
  let mid = Math.floor(trimmed.length / 2);
  return trimmed[mid];
}

function connectedComponents(items, shouldMerge) {
  let labels = new Array(items.length).fill(-1);
  let currentLabel = 0;
  for (let i = 0; i < items.length; i++) {
    if (labels[i] !== -1) continue;
    let stack = [i];
    labels[i] = currentLabel;
    while (stack.length > 0) {
      let curr = stack.pop();
      for (let j = 0; j < items.length; j++) {
        if (labels[j] === -1 && shouldMerge(items[curr], items[j])) {
          labels[j] = currentLabel;
          stack.push(j);
        }
      }
    }
    currentLabel++;
  }
  let groups = [];
  for (let i = 0; i < currentLabel; i++) groups.push([]);
  for (let i = 0; i < items.length; i++) {
    groups[labels[i]].push(items[i]);
  }
  return groups;
}

function sameTextLine(a, b, medianH) {
  let yOverlap = overlapRatio(a.y0, a.y1, b.y0, b.y1);
  let yGap = gap1D(a.y0, a.y1, b.y0, b.y1);
  let xGap = gap1D(a.x0, a.x1, b.x0, b.x1);
  
  // Same line if strong y-overlap or very close centers, and x gap is small
  if (yOverlap > 0.4 || yGap < medianH * 0.5) {
    if (xGap < medianH * 2.0) return true;
  }
  return false;
}

function sameBubbleLines(lineA, lineB, medianH) {
  let yGap = gap1D(lineA.y0, lineA.y1, lineB.y0, lineB.y1);
  let xOverlap = overlapRatio(lineA.x0, lineA.x1, lineB.x0, lineB.x1);
  let xGap = gap1D(lineA.x0, lineA.x1, lineB.x0, lineB.x1);
  
  // Lines belong to the same bubble if vertical gap is reasonable
  // AND they are horizontally related (overlap, or very close x gap).
  if (yGap < medianH * 2.5) {
    if (xOverlap > 0.1 || xGap < medianH * 1.5) {
      return true;
    }
  }
  return false;
}

function groupWordsIntoBubbles(rawWords) {
  if (!rawWords || rawWords.length === 0) return [];

  // A. Normalize & Filter
  let validWords = [];
  rawWords.forEach(w => {
    let text = (w.text || '').trim();
    if (text.length === 0) return;
    
    let isHangul = /[가-힣]/.test(text);
    let confidence = w.confidence !== undefined ? w.confidence : 100;
    
    // B. Low OCR confidence filter
    // If it's Hangul, NEVER remove it just because confidence is low
    // For non-Hangul noise (like artwork), apply a confidence filter of 10
    if (!isHangul && confidence < 10) return;
    
    // Ignore tiny pure-symbol hallucinations
    let isJustSymbols = /^[^a-zA-Z0-9가-힣]+$/.test(text);
    if (isJustSymbols && text.length < 2) return;

    if (
      !w.bbox ||
      !Number.isFinite(w.bbox.x0) ||
      !Number.isFinite(w.bbox.y0) ||
      !Number.isFinite(w.bbox.x1) ||
      !Number.isFinite(w.bbox.y1) ||
      w.bbox.x1 <= w.bbox.x0 ||
      w.bbox.y1 <= w.bbox.y0
    ) return;
    
    validWords.push({
      text: text,
      confidence: confidence,
      x0: w.bbox.x0,
      y0: w.bbox.y0,
      x1: w.bbox.x1,
      y1: w.bbox.y1,
      w: w.bbox.x1 - w.bbox.x0,
      h: w.bbox.y1 - w.bbox.y0
    });
  });

  if (DEBUG_OCR) {
    console.table(validWords.map(w => ({ text: w.text, conf: w.confidence, x0: Math.round(w.x0), y0: Math.round(w.y0) })));
  }

  if (validWords.length === 0) return [];

  // C. Compute robust median height
  let heights = validWords.map(w => w.h);
  let medianH = robustMedian(heights, 20);
  // Cap the threshold so giant noise doesn't blow it up
  medianH = Math.min(medianH, 60); 

  // D. Group words into lines
  let lineGroups = connectedComponents(validWords, (a, b) => sameTextLine(a, b, medianH));
  
  let lines = lineGroups.map(group => {
    let box = boxFromItems(group);
    // sort words left to right
    group.sort((a,b) => a.x0 - b.x0);
    return {
      words: group,
      text: group.map(w => w.text).join(' '),
      ...box
    };
  });

  // E. Group lines into bubbles
  let bubbleGroups = connectedComponents(lines, (a, b) => sameBubbleLines(a, b, medianH));

  let bubbles = bubbleGroups.map((group, index) => {
    let box = boxFromItems(group);
    // F. Sort lines inside bubble (Top-to-Bottom)
    group.sort((a,b) => a.y0 - b.y0);
    return {
      id: index + 1,
      lines: group,
      text: group.map(l => l.text).join('\n'),
      words: group.flatMap(l => l.words),
      ...box
    };
  });

  // G. Sort bubbles (Webtoon Order: Top-to-Bottom, Left-to-Right on same row)
  bubbles.sort((a,b) => {
    if (Math.abs(a.y0 - b.y0) < medianH * 2) {
      return a.x0 - b.x0; // Left-to-Right
    }
    return a.y0 - b.y0; // Top-to-Bottom
  });

  if (DEBUG_OCR) {
    console.table(bubbles.map(b => ({
      bubble: b.id,
      text: b.text,
      x0: Math.round(b.x0),
      y0: Math.round(b.y0),
      x1: Math.round(b.x1),
      y1: Math.round(b.y1),
      words: b.words.length
    })));
  }

  // Map to the object shape the UI expects
  return bubbles.map(b => ({
    text: b.text,
    bbox: { x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1 }
  }));
}

// --- Overlay Logic ---
// --- Overlay Helpers ---
function computeCoverBox(bbox, words) {
  let textBox = null;
  if (words && words.length > 0) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    words.forEach(w => {
      if (w.bbox) {
        minX = Math.min(minX, w.bbox.x0);
        minY = Math.min(minY, w.bbox.y0);
        maxX = Math.max(maxX, w.bbox.x1);
        maxY = Math.max(maxY, w.bbox.y1);
      }
    });
    if (minX !== Infinity) {
      textBox = { x0: minX, y0: minY, x1: maxX, y1: maxY };
    }
  }

  if (textBox) {
    const cx = (textBox.x0 + textBox.x1) / 2;
    const cy = (textBox.y0 + textBox.y1) / 2;
    const textW = textBox.x1 - textBox.x0;
    const textH = textBox.y1 - textBox.y0;
    
    // Aggressive padding for short/one-word bubbles (small text area)
    const isShortText = textW < 80 || textH < 40;
    const padX = isShortText ? 0.30 : 0.12;
    const padY = isShortText ? 0.30 : 0.15;
    
    const w = textW * (1 + padX * 2);
    const h = textH * (1 + padY * 2);
    let rx0 = cx - w / 2;
    let ry0 = cy - h / 2;
    let rx1 = cx + w / 2;
    let ry1 = cy + h / 2;

    // Clamp to bubble bounds
    rx0 = Math.max(rx0, bbox.x0);
    ry0 = Math.max(ry0, bbox.y0);
    rx1 = Math.min(rx1, bbox.x1);
    ry1 = Math.min(ry1, bbox.y1);

    return { x0: rx0, y0: ry0, x1: rx1, y1: ry1 };
  } else {
    // Fallback: generous inset from bubble bbox
    const w = bbox.x1 - bbox.x0;
    const h = bbox.y1 - bbox.y0;
    return {
      x0: bbox.x0 + w * 0.10,
      y0: bbox.y0 + h * 0.10,
      x1: bbox.x1 - w * 0.10,
      y1: bbox.y1 - h * 0.10
    };
  }
}

function computeTranslationBox(bbox) {
  const w = bbox.x1 - bbox.x0;
  const h = bbox.y1 - bbox.y0;

  return {
    x0: bbox.x0 + w * 0.08,
    y0: bbox.y0 + h * 0.14,
    x1: bbox.x1 - w * 0.08,
    y1: bbox.y1 - h * 0.14
  };
}

function inpaintBubble(image, bbox, coverBox) {
  try {
    if (!image || !image.src) return null;
    const canvas = document.createElement('canvas');
    const w = Math.floor(bbox.x1 - bbox.x0);
    const h = Math.floor(bbox.y1 - bbox.y0);
    if (w <= 0 || h <= 0) return null;
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(image, bbox.x0, bbox.y0, w, h, 0, 0, w, h);
    
    const imgData = ctx.getImageData(0, 0, w, h);
    const data = imgData.data;
    
    const cx0 = Math.max(0, Math.floor(coverBox.x0 - bbox.x0));
    const cy0 = Math.max(0, Math.floor(coverBox.y0 - bbox.y0));
    const cx1 = Math.min(w, Math.floor(coverBox.x1 - bbox.x0));
    const cy1 = Math.min(h, Math.floor(coverBox.y1 - bbox.y0));

    let lumSum = 0, lumCount = 0;
    const lums = [];
    for (let y = cy0; y < cy1; y++) {
      for (let x = cx0; x < cx1; x++) {
        const idx = (y * w + x) * 4;
        const l = 0.299*data[idx] + 0.587*data[idx+1] + 0.114*data[idx+2];
        lums.push(l);
        lumSum += l;
        lumCount++;
      }
    }
    
    if (lumCount === 0) return { dataUrl: canvas.toDataURL(), isDark: false };
    
    const meanLum = lumSum / lumCount;
    lums.sort((a,b) => a-b);
    const p10 = lums[Math.floor(lumCount * 0.1)];
    const p90 = lums[Math.floor(lumCount * 0.9)];
    
    const isDarkText = Math.abs(meanLum - p90) < Math.abs(meanLum - p10);
    const threshold = (p10 + p90) / 2;
    
    const mask = new Uint8Array(w * h);
    for (let y = cy0; y < cy1; y++) {
      for (let x = cx0; x < cx1; x++) {
        const idx = (y * w + x) * 4;
        const l = 0.299*data[idx] + 0.587*data[idx+1] + 0.114*data[idx+2];
        let isText = isDarkText ? (l < threshold - 10) : (l > threshold + 10);
        if (isText) mask[y * w + x] = 1;
      }
    }
    
    const mask2 = new Uint8Array(w * h);
    for (let y = cy0; y < cy1; y++) {
      for (let x = cx0; x < cx1; x++) {
        if (mask[y * w + x]) {
          for (let dy = -4; dy <= 4; dy++) {
            for (let dx = -4; dx <= 4; dx++) {
              const ny = y + dy, nx = x + dx;
              if (ny >= 0 && ny < h && nx >= 0 && nx < w) {
                mask2[ny * w + nx] = 1;
              }
            }
          }
        }
      }
    }
    
    let hasText = false;
    for (let i = 0; i < mask2.length; i++) {
      if (mask2[i]) { hasText = true; break; }
    }

    if (hasText) {
      for (let iter = 0; iter < 80; iter++) {
        const oldData = new Uint8ClampedArray(data);
        for (let y = cy0; y < cy1; y++) {
          for (let x = cx0; x < cx1; x++) {
            if (mask2[y * w + x]) {
              let r = 0, g = 0, b = 0, a = 0, weight = 0;
              for (let dy = -1; dy <= 1; dy++) {
                for (let dx = -1; dx <= 1; dx++) {
                  if (dx === 0 && dy === 0) continue;
                  const ny = y + dy, nx = x + dx;
                  if (ny >= 0 && ny < h && nx >= 0 && nx < w) {
                    const nIdx = (ny * w + nx) * 4;
                    const w_n = mask2[ny * w + nx] ? 1 : 15;
                    r += oldData[nIdx] * w_n;
                    g += oldData[nIdx+1] * w_n;
                    b += oldData[nIdx+2] * w_n;
                    a += oldData[nIdx+3] * w_n;
                    weight += w_n;
                  }
                }
              }
              if (weight > 0) {
                const idx = (y * w + x) * 4;
                data[idx] = r / weight;
                data[idx+1] = g / weight;
                data[idx+2] = b / weight;
                data[idx+3] = a / weight;
              }
            }
          }
        }
      }
    }

    let bgLums = 0, bgCount = 0;
    for (let y = cy0; y < cy1; y++) {
      for (let x = cx0; x < cx1; x++) {
        if (!mask2[y*w + x]) {
          const idx = (y * w + x) * 4;
          const l = 0.299*data[idx] + 0.587*data[idx+1] + 0.114*data[idx+2];
          bgLums += l;
          bgCount++;
        }
      }
    }
    const isDark = bgCount > 0 && (bgLums / bgCount < 120);

    ctx.putImageData(imgData, 0, 0);
    return { dataUrl: canvas.toDataURL(), isDark };
  } catch (e) {
    console.error("[LensOCR] Inpainting failed:", e);
    return null;
  }
}

// --- Overlay Logic ---
window.createBubblesFromOCR = createBubblesFromOCR;
function getDefaultStyleForType(type) {
  const t = (type || 'speech').toLowerCase();
  let presets = null;
  if (typeof useStore !== 'undefined') {
    presets = useStore.getState().typographyPresets;
  }
  
  if (!presets) {
    // Fallback if store isn't available
    const base = {
      fontFamily: "CCMightyMouth", fontStyle: 'normal', fontWeight: 'normal', textDecoration: 'none', fontSize: null, autoFitText: true, textAlign: 'center', verticalAlign: 'center', lineHeight: 1.1, letterSpacing: 0, color: '#000000', strokeColor: '#ffffff', strokeWidth: 0.5, opacity: 1, rotation: 0, paddingTop: 4, paddingRight: 4, paddingBottom: 4, paddingLeft: 4
    };
    return { ...base };
  }

  const preset = presets[t] || presets['speech'] || {};
  return structuredClone(preset);
}

function createBubblesFromOCR(data) {
  
  // Clear existing bubbles
  bubbles.forEach(b => { if (b.element) b.element.remove(); });
  bubbles = [];
  extractedTextContainer.innerHTML = '';
  translationTextContainer.innerHTML = '';
  
  if (!data) {
    console.error('[LensOCR] No data provided to createBubblesFromOCR');
    return;
  }

  // Use the new Word-Spacing algorithm to mathematically cluster words into bubbles
  let sourceData = [];
  
  if (data.preGroupedBubbles) {
    sourceData = data.preGroupedBubbles;
  } else {
    if (data.words && data.words.length > 0) {
      sourceData = groupWordsIntoBubbles(data.words);
    }
    
    // Fallback to Tesseract blocks if word clustering fails
    if (sourceData.length === 0) {
      console.warn('[LensOCR] Word clustering yielded 0 segments. Falling back to blocks.');
      let rawBlocks = data.blocks || data.paragraphs || [];
      sourceData = rawBlocks.filter(block => {
        const text = (block.text || '').trim();
        if (text.length === 0) return false;
        const koreanChars = text.match(/[가-힣]/g) || [];
        const englishChars = text.match(/[a-zA-Z]/g) || [];
        if (koreanChars.length === 0 && englishChars.length === 0) return false;
        return true;
      });
    }
  }
  
  
  if (sourceData.length === 0 && data.text && data.text.trim().length > 0) {
    console.warn('[LensOCR] No segments found, but text exists. Creating a single bubble for the whole text.');
    // Create a dummy segment for the whole text
    sourceData.push({
      text: data.text,
      bbox: { x0: 0, y0: 0, x1: data.width || 100, y1: data.height || 100 }
    });
  }
  
  const img = imagePreview;
  let naturalWidth = img.naturalWidth;
  let naturalHeight = img.naturalHeight;

  // Fallback for dimensions if not loaded yet
  if (!naturalWidth || !naturalHeight) {
    console.warn('[LensOCR] Image natural dimensions not ready, using data dimensions or defaults.');
    naturalWidth = data.width || 800;
    naturalHeight = data.height || 600;
  }

  sourceData.forEach((segment, index) => {
    const text = (segment.text || "").trim();
    // Allow empty text bubbles if they have a bbox (manual or Torii detection)
    if (text.length === 0 && !segment.bbox) return;
    
    const bbox = segment.bbox || { x0: 0, y0: 0, x1: 50, y1: 50 };
    
    let coverBox = computeCoverBox(bbox, segment.words);
    if(coverBox.x1 <= coverBox.x0) coverBox.x1 = coverBox.x0 + 1;
    if(coverBox.y1 <= coverBox.y0) coverBox.y1 = coverBox.y0 + 1;
    
    let translationBox = computeTranslationBox(bbox);
    if(translationBox.x1 <= translationBox.x0) translationBox.x1 = translationBox.x0 + 1;
    if(translationBox.y1 <= translationBox.y0) translationBox.y1 = translationBox.y0 + 1;
    
    const bubbleObj = {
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
    };
    bubbles.push(bubbleObj);
  });
  
  renderTranslationWorkspace();
  updateTranslationSummary();
  // Removed updateOverlayStyles() to prevent resetting independent bubble typography
  updateOverlayText(); // Ensure text-overlay-container becomes visible
}

// --- Visual Speech Bubble Detection Algorithms ---
// Hybrid multi-stage detector: white → gray/beige → tinted

function detectBubblesByThreshold(imgData, width, height, minBrightness, maxChroma, minDim) {
  const mask = new Uint8Array(width * height);
  for (let i = 0; i < width * height; i++) {
    const r = imgData[i * 4];
    const g = imgData[i * 4 + 1];
    const b = imgData[i * 4 + 2];
    const brightness = (r + g + b) / 3;
    const chroma = Math.max(r, g, b) - Math.min(r, g, b);
    if (brightness >= minBrightness && chroma <= maxChroma) {
      mask[i] = 1;
    }
  }

  // Border flood-fill exclusion: mark border-connected qualifying pixels as background
  const q = [];
  for (let x = 0; x < width; x++) {
    if (mask[x] === 1) { mask[x] = 2; q.push(x); }
    if (mask[(height - 1) * width + x] === 1) { mask[(height - 1) * width + x] = 2; q.push((height - 1) * width + x); }
  }
  for (let y = 0; y < height; y++) {
    if (mask[y * width] === 1) { mask[y * width] = 2; q.push(y * width); }
    if (mask[y * width + width - 1] === 1) { mask[y * width + width - 1] = 2; q.push(y * width + width - 1); }
  }

  let head = 0;
  const dx4 = [-1, 1, 0, 0];
  const dy4 = [0, 0, -1, 1];
  while (head < q.length) {
    const idx = q[head++];
    const x = idx % width;
    const y = Math.floor(idx / width);
    for (let d = 0; d < 4; d++) {
      const nx = x + dx4[d];
      const ny = y + dy4[d];
      if (nx >= 0 && nx < width && ny >= 0 && ny < height) {
        const nidx = ny * width + nx;
        if (mask[nidx] === 1) {
          mask[nidx] = 2;
          q.push(nidx);
        }
      }
    }
  }

  // Find connected components of remaining interior pixels (value === 1)
  const regions = [];
  for (let i = 0; i < width * height; i++) {
    if (mask[i] === 1) {
      const compQ = [i];
      mask[i] = 3;
      let minX = i % width, maxX = minX;
      let minY = Math.floor(i / width), maxY = minY;
      let compHead = 0;

      while (compHead < compQ.length) {
        const idx = compQ[compHead++];
        const x = idx % width;
        const y = Math.floor(idx / width);
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;

        for (let d = 0; d < 4; d++) {
          const nx = x + dx4[d];
          const ny = y + dy4[d];
          if (nx >= 0 && nx < width && ny >= 0 && ny < height) {
            const nidx = ny * width + nx;
            if (mask[nidx] === 1) {
              mask[nidx] = 3;
              compQ.push(nidx);
            }
          }
        }
      }

      const w = maxX - minX + 1;
      const h = maxY - minY + 1;
      const area = compQ.length;
      const boxArea = w * h;

      // Filter: size, aspect ratio, fill ratio
      if (w > minDim && h > minDim && w < width * 0.9 && h < height * 0.9) {
        if (w / h < 10 && h / w < 10) {
          if (area > boxArea * 0.3 && area < boxArea * 0.95) {
            const pad = 20;
            regions.push({
              x0: Math.max(0, minX - pad),
              y0: Math.max(0, minY - pad),
              x1: Math.min(width, maxX + pad),
              y1: Math.min(height, maxY + pad)
            });
          }
        }
      }
    }
  }

  return regions;
}

function mergeOverlappingRegions(regions) {
  const merged = [];
  regions.forEach(r => {
    let overlapped = false;
    for (let m of merged) {
      if (
        r.x0 < m.x1 + 10 && r.x1 > m.x0 - 10 &&
        r.y0 < m.y1 + 10 && r.y1 > m.y0 - 10
      ) {
        m.x0 = Math.min(m.x0, r.x0);
        m.y0 = Math.min(m.y0, r.y0);
        m.x1 = Math.max(m.x1, r.x1);
        m.y1 = Math.max(m.y1, r.y1);
        overlapped = true;
        break;
      }
    }
    if (!overlapped) {
      merged.push({ ...r });
    }
  });
  return merged;
}

function detectSpeechBubbleRegions(canvas) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const width = canvas.width;
  const height = canvas.height;
  const imgData = ctx.getImageData(0, 0, width, height).data;

  // Stage 1: White bubbles (brightness >= 240, chroma <= 15) — stable, always runs
  const whiteBubbles = detectBubblesByThreshold(imgData, width, height, 240, 15, 150);

  if (!ENABLE_NON_WHITE_BUBBLES) {
    // Default path: white-only detection (stable, regression-safe)
    const merged = mergeOverlappingRegions(whiteBubbles);
    return merged.sort((a, b) => a.y0 - b.y0);
  }

  // --- Experimental: non-white bubble stages (gated by ENABLE_NON_WHITE_BUBBLES) ---

  // Stage 2: Gray/beige bubbles (brightness >= 170, chroma <= 45)
  const grayBubbles = detectBubblesByThreshold(imgData, width, height, 170, 45, 150);

  // Stage 3: Lightly tinted bubbles (brightness >= 140, chroma <= 65)
  const tintedBubbles = detectBubblesByThreshold(imgData, width, height, 140, 65, 150);

  // Merge all detections and deduplicate overlapping regions
  const allRegions = [...whiteBubbles, ...grayBubbles, ...tintedBubbles];
  const merged = mergeOverlappingRegions(allRegions);
  
  return merged.sort((a, b) => a.y0 - b.y0);
}

function detectSpeechBubbleRegionsSliced(fullCanvas) {
  const width = fullCanvas.width;
  const height = fullCanvas.height;
  const sliceHeight = 1600;
  const overlap = 200;
  
  let allRegions = [];
  let currentY = 0;
  let sliceCount = 0;
  
  while (currentY < height) {
    let currentSliceHeight = Math.min(sliceHeight, height - currentY);
    
    // Create slice canvas
    const sliceCanvas = document.createElement('canvas');
    sliceCanvas.width = width;
    sliceCanvas.height = currentSliceHeight;
    const sctx = sliceCanvas.getContext('2d', { willReadFrequently: true });
    sctx.drawImage(fullCanvas, 0, currentY, width, currentSliceHeight, 0, 0, width, currentSliceHeight);
    
    
    // Detect bubbles in slice
    const sliceRegions = detectSpeechBubbleRegions(sliceCanvas);
    
    // Remap to global coordinates
    sliceRegions.forEach(r => {
      allRegions.push({
        x0: r.x0,
        y0: r.y0 + currentY,
        x1: r.x1,
        y1: r.y1 + currentY
      });
    });
    
    currentY += (sliceHeight - overlap);
    sliceCount++;
  }
  
  
  // Merge overlap duplicates
  const merged = mergeOverlappingRegions(allRegions);
  
  return merged.sort((a, b) => a.y0 - b.y0);
}

function cropBubbleCanvas(fullCanvas, region) {
  const w = region.x1 - region.x0;
  const h = region.y1 - region.y0;
  const crop = document.createElement('canvas');
  crop.width = w;
  crop.height = h;
  const ctx = crop.getContext('2d');
  ctx.drawImage(fullCanvas, region.x0, region.y0, w, h, 0, 0, w, h);
  return crop;
}

function upscaleCanvas(cropCanvas, scale) {
  let actualScale = scale;
  const maxDim = 2500;
  if (cropCanvas.width * scale > maxDim || cropCanvas.height * scale > maxDim) {
    actualScale = Math.min(scale, maxDim / Math.max(cropCanvas.width, cropCanvas.height));
    if (actualScale < 1) actualScale = 1;
  }

  const w = cropCanvas.width;
  const h = cropCanvas.height;
  const scaled = document.createElement("canvas");
  scaled.width = Math.floor(w * actualScale);
  scaled.height = Math.floor(h * actualScale);
  const ctx = scaled.getContext("2d", { willReadFrequently: true });
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(cropCanvas, 0, 0, scaled.width, scaled.height);
  return scaled;
}

function preprocessMildGray(cropCanvas, scale) {
  const scaled = upscaleCanvas(cropCanvas, scale);
  const ctx = scaled.getContext("2d", { willReadFrequently: true });
  const img = ctx.getImageData(0, 0, scaled.width, scaled.height);
  const data = img.data;

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];

    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const brightness = (r + g + b) / 3;
    const chroma = max - min;

    if (chroma > 65 && brightness > 45) {
      data[i] = 255;
      data[i + 1] = 255;
      data[i + 2] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return scaled;
}

function preprocessBubbleCrop(cropCanvas, options = { threshold: 165, removeLargeComponents: false }) {
  const scaled = upscaleCanvas(cropCanvas, 2);
  const ctx = scaled.getContext("2d", { willReadFrequently: true });
  const img = ctx.getImageData(0, 0, scaled.width, scaled.height);
  const data = img.data;

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];

    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const brightness = (r + g + b) / 3;
    const chroma = max - min;

    if (chroma > 65 && brightness > 45) {
      data[i] = 255;
      data[i + 1] = 255;
      data[i + 2] = 255;
      continue;
    }

    if (brightness < options.threshold && chroma < 80) {
      data[i] = 0;
      data[i + 1] = 0;
      data[i + 2] = 0;
    } else {
      data[i] = 255;
      data[i + 1] = 255;
      data[i + 2] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);

  if (options.removeLargeComponents) {
    removeLargeDarkComponents(scaled);
  }

  return scaled;
}

function removeLargeDarkComponents(canvas) {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const w = canvas.width;
  const h = canvas.height;

  const img = ctx.getImageData(0, 0, w, h);
  const data = img.data;

  const visited = new Uint8Array(w * h);
  const totalArea = w * h;

  function isBlack(idx) {
    const p = idx * 4;
    return data[p] < 20 && data[p + 1] < 20 && data[p + 2] < 20;
  }

  function whiten(indexes) {
    for (const idx of indexes) {
      const p = idx * 4;
      data[p] = 255;
      data[p + 1] = 255;
      data[p + 2] = 255;
    }
  }

  const dirs = [-1, 1, -w, w];

  for (let start = 0; start < w * h; start++) {
    if (visited[start] || !isBlack(start)) continue;

    const stack = [start];
    const pixels = [];
    visited[start] = 1;

    let minX = start % w;
    let maxX = minX;
    let minY = Math.floor(start / w);
    let maxY = minY;
    let touchesBorder = false;

    while (stack.length) {
      const idx = stack.pop();
      pixels.push(idx);

      const x = idx % w;
      const y = Math.floor(idx / w);

      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;

      if (x <= 1 || y <= 1 || x >= w - 2 || y >= h - 2) {
        touchesBorder = true;
      }

      for (const d of dirs) {
        const n = idx + d;
        if (n < 0 || n >= w * h) continue;

        const nx = n % w;

        // prevent left/right wrap
        if (d === -1 && x === 0) continue;
        if (d === 1 && x === w - 1) continue;

        if (!visited[n] && isBlack(n)) {
          visited[n] = 1;
          stack.push(n);
        }
      }
    }

    const area = pixels.length;
    const bw = maxX - minX + 1;
    const bh = maxY - minY + 1;

    const tooLarge =
      area > totalArea * 0.012 ||
      bw > w * 0.65 ||
      bh > h * 0.65;

    if (touchesBorder || tooLarge) {
      whiten(pixels);
    }
  }

  ctx.putImageData(img, 0, 0);
}

function measureTextLikeInk(canvas) {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const w = canvas.width;
  const h = canvas.height;

  const img = ctx.getImageData(0, 0, w, h).data;
  const visited = new Uint8Array(w * h);

  function isBlack(idx) {
    const p = idx * 4;
    return img[p] < 20 && img[p + 1] < 20 && img[p + 2] < 20;
  }

  let blackPixels = 0;
  let smallComponents = 0;

  const dirs = [-1, 1, -w, w];

  for (let start = 0; start < w * h; start++) {
    if (visited[start] || !isBlack(start)) continue;

    const stack = [start];
    visited[start] = 1;

    let area = 0;
    let minX = start % w;
    let maxX = minX;
    let minY = Math.floor(start / w);
    let maxY = minY;

    while (stack.length) {
      const idx = stack.pop();
      area++;
      blackPixels++;

      const x = idx % w;
      const y = Math.floor(idx / w);

      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;

      for (const d of dirs) {
        const n = idx + d;
        if (n < 0 || n >= w * h) continue;

        if (d === -1 && x === 0) continue;
        if (d === 1 && x === w - 1) continue;

        if (!visited[n] && isBlack(n)) {
          visited[n] = 1;
          stack.push(n);
        }
      }
    }

    const bw = maxX - minX + 1;
    const bh = maxY - minY + 1;

    // Text-like components are small/medium black blobs.
    if (
      area >= 8 &&
      area <= w * h * 0.006 &&
      bw <= w * 0.35 &&
      bh <= h * 0.35
    ) {
      smallComponents++;
    }
  }

  return {
    smallComponents,
    textInkRatio: blackPixels / Math.max(1, w * h)
  };
}

async function recognizeBestBubbleText(worker, cropCanvas, regionIndex) {
  // Binarized variants work best for Korean webtoon text.
  // Color upscaling produces empty/garbage output from Tesseract WASM.
  // 3 variants × 1 PSM = 3 recognitions per bubble (fast, ~5s per region)
  const variants = [
    { name: "threshold_175", canvas: preprocessBubbleCrop(cropCanvas, { threshold: 175, removeLargeComponents: false }) },
    { name: "threshold_150", canvas: preprocessBubbleCrop(cropCanvas, { threshold: 150, removeLargeComponents: false }) },
    { name: "threshold_165_clean", canvas: preprocessBubbleCrop(cropCanvas, { threshold: 165, removeLargeComponents: true }) }
  ];

  const psms = ["6"];
  const candidates = [];

  for (const variant of variants) {
    for (const psm of psms) {
      try {
        await worker.setParameters({
          tessedit_pageseg_mode: psm,
          preserve_interword_spaces: "1"
        });

        const { data } = await worker.recognize(variant.canvas);

        candidates.push({
          region: regionIndex,
          variant: variant.name,
          psm,
          ...scoreKoreanOCR(data, variant.canvas)
        });
      } catch (err) {
        console.error(`[LensOCR] Tesseract error on region ${regionIndex}, variant ${variant.name}, PSM ${psm}:`, err);
      }
    }
  }

  candidates.sort((a, b) => b.score - a.score);

  if (DEBUG_OCR) {
    console.table(candidates.map(c => ({
      region: c.region,
      variant: c.variant,
      psm: c.psm,
      accepted: c.accepted,
      score: Math.round(c.score),
      text: c.text?.replace(/\n/g, '\\n'),
      reason: c.reason,
      hangulCount: c.metrics?.hangulCount,
      medianConf: c.metrics?.medianConf,
      garbageRatio: Number(c.metrics?.garbageRatio || 0).toFixed(2),
      singleSylLines: c.metrics?.singleSyllableLines,
      veryShortLines: c.metrics?.veryShortLines,
      hasRealWordBoxes: c.metrics?.hasRealWordBoxes
    })));
  }

  return candidates[0] || {
    accepted: false,
    text: "",
    score: -9999,
    reason: "no OCR candidate"
  };
}

// --- OCR Contamination Filter ---
function looksLikeNonKoreanContamination(text) {
  const raw = String(text || "");
  const latin = (raw.match(/[a-zA-Z]/g) || []).length;
  const hangul = (raw.match(/[가-힣]/g) || []).length;
  const lower = raw.toLowerCase();

  // Direct English phrase detection
  if (lower.includes("here is the translation")) return true;
  if (lower.includes("translation:")) return true;
  if (lower.includes("romanization")) return true;
  if (lower.includes("translated")) return true;
  if (lower.includes("original text")) return true;

  // Latin-dominant with insufficient Korean
  if (latin >= 10 && hangul < 4) return true;
  if (latin > hangul * 2 && hangul < 8) return true;

  return false;
}

function analyzeKoreanLines(text) {
  const lines = String(text || "")
    .split(/\n+/)
    .map(l => l.trim())
    .filter(Boolean);

  const compact = text.replace(/\s+/g, "");
  const oneWordBubble = /^[가-힣]{1,3}[.,?!…]*$/.test(compact);

  let singleSyllableLines = 0;
  let veryShortLines = 0;
  let goodLines = 0;

  for (const line of lines) {
    const hangulCount = (line.match(/[가-힣]/g) || []).length;

    if (!oneWordBubble && hangulCount === 1) singleSyllableLines++;
    if (!oneWordBubble && hangulCount <= 2) veryShortLines++;
    if (hangulCount >= 3) goodLines++;
  }

  return {
    lines,
    oneWordBubble,
    singleSyllableLines,
    veryShortLines,
    goodLines
  };
}

function scoreKoreanOCR(ocrData, processedCanvas) {
  const raw = ocrData?.text || "";
  // Diagnostic: log raw Tesseract output before cleaning
  const text = cleanKoreanBubbleTextStrict(raw);

  if (!text) {
    return {
      accepted: false,
      text: "",
      score: -9999,
      reason: "empty after cleaning",
      metrics: {}
    };
  }

  const compactText = text.replace(/\s+/g, "");
  const rawCompact = raw.replace(/\s+/g, "");

  const hangulCount = (compactText.match(/[가-힣]/g) || []).length;
  const rawLen = Math.max(1, rawCompact.length);

  const garbageCount = (rawCompact.match(/[^가-힣0-9.,?!…]/g) || []).length;
  const garbageRatio = garbageCount / rawLen;

  let words = [];
  if (Array.isArray(ocrData?.words)) {
    words = ocrData.words;
  } else if (Array.isArray(ocrData?.blocks)) {
    ocrData.blocks.forEach(b => {
      (b.paragraphs || []).forEach(p => {
        (p.lines || []).forEach(l => {
          (l.words || []).forEach(w => words.push(w));
        });
      });
    });
  }

  const hasRealWordBoxes = words.length > 0;
  if (!hasRealWordBoxes) {
    // DO NOT use fake word confidence. Fallback to raw text split only for metric counting.
    words = raw.split(/\s+/).filter(t => t).map(t => ({ text: t, confidence: ocrData.confidence || 0 }));
  }

  const hangulWords = words.filter(w => /[가-힣]/.test(w.text || ""));
  const confs = hangulWords
    .map(w => Number(w.confidence))
    .filter(n => Number.isFinite(n));

  const medianConf = hasRealWordBoxes ? median(confs.length ? confs : [0]) : 0;

  const lineStats = analyzeKoreanLines(text);
  const ink = measureTextLikeInk(processedCanvas);

  let score =
    hangulCount * 5 +
    medianConf * 1.0 +
    lineStats.goodLines * 15 -
    garbageRatio * 100 -
    lineStats.singleSyllableLines * 80 -
    lineStats.veryShortLines * 35;

  if (!hasRealWordBoxes) score -= 50;

  let accepted = false;
  let reason = "rejected by default";

  if (lineStats.oneWordBubble) {
    accepted =
      hangulCount >= 1 &&
      garbageRatio < 0.60 &&
      (hasRealWordBoxes || ink.smallComponents >= 1);
      
    reason = accepted ? "accepted one-word bubble" : "bad one-word bubble";
  } else {
    accepted =
      hangulCount >= 2 &&
      lineStats.goodLines >= 1 &&
      garbageRatio < 0.45 &&
      score > -20;

    // Also accept if we have decent hangul count even with some short lines
    if (!accepted && hangulCount >= 3 && garbageRatio < 0.50) {
      accepted = true;
      reason = "accepted with relaxed criteria";
    }

    if (!reason || reason === 'rejected by default') {
      reason = accepted ? "accepted normal bubble" : "low quality OCR";
    }
  }

  return {
    accepted,
    text,
    score,
    reason,
    metrics: {
      hangulCount,
      medianConf,
      garbageRatio,
      singleSyllableLines: lineStats.singleSyllableLines,
      veryShortLines: lineStats.veryShortLines,
      hasRealWordBoxes,
      smallComponents: ink.smallComponents,
      textInkRatio: ink.textInkRatio
    }
  };
}

function median(values) {
  if (!values || values.length === 0) return 0;
  const arr = values.slice().sort((a, b) => a - b);
  const mid = Math.floor(arr.length / 2);
  return arr.length % 2
    ? arr[mid]
    : (arr[mid - 1] + arr[mid]) / 2;
}

function cleanKoreanBubbleTextStrict(rawText) {
  if (!rawText) return "";

  let lines = String(rawText)
    .replace(/\r/g, "\n")
    .replace(/[ㄱ-ㅎㅏ-ㅣ]+/g, " ")
    .replace(/[<>[\]{}\/\\|^~`"'“”‘’_=+*@#$%&;:]/g, " ")
    .split(/\n+/)
    .map(line => {
      return line
        .replace(/[^가-힣0-9\s.,?!…]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
    })
    .filter(Boolean);

  const fullCompact = lines.join("").replace(/\s+/g, "");
  const wholeIsOneWordBubble = /^[가-힣]{1,3}[.,?!…]*$/.test(fullCompact);

  lines = lines.filter(line => {
    const compact = line.replace(/\s+/g, "");
    const hangulCount = (compact.match(/[가-힣]/g) || []).length;

    if (wholeIsOneWordBubble) return hangulCount >= 1;

    // Accept lines with at least 1 hangul character (was 2 - too aggressive)
    return hangulCount >= 1;
  });

  // Filter out garbage lines with digit+hangul mix
  lines = lines.filter(line => {
    const compact = line.replace(/\s+/g, "");
    const digitCount = (compact.match(/[0-9]/g) || []).length;
    const hangulCount2 = (compact.match(/[가-힣]/g) || []).length;
    // Reject lines that are mostly digits mixed with a few random Hangul.
    // e.g. "200셀제트" has 3 digits + 3 hangul = garbage
    if (digitCount > 0 && hangulCount2 <= 4 && digitCount >= hangulCount2 * 0.5) return false;
    return true;
  });

  // Remove leading garbage lines in multi-line bubbles.
  // Short garbage lines (<=3 hangul) at the start of a bubble that are
  // much shorter than the following lines are OCR hallucinations from artwork.
  if (lines.length >= 3) {
    const firstHangul = (lines[0].match(/[가-힣]/g) || []).length;
    const secondHangul = (lines[1].match(/[가-힣]/g) || []).length;
    // If first line has <= 3 hangul but second line has >= 3 hangul,
    // the first line is likely garbage from artwork above the bubble.
    if (firstHangul <= 3 && secondHangul >= 3) {
      lines.shift();
    }
  }

  let result = lines.join("\n").trim();

  // Apply OCR correction map if enabled
  if (ENABLE_KOREAN_OCR_CORRECTIONS) {
    result = applyKoreanOCRCorrections(result);
  }

  return result;
}

// --- Korean OCR post-correction map ---
// Common Tesseract confusion patterns for Korean webtoon text.
const KOREAN_OCR_CORRECTIONS = [
  // Verb ending confusions
  { from: /끝나사마자/g, to: "끝나자마자" },
  { from: /끝나자사자/g, to: "끝나자마자" },
  { from: /가셨나고/g, to: "가셨다고" },
  { from: /가셨니고/g, to: "가셨다고" },
  { from: /하딘걸요/g, to: "하던걸요" },
  { from: /하딘결요/g, to: "하던걸요" },
  { from: /하던결요/g, to: "하던걸요" },
  { from: /하딘걸오/g, to: "하던걸요" },
  { from: /소회가/g, to: "조회가" },
  // Common ㅅ/ㅈ confusion
  { from: /사마자/g, to: "자마자" },
  // Common palace name confusion
  { from: /성인궁/g, to: "정안궁" },
  // Common ㄴ/ㄷ confusion in endings
  { from: /셨나고/g, to: "셨다고" },
  { from: /딘걸/g, to: "던걸" },
  // Common number-like prefix garbage
  { from: /^\d+셀제트\s*/gm, to: "" },
];

function applyKoreanOCRCorrections(text) {
  if (!text) return text;
  let result = text;
  for (const rule of KOREAN_OCR_CORRECTIONS) {
    result = result.replace(rule.from, rule.to);
  }
  return result.trim();
}

function getMaxFontByText(text, h) {
  const len = text.replace(/\s+/g, "").length;
  const isLatin = /[a-zA-Z]/.test(text);

  if (len <= 4) return Math.min(28, h * 0.40);
  
  if (isLatin) {
    if (len > 45) return Math.min(22, h * 0.16);
    if (len > 25) return Math.min(24, h * 0.20);
    return Math.min(28, h * 0.25);
  } else {
    if (len > 45) return Math.min(24, h * 0.16);
    if (len > 25) return Math.min(28, h * 0.20);
    return Math.min(34, h * 0.28);
  }
}

function fitTextToBubble(el, options = {}) {
  const minFont = options.minFont || 8;
  const text = el.textContent || "";
  const h = el.clientHeight || 100;
  const maxFont = options.maxFont || getMaxFontByText(text, h);

  let size = maxFont;
  el.style.fontSize = size + "px";

  while (
    size > minFont &&
    (el.scrollHeight > el.clientHeight || el.scrollWidth > el.clientWidth)
  ) {
    size -= 1;
    el.style.fontSize = size + "px";
  }
}



function updateOverlayText() {
  // Deprecated. Handled natively by React Zustand.
}

// Mode change listeners
[modeEdit, modeTrans, modeClean].forEach(el => {
  if (el) el.addEventListener('change', () => {
    const mode = document.querySelector('input[name="overlay_mode"]:checked').value;
    useStore.getState().updateOcrConfig({ mode });
  });
});

btnResetOverlay.addEventListener('click', () => {
  // Handle reset via Zustand store
  const { bubbles, updateBubble } = useStore.getState();
  bubbles.forEach(bubble => {
    updateBubble(bubble.id, { 
      bbox: bubble.originalBbox || bubble.bbox 
    });
  });
});

// --- Typography State ---
function getTypographyState() {
  if (typeof overlayFont === 'undefined' || !overlayFont) {
    return {
      fontFamily: 'WildWords',
      fontStyle: 'normal',
      fontSize: null,
      isAutoSize: true,
      textAlign: 'center',
      lineHeight: 1.1,
      letterSpacing: 0,
      color: '#000000',
      outlineColor: '#ffffff',
      outlineWidth: 0.5,
      bold: false,
      italic: false,
    };
  }
  const isAuto = fontSizeAuto?.checked ?? true;
  return {
    fontFamily: overlayFont.value || 'WildWords',
    fontStyle: overlayFont.selectedOptions?.[0]?.dataset?.style || 'normal',
    fontSize: isAuto ? null : parseInt(fontSizeSlider?.value || 16),
    isAutoSize: isAuto,
    textAlign: document.querySelector('.btn-align.active')?.dataset?.align || 'center',
    lineHeight: parseFloat(lineHeightSlider?.value || 1.1),
    letterSpacing: parseFloat(letterSpacingSlider?.value || 0),
    color: overlayColor?.value || '#000000',
    outlineColor: overlayStroke?.value || '#ffffff',
    outlineWidth: parseFloat(outlineWidthSlider?.value || 0.5),
    bold: btnBold?.classList.contains('active') || false,
    italic: btnItalic?.classList.contains('active') || false,
  };
}

function updateOverlayStyles() {
  const typo = getTypographyState();
  
  bubbles.forEach(bubble => {
    bubble.typography = { ...typo };
    if (useStore) {
      useStore.getState().updateBubble(bubble.id, { typography: typo });
    }
  });
}

// --- Typography Control Handlers ---
overlayFont.addEventListener('change', () => {
  // Check if the selected font option has data-style="italic"
  const opt = overlayFont.selectedOptions[0];
  if (opt?.dataset?.style === 'italic') {
    btnItalic?.classList.add('active');
  }
  updateOverlayStyles();
});
overlayColor.addEventListener('input', updateOverlayStyles);
overlayStroke.addEventListener('input', updateOverlayStyles);

fontSizeAuto?.addEventListener('change', () => {
  const auto = fontSizeAuto.checked;
  fontSizeSlider.disabled = auto;
  fontSizeValue.textContent = auto ? 'auto' : fontSizeSlider.value + 'px';
  updateOverlayStyles();
});

fontSizeSlider?.addEventListener('input', () => {
  fontSizeValue.textContent = fontSizeSlider.value + 'px';
  updateOverlayStyles();
});

lineHeightSlider?.addEventListener('input', () => {
  lineHeightValue.textContent = lineHeightSlider.value;
  updateOverlayStyles();
});

letterSpacingSlider?.addEventListener('input', () => {
  letterSpacingValue.textContent = letterSpacingSlider.value + 'px';
  updateOverlayStyles();
});

outlineWidthSlider?.addEventListener('input', () => {
  outlineWidthValue.textContent = outlineWidthSlider.value + 'px';
  updateOverlayStyles();
});

// Bold / Italic toggles
btnBold?.addEventListener('click', () => {
  btnBold.classList.toggle('active');
  updateOverlayStyles();
});

btnItalic?.addEventListener('click', () => {
  btnItalic.classList.toggle('active');
  updateOverlayStyles();
});

// Text Alignment buttons
document.querySelectorAll('.btn-align').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.btn-align').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    updateOverlayStyles();
  });
});

// Apply to Selected / Apply to All
btnApplySelected?.addEventListener('click', () => {
  if (selectedBubbleId === null) {
    showToast('No bubble selected. Click a bubble first.', 'error');
    return;
  }
  const bubble = bubbles.find(b => b.id === selectedBubbleId);
  if (bubble) {
    applyTypographyToBubble(bubble, getTypographyState());
    showToast(`Style applied to Bubble ${selectedBubbleId + 1}.`, 'success');
  }
});

btnApplyAll?.addEventListener('click', () => {
  updateOverlayStyles();
  showToast('Style applied to all bubbles.', 'success');
});

// Reset Style
btnResetStyle?.addEventListener('click', () => {
  // Reset UI controls to defaults
  overlayFont.selectedIndex = 0;
  overlayColor.value = '#000000';
  overlayStroke.value = '#ffffff';
  if (fontSizeAuto) fontSizeAuto.checked = true;
  if (fontSizeSlider) { fontSizeSlider.value = 18; fontSizeSlider.disabled = true; }
  if (fontSizeValue) fontSizeValue.textContent = 'auto';
  if (lineHeightSlider) lineHeightSlider.value = 1.1;
  if (lineHeightValue) lineHeightValue.textContent = '1.1';
  if (letterSpacingSlider) letterSpacingSlider.value = 0;
  if (letterSpacingValue) letterSpacingValue.textContent = '0px';
  if (outlineWidthSlider) outlineWidthSlider.value = 0.5;
  if (outlineWidthValue) outlineWidthValue.textContent = '0.5px';
  btnBold?.classList.remove('active');
  btnItalic?.classList.remove('active');
  document.querySelectorAll('.btn-align').forEach(b => b.classList.remove('active'));
  document.querySelector('.btn-align[data-align="center"]')?.classList.add('active');
  
  // Clear per-bubble custom styles
  const { bubbles: storeBubbles, updateBubble } = useStore ? useStore.getState() : { bubbles, updateBubble: () => {} };
  storeBubbles.forEach(bubble => {
    updateBubble(bubble.id, { typography: null });
  });
  
  updateOverlayStyles();
  showToast('Styles reset.', 'success');
});

// --- Zoom Logic ---
function updateZoom() {
  imagePreviewContainer.style.transform = `scale(${zoomLevel})`;
  zoomDisplay.textContent = Math.round(zoomLevel * 100) + '%';
}

btnZoomIn.addEventListener('click', () => {
  zoomLevel = Math.min(zoomLevel + 0.1, 3);
  updateZoom();
});

btnZoomOut.addEventListener('click', () => {
  zoomLevel = Math.max(zoomLevel - 0.1, 0.5);
  updateZoom();
});

btnZoomReset.addEventListener('click', () => {
  resetZoom();
});

function resetZoom() {
  zoomLevel = 1;
  updateZoom();
}

// Handle mouse wheel zoom
imagePreviewWrapper.addEventListener('wheel', (e) => {
  if (e.ctrlKey) {
    e.preventDefault();
    if (e.deltaY < 0) {
      zoomLevel = Math.min(zoomLevel + 0.05, 3);
    } else {
      zoomLevel = Math.max(zoomLevel - 0.05, 0.5);
    }
    updateZoom();
  }
}, { passive: false });

// --- Canvas Export Helpers ---
function wrapText(ctx, text, maxWidth) {
  if (!text) return [];
  const blocks = text.split('\n');
  const allLines = [];
  blocks.forEach(block => {
    const words = block.split(/\s+/).filter(w => w.length > 0);
    if (words.length === 0) {
      allLines.push('');
      return;
    }
    let currentLine = '';
    for (let n = 0; n < words.length; n++) {
      const testLine = currentLine + words[n] + ' ';
      const metrics = ctx.measureText(testLine.trim());
      if (metrics.width > maxWidth && n > 0) {
        allLines.push(currentLine.trim());
        currentLine = words[n] + ' ';
      } else {
        currentLine = testLine;
      }
    }
    allLines.push(currentLine.trim());
  });
  return allLines;
}

function drawTextOnCanvas(ctx, text, x, y, w, h, style) {
  ctx.save();
  ctx.font = style.font;
  
  if (style.letterSpacing && style.letterSpacing !== 'normal') {
    ctx.letterSpacing = style.letterSpacing;
  }
  
  const lines = wrapText(ctx, text, w);
  const lineHeight = style.lineHeight;
  const totalHeight = lines.length * lineHeight;
  
  // Center vertically inside the mapped box
  let currentY = y + (h - totalHeight) / 2 + (lineHeight / 2);
  
  // Apply clipping to the exact mapped bounding box
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  
  ctx.textAlign = style.textAlign;
  ctx.textBaseline = 'middle';
  
  lines.forEach(line => {
    let anchorX = x;
    if (style.textAlign === 'center') anchorX = x + w / 2;
    else if (style.textAlign === 'right') anchorX = x + w;
    
    if (style.outlineWidth > 0) {
      ctx.strokeStyle = style.outlineColor;
      ctx.lineWidth = style.outlineWidth;
      ctx.lineJoin = 'round';
      ctx.strokeText(line, anchorX, currentY);
    }
    
    ctx.fillStyle = style.color;
    ctx.fillText(line, anchorX, currentY);
    currentY += lineHeight;
  });
  
  ctx.restore();
}

// Initial Setup
updateOverlayStyles();
resetZoom();

// =============================================================
// --- Torii Auto Clean ---
// =============================================================

// Apply Torii Auto Clean
btnApplyTorii?.addEventListener('click', async () => {
  if (!imagePreview.src || imagePreview.src === window.location.href) {
    showToast('No image loaded. Upload an image first.', 'error');
    return;
  }

  // Check cache
  const cacheKey = imagePreview.dataset.originalSrc || imagePreview.src;
  if (toriiCleanedImage && toriiCleanedCacheKey === cacheKey) {
    showToast('Using cached Torii cleaned image.', 'success');
    imagePreview.src = toriiCleanedImage;
    updateOverlayText();
    return;
  }

  toriiBtnText.textContent = 'Preparing image...';
  btnApplyTorii.disabled = true;
  toriiStatus.textContent = '';

  try {
    toriiBtnText.textContent = 'Sending to Torii...';

    const data = await fetchToriiAutoClean();

    toriiBtnText.textContent = 'Rendering...';
    toriiCleanedImage = data.inpainted;
    toriiCleanedCacheKey = cacheKey;
    toriiTextObjects = data.toriiTextObjects || [];

    if (!imagePreview.dataset.originalSrc) {
      imagePreview.dataset.originalSrc = imagePreview.src;
    }
    imagePreview.src = toriiCleanedImage;

    const creditsMsg = data.credits ? ` (${data.credits} credits remaining)` : '';
    lastToriiCredits = data.credits || null;
    toriiStatus.textContent = `✓ Auto clean applied${creditsMsg}`;
    toriiStatus.style.color = 'rgba(0,200,150,0.8)';

    updateOverlayText();
    
    // Automatically populate bubbles if current project is empty
    if (bubbles.length === 0 && toriiTextObjects.length > 0) {
      let finalBubbles = [];
      toriiTextObjects.forEach((obj, i) => {
        const oText = obj.originalText || obj.original_text || obj.text || "";
        const tText = obj.text || "";
        
        // Ensure valid coordinates
        const x0 = Number(obj.x) || 0;
        const y0 = Number(obj.y) || 0;
        const x1 = x0 + (Number(obj.width) || 100);
        const y1 = y0 + (Number(obj.height) || 50);

        finalBubbles.push({
          id: Date.now() + i,
          sourceType: "torii_ocr",
          text: oText,
          originalText: oText,
          translatedText: "",
          toriiTranslatedText: tText,
          ocrStatus: "needsReview",
          ocrIssues: ["Imported from Torii Auto Clean"],
          needsReview: true,
          manuallyAdded: false,
          reviewed: false,
          skipTranslation: false,
          bbox: { x0, y0, x1, y1 }
        });
      });
      
      const finalData = { 
        lines: [], blocks: [], paragraphs: [], words: [], 
        text: finalBubbles.map(b => b.originalText).join('\n\n'), 
        preGroupedBubbles: finalBubbles 
      };
      displayResults(finalData);
    }

    showToast('Torii Auto Clean applied!', 'success');
    if (typeof refreshQualityReport === "function") refreshQualityReport();

  } catch (err) {
    console.error('[LensOCR] Torii auto-clean failed:', err);
    toriiStatus.textContent = `✗ ${err.message}`;
    toriiStatus.style.color = 'rgba(255,100,100,0.8)';
    showToast(`Auto-clean failed: ${err.message}`, 'error');
  } finally {
    toriiBtnText.textContent = 'Apply Auto Clean';
    btnApplyTorii.disabled = false;
  }
});

// =============================================================
// --- Manual Typesetting Bubbles ---
// =============================================================

btnAddManualBubble.addEventListener('click', () => {
  isAddingManualTypeBubble = !isAddingManualTypeBubble;
  isAddingBubbleMode = false; // Turn off OCR manual mode just in case
  btnAddBubble.style.background = 'rgba(0, 212, 170, 0.1)';
  
  if (isAddingManualTypeBubble) {
    btnAddManualBubble.style.background = 'rgba(0, 212, 170, 0.3)';
    manualBubbleContainer.style.display = 'block';
    imagePreview.style.cursor = 'crosshair';
  } else {
    btnAddManualBubble.style.background = 'rgba(0, 212, 170, 0.1)';
    manualBubbleContainer.style.display = 'none';
    imagePreview.style.cursor = '';
    if (currentDrawRect) {
      currentDrawRect.remove();
      currentDrawRect = null;
    }
  }
});

let isAddingBubbleMode = false;
let isDrawingBubble = false;
let startDrawX = 0;
let startDrawY = 0;
let currentDrawRect = null;

btnAddBubble.addEventListener('click', () => {
  isAddingBubbleMode = !isAddingBubbleMode;
  if (isAddingBubbleMode) {
    btnAddBubble.style.background = 'rgba(0, 212, 170, 0.3)';
    manualBubbleContainer.style.display = 'block';
    imagePreview.style.cursor = 'crosshair';
  } else {
    btnAddBubble.style.background = 'rgba(0, 212, 170, 0.1)';
    manualBubbleContainer.style.display = 'none';
    imagePreview.style.cursor = '';
    if (currentDrawRect) {
      currentDrawRect.remove();
      currentDrawRect = null;
    }
  }
});

function updateDrawRect(endX, endY) {
  if (!currentDrawRect) return;
  const x = Math.min(startDrawX, endX);
  const y = Math.min(startDrawY, endY);
  const w = Math.abs(endX - startDrawX);
  const h = Math.abs(endY - startDrawY);
  currentDrawRect.style.left = `${x}px`;
  currentDrawRect.style.top = `${y}px`;
  currentDrawRect.style.width = `${w}px`;
  currentDrawRect.style.height = `${h}px`;
}

manualBubbleContainer.addEventListener('mousedown', (e) => {
  if (!isAddingBubbleMode && !isAddingManualTypeBubble) return;
  const rect = manualBubbleContainer.getBoundingClientRect();
  startDrawX = e.clientX - rect.left;
  startDrawY = e.clientY - rect.top;
  isDrawingBubble = true;
  
  currentDrawRect = document.createElement('div');
  currentDrawRect.style.position = 'absolute';
  currentDrawRect.style.border = '2px dashed var(--accent-primary)';
  currentDrawRect.style.backgroundColor = 'rgba(0, 212, 170, 0.2)';
  currentDrawRect.style.pointerEvents = 'none';
  manualBubbleContainer.appendChild(currentDrawRect);
  
  updateDrawRect(e.clientX - rect.left, e.clientY - rect.top);
});

manualBubbleContainer.addEventListener('mousemove', (e) => {
  if (!isDrawingBubble) return;
  const rect = manualBubbleContainer.getBoundingClientRect();
  updateDrawRect(e.clientX - rect.left, e.clientY - rect.top);
});

manualBubbleContainer.addEventListener('mouseup', (e) => {
  if (!isDrawingBubble) return;
  isDrawingBubble = false;
  
  const rect = manualBubbleContainer.getBoundingClientRect();
  const endX = e.clientX - rect.left;
  const endY = e.clientY - rect.top;
  
  const imgW = imagePreview.naturalWidth;
  const imgH = imagePreview.naturalHeight;
  const scaleX = imgW / rect.width;
  const scaleY = imgH / rect.height;
  
  const x0 = Math.min(startDrawX, endX) * scaleX;
  const y0 = Math.min(startDrawY, endY) * scaleY;
  const x1 = Math.max(startDrawX, endX) * scaleX;
  const y1 = Math.max(startDrawY, endY) * scaleY;
  
  if (currentDrawRect) {
    currentDrawRect.remove();
    currentDrawRect = null;
  }
  
  if (x1 - x0 > 10 && y1 - y0 > 10) {
    if (isAddingBubbleMode) {
      createManualBubble(x0, y0, x1, y1);
      btnAddBubble.click(); // Disable mode
    } else if (isAddingManualTypeBubble) {
      createManualTypesettingBubble(x0, y0, x1, y1, manualBubblePreset.value);
      btnAddManualBubble.click(); // Disable mode
    }
  } else {
    if (isAddingBubbleMode) btnAddBubble.click();
    else if (isAddingManualTypeBubble) btnAddManualBubble.click();
  }
});

function createManualBubble(x0, y0, x1, y1) {
  const index = Date.now();
  const bbox = { x0, y0, x1, y1 };
  const text = "";
  
  let coverBox = { x0, y0, x1, y1 };
  let translationBox = computeTranslationBox(bbox);
  if(translationBox.x1 <= translationBox.x0) translationBox.x1 = translationBox.x0 + 1;
  if(translationBox.y1 <= translationBox.y0) translationBox.y1 = translationBox.y0 + 1;
  
  const bubbleEl = document.createElement('div');
  bubbleEl.className = 'text-bubble';
  bubbleEl.id = `bubble-${index}`;
  
  const naturalWidth = imagePreview.naturalWidth;
  const naturalHeight = imagePreview.naturalHeight;
  const left = (bbox.x0 / naturalWidth) * 100;
  const top = (bbox.y0 / naturalHeight) * 100;
  const width = ((bbox.x1 - bbox.x0) / naturalWidth) * 100;
  const height = ((bbox.y1 - bbox.y0) / naturalHeight) * 100;
  
  bubbleEl.style.left = `${left}%`;
  bubbleEl.style.top = `${top}%`;
  bubbleEl.style.width = `${width}%`;
  bubbleEl.style.height = `${height}%`;
  
  const contentEl = document.createElement('div');
  contentEl.className = 'text-bubble-content';
  contentEl.contentEditable = 'true';
  contentEl.spellcheck = false;
  contentEl.textContent = text;
  
  const coverEl = document.createElement('img');
  coverEl.className = 'text-bubble-cover-inpainted';
  const inpaintResult = inpaintBubble(imagePreview, bbox, coverBox);
  if (inpaintResult) {
    coverEl.src = inpaintResult.dataUrl;
    if (inpaintResult.isDark) {
      bubbleEl.classList.add('dark-bubble');
      contentEl.style.color = '#ffffff';
      contentEl.style.webkitTextStroke = '0.5px rgba(0,0,0,0.6)';
    } else {
      contentEl.style.color = '#111111';
      contentEl.style.webkitTextStroke = '0.5px rgba(255,255,255,0.6)';
    }
  }

  const bw = bbox.x1 - bbox.x0 || 1;
  const bh = bbox.y1 - bbox.y0 || 1;
  const tLeft = ((translationBox.x0 - bbox.x0) / bw) * 100;
  const tTop = ((translationBox.y0 - bbox.y0) / bh) * 100;
  const tWidth = ((translationBox.x1 - translationBox.x0) / bw) * 100;
  const tHeight = ((translationBox.y1 - translationBox.y0) / bh) * 100;
  contentEl.style.left = `${tLeft}%`;
  contentEl.style.top = `${tTop}%`;
  contentEl.style.width = `${tWidth}%`;
  contentEl.style.height = `${tHeight}%`;

  const handleEl = document.createElement('div');
  handleEl.className = 'text-bubble-handle';
  
  bubbleEl.appendChild(coverEl);
  bubbleEl.appendChild(contentEl);
  bubbleEl.appendChild(handleEl);

  const bubbleObj = {
    id: index,
    sourceType: "manual_ocr",
    element: bubbleEl,
    contentElement: contentEl,
    coverElement: coverEl,
    originalText: text,
    translatedText: '',
    translationError: null,
    ocrStatus: 'needsReview',
    ocrIssues: ['Manually added bubble'],
    needsReview: true,
    manuallyAdded: true,
    manuallyEdited: false,
    reviewed: false,
    skipTranslation: false,
    bbox: bbox,
    coverBox: coverBox,
    translationBox: translationBox,
    uiExtractedText: null,
    uiTranslationText: null
  };
  
  const extractItem = document.createElement('div');
  extractItem.className = 'bubble-textarea-item';
  extractItem.innerHTML = `
    <div style="display:flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
      <div style="display:flex; align-items: center;">
        <label class="bubble-label"></label>
        <span class="source-badge" style="font-size:0.6rem; padding: 2px 4px; background: rgba(255,180,50,0.15); color: #ffb432; border-radius: 4px; margin-left: 6px;">Manual OCR</span>
      </div>
      <span class="review-status-badge status-review" title="Manually added bubble" style="font-size:0.65rem; padding: 2px 6px; background: rgba(255,180,50,0.15); color: #ffb432; border-radius: 4px;">Needs Review</span>
    </div>
    <div style="font-size: 0.7rem; color: #ffb432; margin-bottom: 6px;">Issue: Manually added bubble</div>
  `;
  
  const extractTextarea = document.createElement('textarea');
  extractTextarea.className = 'bubble-textarea';
  extractTextarea.value = text;
  extractTextarea.addEventListener('input', () => {
    bubbleObj.originalText = extractTextarea.value;
    bubbleObj.manuallyEdited = true;
    const currentMode = document.querySelector('input[name="overlay_mode"]:checked')?.value;
    if (currentMode === 'edit' || currentMode === 'debug') {
      updateOverlayText();
    }
  });
  extractItem.appendChild(extractTextarea);

  const actionsEl = document.createElement('div');
  actionsEl.style.display = 'flex';
  actionsEl.style.gap = '6px';
  actionsEl.style.marginTop = '6px';

  const btnReview = document.createElement('button');
  btnReview.className = 'btn-ghost';
  btnReview.style.flex = '1';
  btnReview.style.padding = '4px 0';
  btnReview.style.fontSize = '0.7rem';
  btnReview.textContent = 'Mark Reviewed';
  btnReview.onclick = () => {

    bubbleObj.ocrStatus = 'ok';
    bubbleObj.needsReview = false;
    bubbleObj.skipTranslation = false;
    bubbleObj.reviewed = true;


    const badge = extractItem.querySelector('.review-status-badge');
    if (badge) {
      badge.className = 'review-status-badge status-ok';
      badge.style.background = 'rgba(0,212,170,0.15)';
      badge.style.color = '#00d4aa';
      badge.textContent = 'OK';
    }
    
    updateOCRSummaryStats();
    if (typeof renderTranslationWorkspace === 'function') renderTranslationWorkspace();
    if (typeof updateTranslationSummary === 'function') updateTranslationSummary();
    if (typeof renderTextLayersPreview === 'function') renderTextLayersPreview();
    if (typeof updateOverlayText === 'function') updateOverlayText();
    if (typeof refreshQualityReport === "function") refreshQualityReport();
  };

  const btnSkip = document.createElement('button');
  btnSkip.className = 'btn-ghost';
  btnSkip.style.flex = '1';
  btnSkip.style.padding = '4px 0';
  btnSkip.style.fontSize = '0.7rem';
  btnSkip.textContent = 'Skip Bubble';
  btnSkip.onclick = () => {
    bubbleObj.ocrStatus = 'rejected';
    bubbleObj.skipTranslation = true;
    const badge = extractItem.querySelector('.review-status-badge');
    if (badge) {
      badge.className = 'review-status-badge status-rejected';
      badge.style.background = 'rgba(255,71,87,0.15)';
      badge.style.color = '#ff4757';
      badge.textContent = 'Rejected';
    }
    updateOCRSummaryStats();
    if (typeof renderTranslationWorkspace === 'function') renderTranslationWorkspace();
    if (typeof updateTranslationSummary === 'function') updateTranslationSummary();
  };

  const btnRunOcr = document.createElement('button');
  btnRunOcr.className = 'btn-ghost';
  btnRunOcr.style.flex = '1';
  btnRunOcr.style.padding = '4px 0';
  btnRunOcr.style.fontSize = '0.7rem';
  btnRunOcr.textContent = 'Run OCR';
  btnRunOcr.onclick = async () => {
    btnRunOcr.textContent = '...';
    btnRunOcr.disabled = true;
    await runManualRegionOCR(bubbleObj);
    btnRunOcr.textContent = 'Run OCR';
    btnRunOcr.disabled = false;
  };

  const btnDelete = document.createElement('button');
  btnDelete.className = 'btn-ghost';
  btnDelete.style.flex = '0.5';
  btnDelete.style.padding = '4px 0';
  btnDelete.style.fontSize = '0.7rem';
  btnDelete.style.color = '#ff4757';
  btnDelete.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>';
  btnDelete.onclick = () => {
    bubbleObj.element.remove();
    bubbleObj.uiExtractedText.parentElement.remove();
    if(bubbleObj.uiTranslationText) bubbleObj.uiTranslationText.parentElement.remove();
    bubbles = bubbles.filter(b => b.id !== bubbleObj.id);
    sortAndReorderBubbles();
    updateOCRSummaryStats();
    if (typeof renderTranslationWorkspace === 'function') renderTranslationWorkspace();
    if (typeof updateTranslationSummary === 'function') updateTranslationSummary();
    if (typeof refreshQualityReport === "function") refreshQualityReport();
  };

  actionsEl.appendChild(btnReview);
  actionsEl.appendChild(btnSkip);
  actionsEl.appendChild(btnRunOcr);
  actionsEl.appendChild(btnDelete);
  extractItem.appendChild(actionsEl);

  bubbleObj.uiExtractedText = extractTextarea;

  const transItem = document.createElement('div');
  transItem.className = 'bubble-textarea-item';
  transItem.style.display = 'none';
  transItem.innerHTML = `<label class="bubble-label"></label>`;
  const transTextarea = document.createElement('textarea');
  transTextarea.className = 'bubble-textarea';
  transTextarea.placeholder = 'Translation will appear here...';
  transTextarea.addEventListener('input', () => {
    bubbleObj.translatedText = transTextarea.value;
    bubbleObj.toriiDraftUsed = false;
    bubbleObj.finalTranslationSource = "manual";
    if (bubbleObj.translationCandidates) {
      bubbleObj.translationCandidates.manual.text = transTextarea.value;
      bubbleObj.translationCandidates.manual.status = "edited";
    }
    const currentMode = document.querySelector('input[name="overlay_mode"]:checked')?.value;
    if (currentMode === 'translation' || currentMode === 'edit') {
      updateOverlayText();
    }
    if (typeof renderTextLayersPreview === 'function') renderTextLayersPreview();
    updateTranslationSummary();
  });
  transItem.appendChild(transTextarea);
  bubbleObj.uiTranslationText = transTextarea;
  if (translationTextContainer) translationTextContainer.appendChild(transItem);

  initBubbleTranslation(bubbleObj);
  bubbles.push(bubbleObj);
  setupBubbleEvents(bubbleObj);
  
  renderTranslationWorkspace();
  updateTranslationSummary();
  sortAndReorderBubbles();
  updateOCRSummaryStats();
  if (typeof refreshQualityReport === "function") refreshQualityReport();
}

function sortAndReorderBubbles() {
  bubbles.sort((a, b) => a.bbox.y0 - b.bbox.y0);
  
  if (useStore) {
    useStore.getState().setBubbles([...bubbles]);
  }
}

async function runManualRegionOCR(bubbleObj) {
  if (!currentFile) return;
  const lang = 'kor';
  let worker;
  try {
    worker = await createWorker(lang, 1);
    await worker.setParameters({
      tessedit_pageseg_mode: '11',
      preserve_interword_spaces: '1'
    });

    const imgUrl = URL.createObjectURL(currentFile);
    const img = new Image();
    await new Promise(resolve => { img.onload = resolve; img.src = imgUrl; });

    const fullCanvas = document.createElement('canvas');
    fullCanvas.width = img.naturalWidth;
    fullCanvas.height = img.naturalHeight;
    const fctx = fullCanvas.getContext('2d', { willReadFrequently: true });
    fctx.drawImage(img, 0, 0);

    let crop = cropBubbleCanvas(fullCanvas, bubbleObj.bbox);
    let best = await recognizeBestBubbleText(worker, crop, bubbleObj.id);

    URL.revokeObjectURL(imgUrl);

    if (best.accepted || best.text) {
      bubbleObj.originalText = best.text;
      bubbleObj.uiExtractedText.value = best.text;
      bubbleObj.contentElement.textContent = best.text;
      
      const evalResult = evaluateOCRStatus(best, bubbleObj.bbox);
      bubbleObj.ocrStatus = evalResult.status;
      bubbleObj.ocrIssues = evalResult.issues;
      bubbleObj.needsReview = evalResult.status === 'needsReview';
      bubbleObj.skipTranslation = false;
      bubbleObj.reviewed = false;
      
      // Since it's now local OCR text, treat it as local OCR
      bubbleObj.sourceType = 'local_ocr';
      bubbleObj.toriiTranslatedText = '';
      bubbleObj.toriiDraftUsed = false;
      
      // Remove Torii draft UI if it exists
      const extractItem = bubbleObj.uiExtractedText.parentElement;
      const draftEls = extractItem.querySelectorAll('div, button');
      draftEls.forEach(el => {
        if (el.textContent.includes('Torii Draft') || el.textContent.includes('Use Torii Translation Draft')) {
          el.remove();
        }
      });
      
      const badge = bubbleObj.uiExtractedText.parentElement.querySelector('.status-badge');
      if (badge) {
        if (evalResult.status === 'ok') {
          badge.className = 'status-badge status-ok';
          badge.style.background = 'rgba(0,212,170,0.15)';
          badge.style.color = '#00d4aa';
          badge.textContent = 'OK';
          badge.title = '';
        } else {
          badge.className = 'status-badge status-review';
          badge.style.background = 'rgba(255,180,50,0.15)';
          badge.style.color = '#ffb432';
          badge.textContent = 'Needs Review';
          badge.title = evalResult.issues.join(', ');
        }
      }
      
      const issueDiv = bubbleObj.uiExtractedText.parentElement.querySelectorAll('div')[1]; 
      if (issueDiv && issueDiv.textContent.startsWith('Issue:')) {
        issueDiv.textContent = evalResult.issues.length > 0 ? `Issue: ${evalResult.issues[0]}` : '';
      }
    } else {
      bubbleObj.ocrStatus = 'needsReview';
      bubbleObj.ocrIssues = ['Manual region OCR failed'];
      bubbleObj.needsReview = true;
      const issueDiv = bubbleObj.uiExtractedText.parentElement.querySelectorAll('div')[1]; 
      if (issueDiv && issueDiv.textContent.startsWith('Issue:')) {
        issueDiv.textContent = 'Issue: Manual region OCR failed';
      }
    }
    
    updateOCRSummaryStats();
    showToast('Region OCR complete', 'success');
  } catch (err) {
    console.error('Manual OCR Error:', err);
    showToast('Region OCR failed', 'error');
  } finally {
    if (worker) await worker.terminate();
  }
}

// --- Manual Typesetting Helpers ---
function getPresetConfig(preset) {
  switch (preset) {
    case 'speech': return { font: "CCMightyMouth, 'Comic Sans MS', cursive", style: 'normal' };
    case 'thought': return { font: "CCMightyMouth, 'Comic Sans MS', cursive", style: 'italic' };
    case 'box': return { font: "DomCasualBT, 'Segoe UI', sans-serif", style: 'normal' };
    case 'shouting': return { font: "ZapRaygun, Impact, sans-serif", style: 'italic' };
    default: return { font: "Inter, sans-serif", style: 'normal' };
  }
}

function createManualTypesettingBubble(x0, y0, x1, y1, preset) {
  const index = Date.now();
  const config = getPresetConfig(preset);
  
  const bubbleObj = {
    id: index,
    type: "manual",
    shape: preset,
    bbox: { x0, y0, x1, y1 },
    text: "Double-click to edit",
    customStyle: {
      fontFamily: config.font,
      fontStyle: config.style,
      fontSize: null,
      isAutoSize: true,
      textAlign: 'center',
      lineHeight: 1.1,
      letterSpacing: 0,
      color: '#111111',
      outlineColor: 'rgba(255,255,255,0.6)',
      outlineWidth: 0.5,
      bold: false,
      italic: config.style === 'italic',
      rotation: 0
    },
    manuallyAdded: true,
    visible: true,
    locked: false,
    element: null,
    contentElement: null
  };
  
  manualTypesettingBubbles.push(bubbleObj);
  renderManualTypesettingBubble(bubbleObj);
  renderManualBubblesList();
}

function renderManualBubblesList() {
  manualBubblesList.innerHTML = '';
  manualTypesettingBubbles.forEach((mb, i) => {
    const card = document.createElement('div');
    card.className = 'bubble-textarea-item';
    card.style.background = 'rgba(0, 212, 170, 0.05)';
    card.style.border = '1px solid rgba(0, 212, 170, 0.2)';
    
    const header = document.createElement('div');
    header.style.display = 'flex';
    header.style.justifyContent = 'space-between';
    header.style.alignItems = 'center';
    header.style.marginBottom = '6px';
    
    header.innerHTML = `
      <div style="display:flex; align-items: center;">
        <label class="bubble-label" style="color: var(--accent-primary);">Manual Bubble ${i + 1} (${mb.shape})</label>
        <span class="status-badge" style="font-size:0.6rem; padding: 2px 4px; background: rgba(255,71,87,0.15); color: #ff4757; border-radius: 4px; margin-left: 6px;">Typeset</span>
      </div>
      <div style="display:flex; gap: 4px;">
        <button class="btn-ghost" onclick="duplicateManualBubble(${mb.id})" style="color: #a0a0a0; padding: 2px;" title="Duplicate">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
        </button>
        <button class="btn-ghost" onclick="toggleLockManualBubble(${mb.id})" style="color: ${mb.locked ? '#ffb432' : '#a0a0a0'}; padding: 2px;" title="Lock/Unlock">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">${mb.locked ? '<rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>' : '<rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 9.9-1"/>'}</svg>
        </button>
        <button class="btn-ghost" onclick="deleteManualBubble(${mb.id})" style="color: #ff4757; padding: 2px;" title="Delete">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
        </button>
      </div>
    `;
    
    const ta = document.createElement('textarea');
    ta.className = 'bubble-textarea';
    ta.id = `manual-text-${mb.id}`;
    ta.value = mb.text;
    ta.addEventListener('input', () => {
      mb.text = ta.value;
      mb.contentElement.textContent = mb.text;
      fitTextToBubble(mb.contentElement, { minFont: 8, maxFont: mb.customStyle.isAutoSize ? null : parseInt(mb.customStyle.fontSize) });
      if (typeof renderTextLayersPreview === 'function') renderTextLayersPreview();
    });
    
    card.appendChild(header);
    card.appendChild(ta);
    manualBubblesList.appendChild(card);
  });
  
  if (typeof renderTextLayersPreview === 'function') renderTextLayersPreview();
  if (typeof refreshQualityReport === "function") refreshQualityReport();
}

if (textLayerFilter) {
  textLayerFilter.addEventListener('change', () => {
    if (typeof renderTextLayersPreview === 'function') renderTextLayersPreview();
  });
}

function renderTextLayersPreview() {
  if (!textLayersList) return;
  
  textLayersList.innerHTML = '';
  const filter = textLayerFilter ? textLayerFilter.value : 'all';
  
  // Collect all layers
  const layers = [];
  
  // Add OCR bubbles
  bubbles.forEach((b, i) => {
    layers.push({
      type: 'ocr',
      id: b.id,
      index: i + 1,
      sourceType: b.sourceType,
      ocrStatus: b.ocrStatus,
      originalText: b.originalText,
      translatedText: b.translatedText,
      toriiTranslatedText: b.toriiTranslatedText,
      element: b.element,
      customStyle: b.customStyle,
      needsReview: b.needsReview
    });
  });
  
  // Add Manual Typesetting bubbles
  manualTypesettingBubbles.forEach((mb, i) => {
    layers.push({
      type: 'manual_type',
      id: mb.id,
      index: i + 1,
      sourceType: 'manual_typeset',
      originalText: mb.text,
      element: mb.element,
      customStyle: mb.customStyle
    });
  });
  
  // Filter layers
  const filtered = layers.filter(L => {
    if (filter === 'all') return true;
    if (filter === 'local_ocr' && L.sourceType === 'local_ocr') return true;
    if (filter === 'torii_ocr' && L.sourceType === 'torii_ocr') return true;
    if (filter === 'manual_ocr' && L.sourceType === 'manual_ocr') return true;
    if (filter === 'manual_text' && L.type === 'manual_type') return true;
    if (filter === 'missing_trans' && L.type === 'ocr' && !L.translatedText && L.ocrStatus !== 'rejected') return true;
    if (filter === 'needs_review' && L.type === 'ocr' && L.ocrStatus === 'needsReview') return true;
    return false;
  });
  
  if (filtered.length === 0) {
    textLayersList.innerHTML = '<p class="placeholder-text" style="padding: 10px 0; font-size: 0.8rem;">No text layers match the filter.</p>';
    return;
  }
  
  filtered.forEach(L => {
    const item = document.createElement('div');
    item.className = 'bubble-textarea-item';
    item.style.marginBottom = '6px';
    item.style.cursor = 'pointer';
    item.style.transition = 'background 0.2s';
    
    // Select behavior
    item.addEventListener('click', () => {
      // Deselect all
      bubbles.forEach(b => b.element && b.element.classList.remove('selected'));
      manualTypesettingBubbles.forEach(b => b.element && b.element.classList.remove('selected'));
      
      // Select this one
      if (L.element) {
        L.element.classList.add('selected');
        L.element.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      
      // Load typography
      if (L.customStyle) {
        if (L.customStyle.fontFamily) overlayFont.value = L.customStyle.fontFamily;
        if (L.customStyle.fontSize !== null) {
          fontSizeSlider.value = parseInt(L.customStyle.fontSize);
          fontSizeValue.textContent = L.customStyle.fontSize;
          fontSizeAuto.checked = false;
          fontSizeSlider.disabled = false;
        } else {
          fontSizeAuto.checked = true;
          fontSizeSlider.disabled = true;
          fontSizeValue.textContent = 'auto';
        }
        if (L.customStyle.textAlign) {
          document.querySelectorAll('.btn-align').forEach(btn => btn.classList.remove('active'));
          const btn = document.querySelector(`.btn-align[data-align="${L.customStyle.textAlign}"]`);
          if (btn) btn.classList.add('active');
        }
        if (L.customStyle.lineHeight) {
          lineHeightSlider.value = L.customStyle.lineHeight;
          lineHeightValue.textContent = L.customStyle.lineHeight;
        }
        if (L.customStyle.letterSpacing !== undefined) {
          letterSpacingSlider.value = L.customStyle.letterSpacing;
          letterSpacingValue.textContent = L.customStyle.letterSpacing + 'px';
        }
        if (L.customStyle.color) overlayColor.value = L.customStyle.color;
        if (L.customStyle.outlineColor) overlayStroke.value = L.customStyle.outlineColor;
        if (L.customStyle.outlineWidth !== undefined) {
          outlineWidthSlider.value = L.customStyle.outlineWidth;
          outlineWidthValue.textContent = L.customStyle.outlineWidth + 'px';
        }
        if (L.customStyle.bold) btnBold.classList.add('active');
        else btnBold.classList.remove('active');
        if (L.customStyle.italic) btnItalic.classList.add('active');
        else btnItalic.classList.remove('active');
      }
    });
    
    let sourceBadge = '';
    if (L.sourceType === 'local_ocr') sourceBadge = '<span class="status-badge" style="font-size:0.6rem; padding: 2px 4px; background: rgba(120,87,255,0.15); color: #7857ff; border-radius: 4px; margin-left: 6px;">Local OCR</span>';
    else if (L.sourceType === 'torii_ocr') sourceBadge = '<span class="status-badge" style="font-size:0.6rem; padding: 2px 4px; background: rgba(0,212,170,0.15); color: #00d4aa; border-radius: 4px; margin-left: 6px;">Torii OCR</span>';
    else if (L.sourceType === 'manual_ocr') sourceBadge = '<span class="status-badge" style="font-size:0.6rem; padding: 2px 4px; background: rgba(255,180,50,0.15); color: #ffb432; border-radius: 4px; margin-left: 6px;">Manual OCR</span>';
    else if (L.sourceType === 'manual_typeset') sourceBadge = '<span class="status-badge" style="font-size:0.6rem; padding: 2px 4px; background: rgba(255,71,87,0.15); color: #ff4757; border-radius: 4px; margin-left: 6px;">Manual Text</span>';

    let statusBadge = '';
    let quickAction = '';
    let contentHtml = '';

    if (L.type === 'ocr') {
      if (L.ocrStatus === 'ok') {
        if (L.translatedText) {
          statusBadge = '<span class="status-badge" style="font-size:0.6rem; padding: 2px 4px; background: rgba(0,212,170,0.15); color: #00d4aa; border-radius: 4px;">Has Trans</span>';
        } else {
          statusBadge = '<span class="status-badge" style="font-size:0.6rem; padding: 2px 4px; background: rgba(255,255,255,0.1); color: #ccc; border-radius: 4px;">Missing Trans</span>';
          quickAction = '<button class="btn-ghost" onclick="safeGetElementById(\'translate-card\').scrollIntoView({behavior:\'smooth\'})" style="font-size:0.65rem; padding: 2px 6px; margin-top:4px; margin-left:-4px;">Go to Translate →</button>';
        }
      } else if (L.ocrStatus === 'needsReview') {
        statusBadge = '<span class="status-badge status-review" style="font-size:0.6rem; padding: 2px 4px; background: rgba(255,180,50,0.15); color: #ffb432; border-radius: 4px;">Needs Review</span>';
        quickAction = '<button class="btn-ghost" onclick="safeGetElementById(\'results-card\').scrollIntoView({behavior:\'smooth\'})" style="font-size:0.65rem; padding: 2px 6px; margin-top:4px; margin-left:-4px;">Go to Review →</button>';
      } else {
        statusBadge = '<span class="status-badge status-rejected" style="font-size:0.6rem; padding: 2px 4px; background: rgba(255,71,87,0.15); color: #ff4757; border-radius: 4px;">Rejected</span>';
      }
      
      contentHtml = `
        <div style="font-size: 0.75rem; color: var(--text-secondary); margin-bottom: 4px; padding: 4px; background: rgba(0,0,0,0.2); border-radius: 4px; word-break: break-word; white-space: pre-wrap;">
          <div style="font-size: 0.65rem; opacity: 0.5; margin-bottom: 2px;">Source Text:</div>
          ${L.originalText || '<em>Empty</em>'}
        </div>
      `;
      if (L.translatedText) {
        contentHtml += `
          <div style="font-size: 0.75rem; color: var(--text-primary); padding: 4px; background: rgba(0,212,170,0.1); border-radius: 4px; word-break: break-word; white-space: pre-wrap;">
            <div style="font-size: 0.65rem; opacity: 0.5; margin-bottom: 2px; color: var(--accent-primary);">Translation:</div>
            ${L.translatedText}
          </div>
        `;
      } else if (L.sourceType === 'torii_ocr' && L.toriiTranslatedText) {
        contentHtml += `
          <div style="font-size: 0.75rem; color: var(--text-tertiary); padding: 4px; background: rgba(255,255,255,0.05); border-radius: 4px; word-break: break-word; white-space: pre-wrap;">
            <div style="font-size: 0.65rem; opacity: 0.5; margin-bottom: 2px;">Torii Draft:</div>
            ${L.toriiTranslatedText}
          </div>
        `;
      }
    } else {
      // Manual Typeset
      contentHtml = `
        <div style="font-size: 0.75rem; color: var(--text-primary); padding: 4px; background: rgba(255,71,87,0.1); border-radius: 4px; word-break: break-word; white-space: pre-wrap;">
          ${L.originalText || '<em>Empty</em>'}
        </div>
      `;
    }

    item.innerHTML = `
      <div style="display:flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
        <div style="display:flex; align-items: center;">
          <label class="bubble-label" style="margin: 0; cursor: pointer;">Layer ${L.index}</label>
          ${sourceBadge}
        </div>
        ${statusBadge}
      </div>
      ${contentHtml}
      ${quickAction ? `<div>${quickAction}</div>` : ''}
    `;
    
    textLayersList.appendChild(item);
  });
}

window.duplicateManualBubble = function(id) {
  const mb = manualTypesettingBubbles.find(b => b.id === id);
  if (!mb) return;
  const newBubble = JSON.parse(JSON.stringify(mb));
  newBubble.id = Date.now();
  newBubble.bbox.x0 += 20;
  newBubble.bbox.y0 += 20;
  newBubble.bbox.x1 += 20;
  newBubble.bbox.y1 += 20;
  newBubble.element = null;
  newBubble.contentElement = null;
  manualTypesettingBubbles.push(newBubble);
  renderManualTypesettingBubble(newBubble);
  renderManualBubblesList();
};

window.toggleLockManualBubble = function(id) {
  const mb = manualTypesettingBubbles.find(b => b.id === id);
  if (!mb) return;
  mb.locked = !mb.locked;
  if(mb.element) {
    mb.element.style.pointerEvents = mb.locked ? 'none' : 'auto';
  }
  renderManualBubblesList();
};

window.deleteManualBubble = function(id) {
  const mb = manualTypesettingBubbles.find(b => b.id === id);
  if (mb && mb.element) {
    mb.element.remove();
  }
  manualTypesettingBubbles = manualTypesettingBubbles.filter(b => b.id !== id);
  renderManualBubblesList();
};

// --- Glossary Management ---
function renderGlossary() {
  if (!glossaryList) return;
  glossaryList.innerHTML = '';

  if (glossaryTerms.length === 0) {
    glossaryList.innerHTML = '<p class="placeholder-text" style="font-size: 0.7rem;">No glossary terms. Add one below.</p>';
    return;
  }

  glossaryTerms.forEach((term) => {
    const item = document.createElement('div');
    item.className = 'glossary-item';
    item.style.display = 'grid';
    item.style.gridTemplateColumns = '1fr 1fr 60px 30px';
    item.style.gap = '6px';
    item.style.alignItems = 'center';
    item.style.padding = '6px';
    item.style.background = 'rgba(255,255,255,0.02)';
    item.style.borderRadius = '4px';
    item.style.border = '1px solid rgba(255,255,255,0.05)';

    const sourceInput = document.createElement('input');
    sourceInput.type = 'text';
    sourceInput.value = term.source;
    sourceInput.className = 'bubble-textarea';
    sourceInput.style.padding = '2px 6px';
    sourceInput.style.fontSize = '0.7rem';
    sourceInput.onchange = () => { term.source = sourceInput.value; saveGlossary(); renderTranslationWorkspace(); };

    const targetInput = document.createElement('input');
    targetInput.type = 'text';
    targetInput.value = term.target;
    targetInput.className = 'bubble-textarea';
    targetInput.style.padding = '2px 6px';
    targetInput.style.fontSize = '0.7rem';
    targetInput.onchange = () => { term.target = targetInput.value; saveGlossary(); renderTranslationWorkspace(); };

    const typeSelect = document.createElement('select');
    typeSelect.className = 'language-select';
    typeSelect.style.padding = '2px 4px';
    typeSelect.style.fontSize = '0.65rem';
    ['term', 'place', 'honorific', 'name'].forEach(type => {
      const opt = document.createElement('option');
      opt.value = type;
      opt.textContent = type;
      if (term.type === type) opt.selected = true;
      typeSelect.appendChild(opt);
    });
    typeSelect.onchange = () => { term.type = typeSelect.value; saveGlossary(); };

    const actions = document.createElement('div');
    actions.style.display = 'flex';
    actions.style.gap = '4px';
    
    const btnDel = document.createElement('button');
    btnDel.className = 'btn-ghost';
    btnDel.style.padding = '2px';
    btnDel.style.color = 'var(--error)';
    btnDel.innerHTML = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>';
    btnDel.onclick = () => {
      glossaryTerms = glossaryTerms.filter(t => t.id !== term.id);
      saveGlossary();
      renderGlossary();
      renderTranslationWorkspace();
    };

    item.appendChild(sourceInput);
    item.appendChild(targetInput);
    item.appendChild(typeSelect);
    item.appendChild(btnDel);
    glossaryList.appendChild(item);
  });
}

function termContains(text, target) {
  if (!text || !target) return false;
  const targets = target.split('/').map(t => t.trim().toLowerCase()).filter(Boolean);
  const lowerText = text.toLowerCase();
  return targets.some(t => lowerText.includes(t));
}

if (glossaryHeader) {
  glossaryHeader.addEventListener('click', () => {
    glossaryBody.classList.toggle('hidden');
    glossaryChevron.style.transform = glossaryBody.classList.contains('hidden') ? 'rotate(0deg)' : 'rotate(180deg)';
  });
}

if (btnAddGlossaryTerm) {
  btnAddGlossaryTerm.addEventListener('click', () => {
    glossaryTerms.push({
      id: Date.now(),
      source: "New Term",
      target: "New Translation",
      type: "term",
      protected: true,
      notes: ""
    });
    saveGlossary();
    renderGlossary();
  });
}

if (btnExportGlossary) {
  btnExportGlossary.addEventListener('click', () => {
    const data = { version: 1, terms: glossaryTerms };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lensocr_glossary_${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });
}

if (btnImportGlossary) {
  btnImportGlossary.addEventListener('click', () => {
    glossaryImportInput.click();
  });
}

if (glossaryImportInput) {
  glossaryImportInput.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const data = JSON.parse(event.target.result);
        if (!data.terms || !Array.isArray(data.terms)) throw new Error("Invalid format");
        
        const newTerms = data.terms.filter(t => t.source && t.target).map(t => ({
          id: t.id || Date.now() + Math.random(),
          source: t.source,
          target: t.target,
          type: t.type || 'term',
          protected: t.protected !== undefined ? t.protected : true,
          notes: t.notes || ""
        }));
        
        glossaryTerms = [...glossaryTerms, ...newTerms];
        saveGlossary();
        renderGlossary();
        renderTranslationWorkspace();
        showToast(`Imported ${newTerms.length} terms`, 'success');
      } catch (err) {
        showToast("Failed to import glossary: " + err.message, "error");
      }
      glossaryImportInput.value = '';
    };
    reader.readAsText(file);
  });
}

renderGlossary();

// --- Initial Setup ---
updateOverlayStyles();
resetZoom();

// --- Initialization ---
document.addEventListener('DOMContentLoaded', () => {
  if (translateEngine.value === 'ollama') {
    ollamaModelField.style.display = 'block';
    ollamaStatusContainer.style.display = 'flex';
    checkOllamaStatus();
  }
});

// Project Listeners
if (btnSaveProject) {
  btnSaveProject.addEventListener('click', saveProjectJson);
}
if (btnLoadProject && projectLoadInput) {
  btnLoadProject.addEventListener('click', () => projectLoadInput.click());
  projectLoadInput.addEventListener('change', (e) => {
    if (e.target.files && e.target.files[0]) {
      loadProjectJson(e.target.files[0]);
      projectLoadInput.value = ''; 
    }
  });
}
