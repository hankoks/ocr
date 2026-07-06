/* ============================================
   LensOCR — IndexedDB Persistent Storage
   ============================================
   
   Stores projects, pages, and image blobs in IndexedDB
   to prevent memory crashes when processing full chapters.
   
   Schema:
     projects  — { id, seriesName, chapterNumber, targetLanguage, glossaryTerms, createdAt, updatedAt }
     pages     — { id, projectId, index, fileName, status, naturalWidth, naturalHeight, bubbles, manualBubbles, ... }
     images    — { pageId, type, blob }   (type = "original" | "torii_cleaned")
*/

const DB_NAME = 'LensOCR';
const DB_VERSION = 1;

let dbInstance = null;

/**
 * Open (or create) the IndexedDB database.
 * @returns {Promise<IDBDatabase>}
 */
function openDB() {
  if (dbInstance) return Promise.resolve(dbInstance);

  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = event.target.result;

      // Projects store
      if (!db.objectStoreNames.contains('projects')) {
        const projectStore = db.createObjectStore('projects', { keyPath: 'id' });
        projectStore.createIndex('updatedAt', 'updatedAt', { unique: false });
      }

      // Pages store
      if (!db.objectStoreNames.contains('pages')) {
        const pageStore = db.createObjectStore('pages', { keyPath: 'id' });
        pageStore.createIndex('projectId', 'projectId', { unique: false });
        pageStore.createIndex('projectId_index', ['projectId', 'index'], { unique: true });
        pageStore.createIndex('status', 'status', { unique: false });
      }

      // Images store — holds raw Blobs, not data URLs
      if (!db.objectStoreNames.contains('images')) {
        const imageStore = db.createObjectStore('images', { keyPath: ['pageId', 'type'] });
        imageStore.createIndex('pageId', 'pageId', { unique: false });
      }
    };

    request.onsuccess = (event) => {
      dbInstance = event.target.result;

      // Handle connection closing unexpectedly
      dbInstance.onclose = () => { dbInstance = null; };
      dbInstance.onerror = (e) => {
        console.error('[DB] Database error:', e.target.error);
      };

      resolve(dbInstance);
    };

    request.onerror = (event) => {
      console.error('[DB] Failed to open database:', event.target.error);
      reject(event.target.error);
    };
  });
}

// ─── Generic CRUD helpers ───────────────────────────────────────

async function dbPut(storeName, record) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    const req = store.put(record);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function dbGet(storeName, key) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const req = store.get(key);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

async function dbDelete(storeName, key) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    const req = store.delete(key);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

async function dbGetAll(storeName) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const req = store.getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

async function dbGetByIndex(storeName, indexName, key) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const index = store.index(indexName);
    const req = index.getAll(key);
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

async function dbClear(storeName) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    const req = store.clear();
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

// ─── Project Operations ─────────────────────────────────────────

/**
 * Create a new project.
 * @param {Object} opts - { seriesName, chapterNumber, targetLanguage, glossaryTerms }
 * @returns {Promise<Object>} The created project record
 */
export async function createProject(opts = {}) {
  const project = {
    id: `proj-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    seriesName: opts.seriesName || 'Untitled Series',
    chapterNumber: opts.chapterNumber || 1,
    targetLanguage: opts.targetLanguage || 'English',
    glossaryTerms: opts.glossaryTerms || [],
    ocrLanguage: opts.ocrLanguage || 'kor',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    pageCount: 0,
    status: 'created' // created | processing | completed
  };
  await dbPut('projects', project);
  return project;
}

/**
 * Update a project record (merges fields).
 */
export async function updateProject(projectId, updates) {
  const project = await dbGet('projects', projectId);
  if (!project) throw new Error(`Project ${projectId} not found`);
  const updated = { ...project, ...updates, updatedAt: new Date().toISOString() };
  await dbPut('projects', updated);
  return updated;
}

export async function getProject(projectId) {
  return dbGet('projects', projectId);
}

export async function getAllProjects() {
  return dbGetAll('projects');
}

export async function deleteProject(projectId) {
  // Delete all pages and images for this project
  const pages = await getPagesByProject(projectId);
  for (const page of pages) {
    await deletePageImages(page.id);
    await dbDelete('pages', page.id);
  }
  await dbDelete('projects', projectId);
}

// ─── Page Operations ────────────────────────────────────────────

/**
 * Page status lifecycle:
 *   pending → ocr_running → ocr_done → translating → translated → completed
 *                         → ocr_failed
 *                                     → translation_failed
 */

/**
 * Add a page to a project.
 * @param {string} projectId
 * @param {Object} opts - { index, fileName, naturalWidth, naturalHeight }
 * @returns {Promise<Object>} The created page record
 */
export async function addPage(projectId, opts) {
  const page = {
    id: `page-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    projectId,
    index: opts.index,
    fileName: opts.fileName || `page-${opts.index + 1}`,
    status: 'pending',
    naturalWidth: opts.naturalWidth || 0,
    naturalHeight: opts.naturalHeight || 0,
    bubbles: [],
    manualTypesettingBubbles: [],
    toriiTextObjects: [],
    ocrData: null,
    error: null,
    createdAt: new Date().toISOString()
  };
  await dbPut('pages', page);
  return page;
}

export async function updatePage(pageId, updates) {
  const page = await dbGet('pages', pageId);
  if (!page) throw new Error(`Page ${pageId} not found`);
  const updated = { ...page, ...updates };
  await dbPut('pages', updated);
  return updated;
}

export async function getPage(pageId) {
  return dbGet('pages', pageId);
}

export async function getPagesByProject(projectId) {
  const pages = await dbGetByIndex('pages', 'projectId', projectId);
  return pages.sort((a, b) => a.index - b.index);
}

export async function getPagesByStatus(status) {
  return dbGetByIndex('pages', 'status', status);
}

// ─── Image Blob Operations ──────────────────────────────────────

/**
 * Store an image blob for a page.
 * @param {string} pageId
 * @param {string} type - "original" or "torii_cleaned"
 * @param {Blob} blob - The image Blob (NOT a data URL)
 */
export async function storeImage(pageId, type, blob) {
  if (!(blob instanceof Blob)) {
    throw new Error(`storeImage expects a Blob, got ${typeof blob}`);
  }
  await dbPut('images', { pageId, type, blob });
}

/**
 * Retrieve an image blob for a page.
 * @param {string} pageId
 * @param {string} type - "original" or "torii_cleaned"
 * @returns {Promise<Blob|null>}
 */
export async function getImage(pageId, type) {
  const record = await dbGet('images', [pageId, type]);
  return record ? record.blob : null;
}

/**
 * Delete all images for a page.
 */
export async function deletePageImages(pageId) {
  const images = await dbGetByIndex('images', 'pageId', pageId);
  for (const img of images) {
    await dbDelete('images', [img.pageId, img.type]);
  }
}

// ─── Utility: Data URL ↔ Blob conversion ────────────────────────

/**
 * Convert a data URL string to a Blob.
 * Use this when migrating from the old data-URL based storage.
 */
export function dataUrlToBlob(dataUrl) {
  const [header, data] = dataUrl.split(',');
  const mime = header.match(/:(.*?);/)[1];
  const binary = atob(data);
  const array = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    array[i] = binary.charCodeAt(i);
  }
  return new Blob([array], { type: mime });
}

/**
 * Convert a Blob to a data URL string.
 * Use sparingly — prefer URL.createObjectURL for display.
 */
export function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/**
 * Create a temporary object URL from a blob.
 * IMPORTANT: Caller must call URL.revokeObjectURL() when done!
 */
export function createTempUrl(blob) {
  return URL.createObjectURL(blob);
}

/**
 * File to Blob (for <input type="file"> results).
 * File already IS a Blob subclass, but this makes it explicit.
 */
export function fileToBlob(file) {
  return new Blob([file], { type: file.type });
}

// ─── Storage stats ──────────────────────────────────────────────

export async function getStorageEstimate() {
  if (navigator.storage && navigator.storage.estimate) {
    const est = await navigator.storage.estimate();
    return {
      usage: est.usage,
      quota: est.quota,
      usageMB: Math.round(est.usage / 1024 / 1024),
      quotaMB: Math.round(est.quota / 1024 / 1024),
      percentUsed: Math.round((est.usage / est.quota) * 100)
    };
  }
  return null;
}

export async function clearAllData() {
  await dbClear('images');
  await dbClear('pages');
  await dbClear('projects');
}
