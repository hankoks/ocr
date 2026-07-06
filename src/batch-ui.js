/* ============================================
   LensOCR — Batch Mode UI Controller
   ============================================
   
   Wires the batch processing modules (db.js, ocr-pool.js, pipeline.js)
   to the HTML elements. Manages:
   - Multi-file upload & ingestion
   - Page navigation (thumbnails, prev/next)
   - Batch progress dashboard
   - Active page switching (loads bubbles from IndexedDB into main.js state)
*/

import {
  createProject, getProject, updateProject,
  getPagesByProject, getPage, updatePage,
  getImage, storeImage, createTempUrl, deleteProject
} from './db.js';

import { OcrService } from './services/OcrService.js';
import { authFetch, API_BASE } from './auth/authApi.js';
import { ChapterPipeline, ingestFiles, PageStatus } from './pipeline.js';

// ─── State ──────────────────────────────────────────────────────

let currentProjectId = null;
let currentPipeline = null;
let activePageIndex = 0;
let batchPages = [];       // Cached page records
let thumbnailUrls = [];    // Blob URLs for thumbnails (must be revoked!)
let isBatchMode = false;

// ─── DOM References ─────────────────────────────────────────────

const batchFolderInput = document.getElementById('batch-folder-input');
const btnUploadFiles = document.getElementById('btn-upload-files');
const btnUploadFolder = document.getElementById('btn-upload-folder');

// Page Navigation
const pageNavStrip = document.getElementById('page-nav-strip');
const pageNavLabel = document.getElementById('page-nav-label');
const pageThumbnails = document.getElementById('page-thumbnails');
const btnPagePrev = document.getElementById('btn-page-prev');
const btnPageNext = document.getElementById('btn-page-next');

// Batch Dashboard
const batchDashboard = document.getElementById('batch-dashboard');
const batchProgressBar = document.getElementById('batch-progress-bar');
const batchProgressPercent = document.getElementById('batch-progress-percent');
const batchStatus = document.getElementById('batch-status');
const batchStatDone = document.getElementById('batch-stat-done');
const batchStatActive = document.getElementById('batch-stat-active');
const batchStatPending = document.getElementById('batch-stat-pending');
const batchStatFailed = document.getElementById('batch-stat-failed');
const btnBatchStart = document.getElementById('btn-batch-start');
const btnBatchPause = document.getElementById('btn-batch-pause');
const btnBatchRetry = document.getElementById('btn-batch-retry');
const batchStartText = document.getElementById('batch-start-text');

// References to existing elements we need to interact with
const fileInput = document.getElementById('file-input');
const uploadZone = document.getElementById('upload-zone');
const processingPanel = document.getElementById('processing-panel');
const heroSection = document.getElementById('hero-section');
const imagePreview = document.getElementById('image-preview');

// ─── Upload Handlers ────────────────────────────────────────────

// "Select Files" button — triggers the multi-file input
btnUploadFiles?.addEventListener('click', (e) => {
  e.stopPropagation();
  fileInput?.click();
});

// "Select Folder" button — triggers the folder input
btnUploadFolder?.addEventListener('click', (e) => {
  e.stopPropagation();
  batchFolderInput?.click();
});

// Folder input change handler
batchFolderInput?.addEventListener('change', async (e) => {
  const files = e.target.files;
  if (!files || files.length === 0) return;

  // Filter to image files only
  const imageFiles = Array.from(files).filter(f => f.type.startsWith('image/'));
  if (imageFiles.length === 0) {
    console.warn('[Batch] No image files found in selected folder');
    return;
  }

  if (imageFiles.length > 1) {
    await startBatchMode(imageFiles);
  }

  batchFolderInput.value = '';
});

// ─── Batch Mode Initialization ──────────────────────────────────

/**
 * Called when multiple files are uploaded.
 * Initializes the batch processing system.
 * 
 * @param {File[]} files - Array of image files
 */
export async function startBatchMode(files) {
  if (files.length <= 1) return false; // Not batch mode for single files

  isBatchMode = true;

  // Show processing panel
  uploadZone.classList.add('hidden');
  heroSection.style.display = 'none';
  processingPanel.classList.remove('hidden');

  // Create a new project
  const project = await createProject({
    seriesName: extractSeriesName(files[0].name),
    chapterNumber: extractChapterNumber(files[0].name),
    ocrLanguage: document.getElementById('language-select')?.value || 'kor',
    targetLanguage: document.getElementById('translate-target')?.value || 'English'
  });
  currentProjectId = project.id;

  // Show batch dashboard
  batchDashboard?.classList.remove('hidden');
  batchStatus.textContent = 'Ingesting files...';

  // Ingest files into IndexedDB
  batchPages = await ingestFiles(project.id, files, (progress) => {
    batchStatus.textContent = `Ingesting ${progress.completed}/${progress.total}: ${progress.fileName}`;
    updateBatchProgressUI({ percent: Math.round((progress.completed / progress.total) * 50) });
  });


  // Show page navigation
  pageNavStrip?.classList.remove('hidden');
  await renderThumbnails();

  // Load first page into the preview
  activePageIndex = 0;
  await loadPageIntoPreview(0);

  batchStatus.textContent = `${batchPages.length} pages ready. Click "Run Batch OCR" to start.`;
  updateBatchProgressUI({ percent: 0, done: 0, pending: batchPages.length, active: 0, failed: 0 });

  return true;
}

// ─── Page Navigation ────────────────────────────────────────────

async function renderThumbnails() {
  if (!pageThumbnails) return;

  // Revoke old thumbnail URLs
  thumbnailUrls.forEach(url => URL.revokeObjectURL(url));
  thumbnailUrls = [];

  pageThumbnails.innerHTML = '';

  for (let i = 0; i < batchPages.length; i++) {
    const page = batchPages[i];

    const thumb = document.createElement('div');
    thumb.className = `page-thumb${i === activePageIndex ? ' active' : ''}`;
    thumb.dataset.pageIndex = i;

    // Load thumbnail from IndexedDB
    const imageBlob = await getImage(page.id, 'original');
    if (imageBlob) {
      const url = createTempUrl(imageBlob);
      thumbnailUrls.push(url);
      const img = document.createElement('img');
      img.src = url;
      img.alt = page.fileName;
      img.loading = 'lazy';
      thumb.appendChild(img);
    }

    // Page number
    const indexLabel = document.createElement('span');
    indexLabel.className = 'page-thumb-index';
    indexLabel.textContent = i + 1;
    thumb.appendChild(indexLabel);

    // Status indicator
    const statusDot = document.createElement('span');
    statusDot.className = `page-thumb-status status-${page.status}`;
    thumb.appendChild(statusDot);

    // Click to navigate
    thumb.addEventListener('click', () => navigateToPage(i));

    pageThumbnails.appendChild(thumb);
  }

  updatePageNavLabel();
}

async function navigateToPage(index) {
  if (index < 0 || index >= batchPages.length) return;
  if (index === activePageIndex) return;

  // Save current page state first
  await saveCurrentPageState();

  activePageIndex = index;
  await loadPageIntoPreview(index);

  // Update thumbnail active state
  pageThumbnails?.querySelectorAll('.page-thumb').forEach((thumb, i) => {
    thumb.classList.toggle('active', i === index);
  });

  updatePageNavLabel();

  // Scroll active thumbnail into view
  const activeThumb = pageThumbnails?.querySelector('.page-thumb.active');
  activeThumb?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
}

async function loadPageIntoPreview(index) {
  const page = batchPages[index];
  if (!page) return;

  const imageBlob = await getImage(page.id, 'original');
  if (!imageBlob) {
    console.error(`[Batch] No image found for page ${page.id}`);
    return;
  }

  // Create a temp URL and load into the preview
  const url = createTempUrl(imageBlob);

  // Revoke previous preview URL if it was a blob URL
  if (imagePreview.src?.startsWith('blob:')) {
    URL.revokeObjectURL(imagePreview.src);
  }

  imagePreview.src = url;
  imagePreview.dataset.originalSrc = url;
  imagePreview.dataset.originalName = page.fileName;

  // Update image meta
  const imageMeta = document.getElementById('image-meta');
  if (imageMeta) {
    const sizeMB = (imageBlob.size / (1024 * 1024)).toFixed(2);
    imageMeta.innerHTML = `
      <span>📄 ${page.fileName}</span>
      <span>📏 ${page.naturalWidth || '?'} × ${page.naturalHeight || '?'}</span>
      <span>💾 ${sizeMB} MB</span>
      <span>📑 Page ${index + 1} / ${batchPages.length}</span>
    `;
  }

  // Load bubbles into the main app's global state
  // This fires a custom event that main.js listens to
  window.dispatchEvent(new CustomEvent('batch:page-loaded', {
    detail: {
      page,
      pageIndex: index,
      totalPages: batchPages.length,
      bubbles: page.bubbles || [],
      manualBubbles: page.manualTypesettingBubbles || []
    }
  }));
}

/**
 * Save the current page's bubble state back to IndexedDB.
 * Called when navigating away from a page.
 */
async function saveCurrentPageState() {
  if (!isBatchMode || !batchPages[activePageIndex]) return;

  const pageId = batchPages[activePageIndex].id;

  // Collect current bubble state from main.js global
  // This fires a custom event that main.js responds to
  const stateEvent = new CustomEvent('batch:save-page-state', {
    detail: { pageId }
  });

  // Use a promise to wait for the response
  const state = await new Promise((resolve) => {
    const handler = (e) => {
      window.removeEventListener('batch:page-state-response', handler);
      resolve(e.detail);
    };
    window.addEventListener('batch:page-state-response', handler);
    window.dispatchEvent(stateEvent);

    // Timeout fallback
    setTimeout(() => {
      window.removeEventListener('batch:page-state-response', handler);
      resolve(null);
    }, 500);
  });

  if (state) {
    await updatePage(pageId, {
      bubbles: state.bubbles || [],
      manualTypesettingBubbles: state.manualBubbles || []
    });
  }
}

function updatePageNavLabel() {
  if (pageNavLabel) {
    pageNavLabel.textContent = `Page ${activePageIndex + 1} / ${batchPages.length}`;
  }
  if (btnPagePrev) btnPagePrev.disabled = activePageIndex <= 0;
  if (btnPageNext) btnPageNext.disabled = activePageIndex >= batchPages.length - 1;
}

// Page prev/next buttons
btnPagePrev?.addEventListener('click', () => navigateToPage(activePageIndex - 1));
btnPageNext?.addEventListener('click', () => navigateToPage(activePageIndex + 1));

// Keyboard shortcuts for page navigation
document.addEventListener('keydown', (e) => {
  if (!isBatchMode) return;
  if (document.activeElement?.tagName === 'INPUT' || document.activeElement?.tagName === 'TEXTAREA') return;
  if (document.activeElement?.contentEditable === 'true') return;

  if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
    e.preventDefault();
    navigateToPage(activePageIndex - 1);
  } else if (e.key === 'ArrowRight' || e.key === 'PageDown') {
    e.preventDefault();
    navigateToPage(activePageIndex + 1);
  }
});

// ─── Batch Pipeline Controls ────────────────────────────────────

btnBatchStart?.addEventListener('click', async () => {
  if (!currentProjectId || batchPages.length === 0) return;

  if (currentPipeline?.isRunning) {
    // Already running — stop
    await currentPipeline.stop();
    batchStartText.textContent = 'Run Batch OCR';
    btnBatchPause.disabled = true;
    return;
  }

  // Create pipeline — concurrency=1 because the per-bubble OCR pipeline is
  // very resource-intensive (creates a worker + 12 recognition passes per bubble).
  currentPipeline = new ChapterPipeline(currentProjectId, {
    concurrency: 1,
    autoTranslate: false
  });

  // Wire up events
  currentPipeline.on('progress', (progress) => {
    updateBatchProgressUI(progress);
  });

  currentPipeline.on('page:status', async ({ pageId, status }) => {
    // Update cached page data
    const idx = batchPages.findIndex(p => p.id === pageId);
    if (idx !== -1) batchPages[idx].status = status;

    // Update thumbnail status dot
    updateThumbnailStatus(pageId, status);
  });

  currentPipeline.on('page:ocr', async ({ pageId, bubbleCount }) => {
    // Refresh page data from DB
    const page = await getPage(pageId);
    const idx = batchPages.findIndex(p => p.id === pageId);
    if (idx !== -1 && page) {
      batchPages[idx] = page;
    }

    // If this is the currently displayed page, reload bubbles
    if (batchPages[activePageIndex]?.id === pageId) {
      await loadPageIntoPreview(activePageIndex);
    }
  });

  currentPipeline.on('page:translated', async ({ pageId }) => {
    // Cross-page Context tracking
    // Grab the page and all pages before it to build context
    const page = await getPage(pageId);
    const idx = batchPages.findIndex(p => p.id === pageId);
    if (idx !== -1 && page) {
      batchPages[idx] = page;
    }

    if (idx > 0) {
      // Get the translated text from this page
      const translatedText = page.bubbles
        .map(b => b.translatedText)
        .filter(t => t && t.trim().length > 0)
        .join('\n');
      
      if (translatedText) {
        try {
          const res = await authFetch('/api/context/summarize', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              previousTranslations: [translatedText],
              existingContext: window.chapterContext || '' // read from global
            })
          });
          if (res.ok) {
            const data = await res.json();
            if (data.context) {
              window.chapterContext = data.context; // update global
            }
          }
        } catch (err) {
          console.warn('[Batch] Failed to update context:', err);
        }
      }
    }
  });

  currentPipeline.on('batch:complete', () => {
    batchStartText.textContent = 'Batch Complete ✓';
    batchStatus.textContent = 'All pages processed. Review results below.';
    btnBatchPause.disabled = true;
    btnBatchStart.disabled = true;

    // Check for any failures
    const failed = batchPages.filter(p => p.status === PageStatus.OCR_FAILED);
    if (failed.length > 0) {
      btnBatchRetry.disabled = false;
      batchStatus.textContent = `Complete with ${failed.length} failed page(s). Click retry to reprocess.`;
    }
  });

  // Start
  batchStartText.textContent = 'Stop Batch';
  btnBatchPause.disabled = false;
  batchStatus.textContent = 'Running batch OCR...';

  await currentPipeline.start();
});

btnBatchPause?.addEventListener('click', () => {
  if (!currentPipeline) return;

  if (currentPipeline.isPaused) {
    currentPipeline.resume();
    btnBatchPause.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>';
    batchStatus.textContent = 'Running batch OCR...';
  } else {
    currentPipeline.pause();
    btnBatchPause.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="5 3 19 12 5 21 5 3"/></svg>';
    batchStatus.textContent = 'Paused. Click resume to continue.';
  }
});

btnBatchRetry?.addEventListener('click', async () => {
  if (!currentPipeline) return;
  btnBatchRetry.disabled = true;
  batchStartText.textContent = 'Stop Batch';
  await currentPipeline.retryFailed();
});

// ─── UI Update Helpers ──────────────────────────────────────────

function updateBatchProgressUI(progress) {
  if (batchProgressBar) batchProgressBar.style.width = `${progress.percent || 0}%`;
  if (batchProgressPercent) batchProgressPercent.textContent = `${progress.percent || 0}%`;
  if (batchStatDone) batchStatDone.textContent = progress.done ?? 0;
  if (batchStatActive) batchStatActive.textContent = progress.active ?? 0;
  if (batchStatPending) batchStatPending.textContent = progress.pending ?? 0;
  if (batchStatFailed) batchStatFailed.textContent = progress.failed ?? 0;
}

function updateThumbnailStatus(pageId, status) {
  const idx = batchPages.findIndex(p => p.id === pageId);
  if (idx === -1) return;

  const thumb = pageThumbnails?.children[idx];
  if (!thumb) return;

  const dot = thumb.querySelector('.page-thumb-status');
  if (dot) {
    // Remove old status classes
    dot.className = `page-thumb-status status-${status}`;
  }
}

// ─── Utility ────────────────────────────────────────────────────

function extractSeriesName(fileName) {
  // Try to extract series name from filename patterns like "SeriesName_Ch42_001.jpg"
  const parts = fileName.replace(/\.[^.]+$/, '').split(/[-_ ]/);
  if (parts.length >= 2) {
    return parts[0];
  }
  return 'Untitled';
}

function extractChapterNumber(fileName) {
  const match = fileName.match(/(?:ch|chapter|c)\.?\s*(\d+)/i);
  return match ? parseInt(match[1]) : 1;
}

// ─── Exports ────────────────────────────────────────────────────

export function isBatchModeActive() {
  return isBatchMode;
}

export function getCurrentProjectId() {
  return currentProjectId;
}

export function getActivePageIndex() {
  return activePageIndex;
}

export function getBatchPages() {
  return batchPages;
}

export async function resetBatchMode() {
  // Revoke all thumbnail URLs
  thumbnailUrls.forEach(url => URL.revokeObjectURL(url));
  thumbnailUrls = [];

  if (currentPipeline) {
    await currentPipeline.stop();
    currentPipeline = null;
  }

  if (currentProjectId) {
    await deleteProject(currentProjectId);
    currentProjectId = null;
  }

  batchPages = [];
  activePageIndex = 0;
  isBatchMode = false;

  // Hide batch UI
  pageNavStrip?.classList.add('hidden');
  batchDashboard?.classList.add('hidden');
  pageThumbnails.innerHTML = '';
}
