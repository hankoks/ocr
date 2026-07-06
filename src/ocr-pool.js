/* ============================================
   LensOCR — Tesseract.js Worker Pool (Scheduler)
   ============================================
   
   Manages a persistent pool of Tesseract workers via
   createScheduler() for parallel OCR processing.
   
   Usage:
     const pool = new OCRPool();
     await pool.init('kor');
     const result = await pool.recognize(imageBlob);
     // ... later:
     await pool.terminate();
*/

import { createWorker, createScheduler } from 'tesseract.js';

/**
 * Manages a pool of Tesseract.js workers for parallel OCR.
 * 
 * Key benefits over single-worker approach:
 * - Workers are reused (no expensive re-initialization)
 * - Multiple images can be OCR'd in parallel
 * - Language data is downloaded once, cached for all workers
 */
export class OCRPool {
  constructor() {
    this.scheduler = null;
    this.workers = [];
    this.language = null;
    this.isReady = false;
    this._initPromise = null;
    
    // Default to half the available cores, capped at 4 for memory safety
    this.workerCount = Math.min(
      Math.max(Math.floor((navigator.hardwareConcurrency || 2) / 2), 1),
      4
    );
  }

  /**
   * Initialize the worker pool with a specific language.
   * Safe to call multiple times — will only init once unless language changes.
   * 
   * @param {string} lang - Tesseract language code (e.g., 'kor', 'jpn', 'eng')
   * @param {Object} opts - { workerCount, logger }
   */
  async init(lang = 'kor', opts = {}) {
    // If already initialized with the same language, skip
    if (this.isReady && this.language === lang) {
      return;
    }

    // If currently initializing, wait for that to finish
    if (this._initPromise) {
      await this._initPromise;
      if (this.language === lang) return;
    }

    // If switching languages, terminate old pool first
    if (this.isReady && this.language !== lang) {
      await this.terminate();
    }

    this._initPromise = this._doInit(lang, opts);
    await this._initPromise;
    this._initPromise = null;
  }

  async _doInit(lang, opts) {
    const count = opts.workerCount || this.workerCount;
    const logger = opts.logger || null;

    const startTime = performance.now();

    this.scheduler = createScheduler();
    this.workers = [];
    this.language = lang;

    // Create workers in parallel for faster init
    const workerPromises = [];
    for (let i = 0; i < count; i++) {
      workerPromises.push(this._createWorker(lang, i, logger));
    }

    const workers = await Promise.all(workerPromises);
    for (const worker of workers) {
      this.scheduler.addWorker(worker);
      this.workers.push(worker);
    }

    this.isReady = true;
    const elapsed = Math.round(performance.now() - startTime);
  }

  async _createWorker(lang, index, logger) {
    const worker = await createWorker(lang, 1, {
      logger: logger ? (m) => logger(m, index) : () => {},
    });

    // Set default parameters for manga/manhwa OCR
    await worker.setParameters({
      tessedit_pageseg_mode: '6',       // Assume uniform block of text
      preserve_interword_spaces: '1'
    });

    return worker;
  }

  /**
   * Run OCR on a single image.
   * Returns raw Tesseract result data.
   * 
   * @param {Blob|HTMLCanvasElement|string} image - Image to recognize
   * @returns {Promise<Object>} Tesseract recognition result
   */
  async recognize(image) {
    if (!this.isReady) {
      throw new Error('[OCR Pool] Not initialized. Call init() first.');
    }
    const result = await this.scheduler.addJob('recognize', image);
    return result;
  }

  /**
   * Run OCR on a batch of images in parallel.
   * The scheduler distributes jobs across available workers automatically.
   * 
   * @param {Array} images - Array of images (Blob, Canvas, or URL)
   * @param {Function} onProgress - Optional callback: ({ completed, total, index }) => void
   * @returns {Promise<Array>} Array of Tesseract results
   */
  async recognizeBatch(images, onProgress) {
    if (!this.isReady) {
      throw new Error('[OCR Pool] Not initialized. Call init() first.');
    }

    const total = images.length;
    let completed = 0;

    const startTime = performance.now();

    const results = await Promise.all(
      images.map(async (image, index) => {
        const result = await this.scheduler.addJob('recognize', image);
        completed++;
        if (onProgress) {
          onProgress({ completed, total, index, percent: Math.round((completed / total) * 100) });
        }
        return result;
      })
    );

    const elapsed = Math.round(performance.now() - startTime);

    return results;
  }

  /**
   * Set Tesseract parameters on ALL workers in the pool.
   * Useful for switching PSM mode, etc.
   * 
   * @param {Object} params - Tesseract parameter map
   */
  async setParameters(params) {
    if (!this.isReady) return;
    await Promise.all(this.workers.map(w => w.setParameters(params)));
  }

  /**
   * Get a single worker for advanced operations (like recognizeBestBubbleText).
   * The caller is responsible for NOT terminating this worker.
   * 
   * @returns {Object} A Tesseract worker instance
   */
  getWorker() {
    if (!this.isReady || this.workers.length === 0) {
      throw new Error('[OCR Pool] No workers available');
    }
    return this.workers[0];
  }

  /**
   * Terminate all workers and the scheduler.
   * Call this when done with OCR to free memory.
   */
  async terminate() {
    if (this.scheduler) {
      try {
        await this.scheduler.terminate();
      } catch (e) {
        console.warn('[OCR Pool] Error during terminate:', e.message);
      }
    }
    this.scheduler = null;
    this.workers = [];
    this.language = null;
    this.isReady = false;
  }

  /**
   * Get pool status for UI display.
   */
  getStatus() {
    return {
      isReady: this.isReady,
      language: this.language,
      workerCount: this.workers.length,
      maxWorkers: this.workerCount
    };
  }
}

// Singleton instance — shared across the app
export const ocrPool = new OCRPool();
