/* ============================================
   LensOCR — Chapter Pipeline Manager
   ============================================
   
   Orchestrates batch processing of a full chapter:
     Upload → OCR → Review → Translate → Typeset → Export
   
   Features:
   - Concurrency-limited parallel processing
   - Per-page status tracking with persistence (IndexedDB)
   - Pause / Resume / Retry failed pages
   - Progress event emitter for UI updates
   - Resumable after page refresh (reads state from IndexedDB)
*/

import {
  getProject, updateProject,
  getPagesByProject, updatePage, getPage,
  getImage, storeImage,
  addPage, createTempUrl, blobToDataUrl
} from './db.js';

import { ocrPool } from './ocr-pool.js';

// ─── Event Emitter Mixin ────────────────────────────────────────

class EventEmitter {
  constructor() {
    this._listeners = {};
  }

  on(event, fn) {
    (this._listeners[event] = this._listeners[event] || []).push(fn);
    return () => this.off(event, fn);
  }

  off(event, fn) {
    if (!this._listeners[event]) return;
    this._listeners[event] = this._listeners[event].filter(f => f !== fn);
  }

  emit(event, data) {
    (this._listeners[event] || []).forEach(fn => {
      try { fn(data); } catch (e) { console.error(`[Pipeline] Event handler error:`, e); }
    });
  }
}

// ─── Page Status Constants ──────────────────────────────────────

export const PageStatus = {
  PENDING:             'pending',
  OCR_RUNNING:         'ocr_running',
  OCR_DONE:            'ocr_done',
  OCR_FAILED:          'ocr_failed',
  NEEDS_REVIEW:        'needs_review',
  TRANSLATING:         'translating',
  TRANSLATED:          'translated',
  TRANSLATION_FAILED:  'translation_failed',
  COMPLETED:           'completed',
  SKIPPED:             'skipped'
};

// ─── Pipeline Manager ───────────────────────────────────────────

/**
 * Manages the batch processing pipeline for a chapter.
 * 
 * Events:
 *   'progress'       - Overall progress update { done, total, percent, activePage }
 *   'page:status'    - Page status change { pageId, status, error }
 *   'page:ocr'       - Page OCR complete { pageId, bubbleCount }
 *   'page:translated' - Page translation complete { pageId }
 *   'batch:complete'  - All pages processed
 *   'batch:error'     - Fatal pipeline error { error }
 */
export class ChapterPipeline extends EventEmitter {
  /**
   * @param {string} projectId - The project ID in IndexedDB
   * @param {Object} opts - { concurrency, autoTranslate, translateFn }
   */
  constructor(projectId, opts = {}) {
    super();
    this.projectId = projectId;
    this.concurrency = opts.concurrency || 2;
    this.autoTranslate = opts.autoTranslate || false;
    this.translateFn = opts.translateFn || null; // async (page, context) => translatedBubbles

    this.isPaused = false;
    this.isRunning = false;
    this.queue = [];        // pageIds waiting to be processed
    this.active = new Set(); // pageIds currently processing

    this._pages = [];       // Cached page records
    this._abortController = null;
  }

  // ── Lifecycle ──────────────────────────────────────────────────

  /**
   * Start (or resume) the pipeline.
   * Reads current state from IndexedDB and queues unfinished pages.
   */
  async start() {
    if (this.isRunning) return;
    this.isRunning = true;
    this.isPaused = false;
    this._abortController = new AbortController();

    // Load all pages for this project
    this._pages = await getPagesByProject(this.projectId);

    if (this._pages.length === 0) {
      console.warn('[Pipeline] No pages found for project', this.projectId);
      this.isRunning = false;
      return;
    }

    // Initialize OCR pool
    const project = await getProject(this.projectId);
    await ocrPool.init(project?.ocrLanguage || 'kor');

    // Queue pages that need processing
    this.queue = this._pages
      .filter(p => [PageStatus.PENDING, PageStatus.OCR_FAILED].includes(p.status))
      .map(p => p.id);

    this.emit('progress', this.getProgress());
    this._processNext();
  }

  /**
   * Pause the pipeline. Currently active pages will finish, but no new ones start.
   */
  pause() {
    this.isPaused = true;
  }

  /**
   * Resume a paused pipeline.
   */
  resume() {
    if (!this.isRunning) return this.start();
    this.isPaused = false;
    this._processNext();
  }

  /**
   * Stop the pipeline completely. Active pages will be marked as failed.
   */
  async stop() {
    this.isPaused = true;
    this.isRunning = false;
    if (this._abortController) {
      this._abortController.abort();
    }
    this.queue = [];
    this.active.clear();
  }

  /**
   * Retry all failed pages.
   */
  async retryFailed() {
    this._pages = await getPagesByProject(this.projectId);
    const failed = this._pages.filter(p =>
      [PageStatus.OCR_FAILED, PageStatus.TRANSLATION_FAILED].includes(p.status)
    );

    for (const page of failed) {
      await updatePage(page.id, { status: PageStatus.PENDING, error: null });
      this.queue.push(page.id);
    }

    if (!this.isRunning) {
      this.start();
    } else {
      this._processNext();
    }
  }

  // ── Core Processing Loop ───────────────────────────────────────

  async _processNext() {
    if (this.isPaused || !this.isRunning) return;

    // Fill active slots up to concurrency limit
    while (this.active.size < this.concurrency && this.queue.length > 0) {
      const pageId = this.queue.shift();
      this.active.add(pageId);

      // Process page in background — don't await, let concurrency happen
      this._processPage(pageId)
        .catch(err => {
          console.error(`[Pipeline] Page ${pageId} failed:`, err);
          this._handlePageError(pageId, err);
        })
        .finally(() => {
          this.active.delete(pageId);
          this.emit('progress', this.getProgress());
          this._processNext(); // Try to fill the slot with next page
        });
    }

    // Check if we're done
    if (this.active.size === 0 && this.queue.length === 0 && this.isRunning) {
      this.isRunning = false;
      await this._refreshPages();
      this.emit('progress', this.getProgress());
      this.emit('batch:complete', { projectId: this.projectId });
    }
  }

  async _processPage(pageId) {
    const page = await this._getPage(pageId);
    if (!page) throw new Error(`Page ${pageId} not found`);

    // ── Stage 1: OCR ──
    await this._updatePageStatus(pageId, PageStatus.OCR_RUNNING);

    const imageBlob = await getImage(pageId, 'original');
    if (!imageBlob) throw new Error('Original image not found in storage');

    // Create a temporary URL for image loading
    const imgUrl = createTempUrl(imageBlob);
    try {
      const img = await this._loadImage(imgUrl);

      // Create canvas for OCR processing
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0);

      // Update page dimensions
      await updatePage(pageId, {
        naturalWidth: img.naturalWidth,
        naturalHeight: img.naturalHeight
      });

      // Delegate OCR to main.js via event — main.js has the visual bubble
      // detection + per-bubble OCR pipeline that produces quality results.
      // The pipeline cannot use ocrPool.recognize(canvas) directly because
      // full-page Tesseract on manhwa produces garbage (confidence ~33).
      const bubbles = await this._delegateOCRToMain(pageId, canvas, page.fileName);

      await updatePage(pageId, {
        status: PageStatus.OCR_DONE,
        bubbles: bubbles,
        ocrData: {
          text: bubbles.map(b => b.originalText).join('\n\n'),
          confidence: bubbles.length > 0 ? 80 : 0,
          blockCount: bubbles.length
        }
      });

      this.emit('page:ocr', { pageId, bubbleCount: bubbles.length });

    } finally {
      URL.revokeObjectURL(imgUrl); // Always clean up
    }

    // ── Stage 2: Auto-translate (if enabled) ──
    if (this.autoTranslate && this.translateFn) {
      await this._updatePageStatus(pageId, PageStatus.TRANSLATING);

      try {
        const updatedPage = await this._getPage(pageId);
        const translatedBubbles = await this.translateFn(updatedPage, this._pages);

        await updatePage(pageId, {
          status: PageStatus.TRANSLATED,
          bubbles: translatedBubbles
        });

        this.emit('page:translated', { pageId });
      } catch (err) {
        console.error(`[Pipeline] Translation failed for ${page.fileName}:`, err);
        await this._updatePageStatus(pageId, PageStatus.OCR_DONE);
        // Don't fail the page — OCR is still valid
      }
    }
  }

  /**
   * Delegate OCR processing to main.js via custom events.
   * main.js has the full visual detection + per-bubble OCR pipeline
   * (detectSpeechBubbleRegions → cropBubbleCanvas → recognizeBestBubbleText)
   * which produces much better results than raw full-page Tesseract.
   *
   * @param {string} pageId
   * @param {HTMLCanvasElement} canvas
   * @param {string} fileName
   * @returns {Promise<Array>} Array of bubble objects
   */
  async _delegateOCRToMain(pageId, canvas, fileName) {
    return new Promise((resolve) => {
      const handler = (e) => {
        window.removeEventListener('batch:ocr-page-response', handler);
        resolve(e.detail.bubbles || []);
      };
      window.addEventListener('batch:ocr-page-response', handler);

      window.dispatchEvent(new CustomEvent('batch:ocr-page', {
        detail: { pageId, canvas, fileName }
      }));

      // Timeout fallback — if main.js doesn't respond in 120s, return empty
      setTimeout(() => {
        window.removeEventListener('batch:ocr-page-response', handler);
        console.warn(`[Pipeline] OCR delegation timed out for ${fileName}`);
        resolve([]);
      }, 120000);
    });
  }

  /**
   * Extract bubble data from Tesseract OCR results.
   * This is a simplified version — the main app's createBubblesFromOCR
   * handles the full review/scoring pipeline.
   */
  _extractBubbles(ocrData, canvas, imgWidth, imgHeight) {
    const bubbles = [];

    if (!ocrData || !ocrData.blocks) return bubbles;

    // Group words into bubble-like regions based on block structure
    const blocks = ocrData.blocks || [];
    
    blocks.forEach((block, blockIndex) => {
      if (!block.paragraphs) return;

      block.paragraphs.forEach((paragraph, paraIndex) => {
        const lines = paragraph.lines || [];
        if (lines.length === 0) return;

        // Compute bounding box across all lines in this paragraph
        let x0 = Infinity, y0 = Infinity, x1 = 0, y1 = 0;
        let fullText = '';

        lines.forEach(line => {
          if (line.bbox) {
            x0 = Math.min(x0, line.bbox.x0);
            y0 = Math.min(y0, line.bbox.y0);
            x1 = Math.max(x1, line.bbox.x1);
            y1 = Math.max(y1, line.bbox.y1);
          }
          fullText += (line.text || '') + '\n';
        });

        fullText = fullText.trim();
        if (!fullText) return;

        // Basic Korean text validation
        const hangulCount = (fullText.match(/[가-힣]/g) || []).length;
        if (hangulCount < 2) return; // Skip non-Korean fragments

        const id = `b-${blockIndex}-${paraIndex}-${Date.now()}`;

        bubbles.push({
          id,
          sourceType: 'local_ocr',
          originalText: fullText,
          translatedText: '',
          ocrStatus: 'needsReview',
          ocrIssues: [],
          needsReview: true,
          manuallyAdded: false,
          manuallyEdited: false,
          reviewed: false,
          skipTranslation: false,
          bbox: { x0, y0, x1, y1 },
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
      });
    });

    return bubbles;
  }

  // ── Helper Methods ─────────────────────────────────────────────

  _loadImage(url) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Failed to load image'));
      img.src = url;
    });
  }

  async _getPage(pageId) {
    // Try cache first, then DB
    let page = this._pages.find(p => p.id === pageId);
    if (!page) {
      page = await getPage(pageId);
    }
    return page;
  }

  async _updatePageStatus(pageId, status, error = null) {
    await updatePage(pageId, { status, error });
    
    // Update local cache
    const cached = this._pages.find(p => p.id === pageId);
    if (cached) {
      cached.status = status;
      cached.error = error;
    }

    this.emit('page:status', { pageId, status, error });
  }

  async _handlePageError(pageId, err) {
    await this._updatePageStatus(pageId, PageStatus.OCR_FAILED, err.message);
    this.emit('page:status', { pageId, status: PageStatus.OCR_FAILED, error: err.message });
  }

  async _refreshPages() {
    this._pages = await getPagesByProject(this.projectId);
  }

  // ── Progress & Status ──────────────────────────────────────────

  /**
   * Get current pipeline progress.
   */
  getProgress() {
    const total = this._pages.length;
    const byStatus = {};

    for (const status of Object.values(PageStatus)) {
      byStatus[status] = 0;
    }

    this._pages.forEach(p => {
      byStatus[p.status] = (byStatus[p.status] || 0) + 1;
    });

    const done = (byStatus[PageStatus.OCR_DONE] || 0) +
                 (byStatus[PageStatus.TRANSLATED] || 0) +
                 (byStatus[PageStatus.COMPLETED] || 0) +
                 (byStatus[PageStatus.NEEDS_REVIEW] || 0);

    const failed = (byStatus[PageStatus.OCR_FAILED] || 0) +
                   (byStatus[PageStatus.TRANSLATION_FAILED] || 0);

    return {
      total,
      done,
      failed,
      pending: byStatus[PageStatus.PENDING] || 0,
      active: this.active.size,
      queued: this.queue.length,
      percent: total > 0 ? Math.round((done / total) * 100) : 0,
      byStatus,
      isRunning: this.isRunning,
      isPaused: this.isPaused
    };
  }

  /**
   * Get all pages with their current status (for UI rendering).
   */
  async getPages() {
    await this._refreshPages();
    return this._pages;
  }
}


// ─── Batch File Ingestion ───────────────────────────────────────

/**
 * Ingest multiple image files into a project.
 * Stores each file as a page in IndexedDB.
 * 
 * @param {string} projectId - The project to add pages to
 * @param {FileList|Array<File>} files - Image files to ingest
 * @param {Function} onProgress - Optional: ({ completed, total }) => void
 * @returns {Promise<Array>} Array of created page records
 */
export async function ingestFiles(projectId, files, onProgress) {
  const sortedFiles = Array.from(files).sort((a, b) => {
    // Natural sort by filename (001.jpg before 002.jpg)
    return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
  });

  const pages = [];
  const total = sortedFiles.length;


  for (let i = 0; i < sortedFiles.length; i++) {
    const file = sortedFiles[i];

    // Validate file type
    if (!file.type.startsWith('image/')) {
      console.warn(`[Pipeline] Skipping non-image file: ${file.name}`);
      continue;
    }

    // Create page record
    const page = await addPage(projectId, {
      index: i,
      fileName: file.name,
    });

    // Store image blob (NOT as data URL — as raw Blob)
    await storeImage(page.id, 'original', file);

    pages.push(page);

    if (onProgress) {
      onProgress({ completed: i + 1, total, fileName: file.name });
    }
  }

  // Update project page count
  await updateProject(projectId, { pageCount: pages.length });

  return pages;
}
