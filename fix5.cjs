const fs = require('fs');
let content = fs.readFileSync('src/main.js', 'utf8');

// Normalize CRLF to LF for easier replacement
content = content.replace(/\r\n/g, '\n');

const target = `}

async function runHybridOCR(file, localMode) {
  isProcessing = true;
    }

    let finalData = { lines: [], blocks: [], paragraphs: [], words: [], text: '', preGroupedBubbles: [] };`;

const replacement = `}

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

    let finalData = { lines: [], blocks: [], paragraphs: [], words: [], text: '', preGroupedBubbles: [] };`;

if (content.includes(target)) {
    content = content.replace(target, replacement);
    fs.writeFileSync('src/main.js', content, 'utf8');
    console.log('Fixed runHybridOCR and runGrokOCR');
} else {
    console.log('Target not found!');
}
