import { create } from 'zustand';
import { authFetch, API_BASE } from './auth/authApi.js';
import { getSocket } from './auth/socketClient.js';
import { OcrService } from './services/OcrService.js';
import { TranslationService } from './services/TranslationService.js';
import { ExportService } from './services/ExportService.js';
import toast from 'react-hot-toast';
import { setRecoveryData, getRecoveryData, deleteRecoveryData } from './utils/idb.js';
import { PIPELINE_TYPES, PIPELINE_STATUS, PIPELINE_EVENTS, PIPELINE_HISTORY_LIMIT, PIPELINE_TYPE_LABELS } from './constants/pipelineConstants.js';
import { sfxDefaults } from './utils/sfxDefaults.js';

// --- Pipeline Manager Infrastructure (module-level, not serialized) ---
export const pipelineEvents = new EventTarget();
const _abortControllers = new Map();
const _debounceTimers = new Map();
import { generateUUID } from './utils/uuid.js';

export const clientId = generateUUID();
export const processedEvents = new Set();

/**
 * Fill in the transform fields a placed SFX asset is expected to carry.
 *
 * rotation/scale/zIndex were added after the first projects were saved, so
 * page.json files in the wild contain assets without them. Rather than migrate
 * those files, every asset is normalised on the way in — when the pipeline
 * places it and when a project is loaded. Old projects therefore keep working
 * and pick up the fields the next time they are saved.
 *
 * Existing values always win; the fallbacks only apply to missing ones.
 *
 * @param {Object} asset
 * @param {number} fallbackZ - layer order to use when the asset has none
 * @returns {Object} { id, pageId, png, x, y, width, height, rotation, scale, zIndex }
 */
function normalizeSfxAsset(asset, fallbackZ = 0) {
  return {
    ...asset,
    rotation: asset.rotation ?? 0,
    scale:    asset.scale    ?? 1,
    zIndex:   asset.zIndex   ?? fallbackZ,
  };
}

function debounceSocketEmit(socket, projectId, pageId, bubbleId, partialData) {
  if (!socket || !socket.connected) return;
  const key = `${projectId}:${bubbleId}`;
  const state = _debounceTimers.get(key) || { pendingData: {} };

  state.pendingData = { ...state.pendingData, ...partialData };
  _debounceTimers.set(key, state);

  clearTimeout(state.timer);
  state.timer = setTimeout(() => {
    socket.emit('bubble:update', {
      projectId,
      pageId,
      bubbleId,
      partialData: state.pendingData,
      eventId: generateUUID(),
      clientId
    });
    _debounceTimers.delete(key);
  }, 80); // 80ms throttle to prevent flooding
}

/** Persist only job metadata to localStorage (no images, OCR data, translations). */
function _persistJobHistory(jobs) {
  try {
    const serializable = jobs.map(({ id, type, status, progress, indeterminate, startedAt, finishedAt, currentPage, message, error, meta, result, parentJobId, retryCount }) => ({
      id, type, status, progress, indeterminate, startedAt, finishedAt, currentPage, message, error, meta, result, parentJobId, retryCount
    }));
    localStorage.setItem('pipelineJobHistory', JSON.stringify(serializable));
  } catch (e) {
    console.warn('[Pipeline] Failed to persist job history:', e);
  }
}

const useStore = create((set, get) => ({
  clientId,
  bubbles: [],
  currentFile: null,

  // Real-time locking dictionary
  lockedBubbles: {},

  // Brush/Inpaint Mode
  brushMode: false,
  setBrushMode: (mode) => set({ brushMode: mode }),
  brushSize: 25,
  setBrushSize: (size) => set({ brushSize: Math.max(3, Math.min(100, size)) }),

  // ─── SFX Translation Mode ─────────────────────────────────────────────────
  sfxSelectMode: false,
  isDrawingSfx: false,
  setIsDrawingSfx: (val) => set({ isDrawingSfx: val }),
  sfxRegions: [],      // [{ id, pageId, x, y, width, height, padding }]
  sfxResult:  null,    // { success, pageWidth, pageHeight, sfx: [{ id, x, y, width, height, png }], sfxCount }
  sfxAssets:  [],      // Placed moveable SFX overlays — see normalizeSfxAsset for the shape
  sfxTemplates: null,  // Built templates waiting for user upload: { chunks, pageWidth, pageHeight, pageId }
  sfxError:   null,
  sfxProgress: null,   // { percent, message }

  toggleSfxSelectMode: () => set(state => ({
    sfxSelectMode: !state.sfxSelectMode,
    // Turn off brush mode when SFX mode activates
    brushMode: state.sfxSelectMode ? state.brushMode : false,
    // Clear result/error on toggle
    sfxResult: null,
    sfxError:  null,
    sfxProgress: null,
  })),

  addSfxRegion: (region) => set(state => ({
    sfxRegions: [
      ...state.sfxRegions,
      {
        id:      region.id || `sfx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        pageId:  region.pageId || get().getActivePageId(),
        x:       Math.round(region.x),
        y:       Math.round(region.y),
        width:   Math.round(region.width),
        height:  Math.round(region.height),
        padding: region.padding ?? 20,
      },
    ],
  })),

  removeSfxRegion: (id) => set(state => ({
    sfxRegions: state.sfxRegions.filter(r => r.id !== id),
  })),

  clearSfxRegions: () => set({ sfxRegions: [], sfxResult: null, sfxError: null, sfxProgress: null, sfxSelectMode: false }),

  updateSfxRegionPadding: (id, padding) => set(state => ({
    sfxRegions: state.sfxRegions.map(r => r.id === id ? { ...r, padding } : r),
  })),

  setSfxProgress: (progress) => set({ sfxProgress: progress }),
  setSfxResult:   (result)   => set({ sfxResult: result, sfxError: null, sfxProgress: null }),
  setSfxError:    (error)    => set({ sfxError: error,  sfxResult: null, sfxProgress: null }),

  applySfxResult: () => {
    const state = get();
    const { sfxResult } = state;
    // Use the page the pipeline actually translated (stamped on the result),
    // not whichever page happens to be "current" when the user clicks Place.
    const currentPageId = sfxResult?.pageId || state.getActivePageId();
    if (!sfxResult || !sfxResult.sfx || sfxResult.sfx.length === 0 || !currentPageId) return;

    // Place each translated SFX asset as a moveable overlay on the page.
    // Assets are not composited — they live as independent draggable layers
    // that the user can reposition before exporting.
    //
    // New assets stack above whatever is already on the page, so a second
    // translation run does not slide underneath the first one's results.
    const topZ = state.sfxAssets
      .filter(a => a.pageId === currentPageId)
      .reduce((max, a) => Math.max(max, a.zIndex ?? 0), 0);

    const newAssets = sfxResult.sfx.map((asset, i) => normalizeSfxAsset(
      { ...asset, pageId: currentPageId },
      topZ + 1 + i
    ));

    set(state => ({
      sfxAssets:  [...state.sfxAssets, ...newAssets],
      sfxResult:  null,
      sfxError:   null,
      sfxProgress: null,
    }));

    get()._touchSfxPage(currentPageId);
    get().clearSfxRegions();
    toast.success(`✅ ${newAssets.length} SFX asset(s) placed — drag to reposition.`);
  },

  // SFX assets live outside the bubble state but still belong to the page, so
  // every change must mark the page dirty and schedule the same debounced
  // autosave that bubble edits use. Without this, savePage() skips the page as
  // "clean", the assets never reach page.json, and the export — which renders
  // from the persisted page data — silently omits them.
  _touchSfxPage: (pageId) => set(state => {
    const target = pageId || get().getActivePageId();
    const cachedPage = state.pagesCache[target];
    if (!cachedPage) return {};

    if (cachedPage.state.sfxAutoSaveTimer) clearTimeout(cachedPage.state.sfxAutoSaveTimer);
    const sfxAutoSaveTimer = setTimeout(() => get().savePage(target), 2000);

    return {
      pagesCache: {
        ...state.pagesCache,
        [target]: {
          ...cachedPage,
          dirty: true,
          state: {
            ...cachedPage.state,
            sfxAutoSaveTimer,
            // Mirror this page's assets into the cached state. This also marks
            // the page as "sfx hydrated" so savePage includes the field.
            sfxAssets: state.sfxAssets.filter(a => a.pageId === target),
          },
        },
      },
    };
  }),

  // Move a placed SFX asset to a new position
  moveSfxAsset: (id, x, y) => {
    const asset = get().sfxAssets.find(a => a.id === id);
    set(state => ({
      sfxAssets: state.sfxAssets.map(a => a.id === id ? { ...a, x, y } : a),
    }));
    get()._touchSfxPage(asset?.pageId);
  },

  // Resize a placed SFX asset. Width/height are the frame in natural page
  // pixels; a floor of 4px keeps an over-enthusiastic drag from collapsing the
  // asset to zero, which would make it unclickable and unrecoverable.
  resizeSfxAsset: (id, width, height) => {
    const asset = get().sfxAssets.find(a => a.id === id);
    set(state => ({
      sfxAssets: state.sfxAssets.map(a => a.id === id
        ? { ...a, width: Math.max(4, Math.round(width)), height: Math.max(4, Math.round(height)) }
        : a),
    }));
    get()._touchSfxPage(asset?.pageId);
  },

  // Rotate a placed SFX asset (degrees, normalised to 0–359)
  rotateSfxAsset: (id, rotation) => {
    const asset = get().sfxAssets.find(a => a.id === id);
    set(state => ({
      sfxAssets: state.sfxAssets.map(a => a.id === id
        ? { ...a, rotation: ((Math.round(rotation) % 360) + 360) % 360 }
        : a),
    }));
    get()._touchSfxPage(asset?.pageId);
  },

  // Set the per-asset scale multiplier, clamped to a sane range
  setSfxAssetScale: (id, scale) => {
    const asset = get().sfxAssets.find(a => a.id === id);
    set(state => ({
      sfxAssets: state.sfxAssets.map(a => a.id === id
        ? { ...a, scale: Math.min(10, Math.max(0.1, scale)) }
        : a),
    }));
    get()._touchSfxPage(asset?.pageId);
  },

  /**
   * Move an asset one step through the layer order of its own page.
   *
   * Reorders by swapping zIndex with the nearest neighbour in that direction,
   * rather than by reindexing the whole page — so assets the user has not
   * touched keep the exact layer values already written to page.json.
   *
   * @param {string} id
   * @param {'forward'|'backward'} direction
   */
  reorderSfxAsset: (id, direction) => {
    const asset = get().sfxAssets.find(a => a.id === id);
    if (!asset) return;

    const siblings = get().sfxAssets
      .filter(a => a.pageId === asset.pageId)
      .sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0));

    const pos    = siblings.findIndex(a => a.id === id);
    const target = direction === 'forward' ? siblings[pos + 1] : siblings[pos - 1];
    if (!target) return; // already at the top/bottom of the stack

    const from = asset.zIndex ?? 0;
    const to   = target.zIndex ?? 0;

    // Two assets can legitimately hold the same zIndex, in which case swapping
    // them changes nothing and the button looks broken. Step past the neighbour
    // instead of trading places with it.
    if (from === to) {
      const bumped = direction === 'forward' ? to + 1 : to - 1;
      set(state => ({
        sfxAssets: state.sfxAssets.map(a => a.id === id ? { ...a, zIndex: bumped } : a),
      }));
      get()._touchSfxPage(asset.pageId);
      return;
    }

    set(state => ({
      sfxAssets: state.sfxAssets.map(a => {
        if (a.id === id)        return { ...a, zIndex: to };
        if (a.id === target.id) return { ...a, zIndex: from };
        return a;
      }),
    }));
    get()._touchSfxPage(asset.pageId);
  },

  // Remove a single placed SFX asset
  removeSfxAsset: (id) => {
    const asset = get().sfxAssets.find(a => a.id === id);
    set(state => ({
      sfxAssets: state.sfxAssets.filter(a => a.id !== id),
    }));
    get()._touchSfxPage(asset?.pageId);
  },

  // Clear all placed SFX assets for the page the user is looking at
  clearSfxAssets: () => {
    const pageId = get().getActivePageId();
    if (!pageId) return;
    set(state => ({
      sfxAssets: state.sfxAssets.filter(a => a.pageId !== pageId),
    }));
    get()._touchSfxPage(pageId);
  },

  discardSfxResult: () => {
    set({ sfxResult: null, sfxError: null, sfxProgress: null });
  },

  runSfxTranslatePipeline: async ({ targetLang = 'English', model } = {}) => {
    const state = get();
    const { sfxRegions } = state;

    if (!sfxRegions || sfxRegions.length === 0) {
      toast.error('No SFX regions selected. Draw rectangles over SFX areas first.');
      return;
    }
    if (state.pipelineActiveJobId) {
      toast.error('Another pipeline is already running.');
      return;
    }

    // Regions record the page they were drawn on (SFXSelectionOverlay passes its
    // own pageId). Prefer the page the user is looking at, but fall back to the
    // page that actually holds regions — in webtoon mode currentPageId can point
    // somewhere else entirely, which previously made the pipeline translate the
    // wrong page's image and attach the results to the wrong page.
    const activePageId = get().getActivePageId();
    const pagesWithRegions = [...new Set(sfxRegions.map(r => r.pageId).filter(Boolean))];
    const targetPageId = pagesWithRegions.includes(activePageId)
      ? activePageId
      : (pagesWithRegions.length === 1 ? pagesWithRegions[0] : activePageId);

    if (!targetPageId) {
      toast.error('No page is currently open.');
      return;
    }

    // Filter to regions belonging to the target page
    const pageRegions = sfxRegions.filter(r => !r.pageId || r.pageId === targetPageId);
    if (pageRegions.length === 0) {
      toast.error('No SFX regions for the current page.');
      return;
    }

    const jobId = get().queuePipelineJob(PIPELINE_TYPES.SFX_TRANSLATE, { targetLang, sfxCount: pageRegions.length });
    get().startPipelineJob(jobId);

    set({ sfxResult: null, sfxError: null, sfxProgress: { percent: 0, message: 'Starting...' } });

    try {
      get().updatePipelineJob(jobId, { progress: 5, message: 'Extracting page image...' });

      // Get page image
      const { SfxTranslationService } = await import('./services/SfxTranslationService.js');
      const pageImageDataUrl = await SfxTranslationService.extractPageImage(targetPageId);
      if (!pageImageDataUrl) throw new Error('Could not extract page image.');

      const onProgress = (percent, message) => {
        get().updatePipelineJob(jobId, { progress: percent, message });
        set({ sfxProgress: { percent, message } });
      };

      const result = await SfxTranslationService.run({
        pageImageDataUrl,
        sfxRegions: pageRegions,
        targetLang,
        model,
        onProgress,
      });

      get().completePipelineJob(jobId, { sfxCount: result.sfxCount });
      // Stamp the page this result belongs to so applySfxResult attaches the
      // assets to the page that was translated, even if the user has since
      // scrolled or switched pages.
      set({ sfxResult: { ...result, pageId: targetPageId }, sfxProgress: null });
      toast.success(`✅ SFX translated — ${result.sfxCount} asset(s) ready. Click "Place on Page" to position them.`);

    } catch (err) {
      if (err.name === 'AbortError') return;
      console.error('[SFX Pipeline Error]', err);
      get().failPipelineJob(jobId, err.message || 'SFX translation failed');
      set({ sfxError: err.message || 'SFX translation failed', sfxProgress: null });
      toast.error(err.message || 'SFX translation failed');
    }
  },

  // ─── Manual two-step SFX workflow ──────────────────────────────────────────

  /**
   * Phase 1 — Build transparent template image(s) from the drawn regions.
   * No external API call. On success, sfxTemplates is populated and the user
   * can download the PNG(s), translate them manually, then call
   * processSfxUploadedTemplates with the results.
   */
  buildSfxTemplates: async () => {
    const state = get();
    const { sfxRegions } = state;

    if (!sfxRegions || sfxRegions.length === 0) {
      toast.error('No SFX regions selected. Draw rectangles over SFX areas first.');
      return;
    }
    if (state.pipelineActiveJobId) {
      toast.error('Another pipeline is already running.');
      return;
    }

    // Resolve which page the regions belong to (mirrors runSfxTranslatePipeline logic)
    const activePageId = get().getActivePageId();
    const pagesWithRegions = [...new Set(sfxRegions.map(r => r.pageId).filter(Boolean))];
    const targetPageId = pagesWithRegions.includes(activePageId)
      ? activePageId
      : (pagesWithRegions.length === 1 ? pagesWithRegions[0] : activePageId);

    if (!targetPageId) { toast.error('No page is currently open.'); return; }

    const pageRegions = sfxRegions.filter(r => !r.pageId || r.pageId === targetPageId);
    if (pageRegions.length === 0) {
      toast.error('No SFX regions for the current page.');
      return;
    }

    const jobId = get().queuePipelineJob(PIPELINE_TYPES.SFX_TRANSLATE, { sfxCount: pageRegions.length });
    get().startPipelineJob(jobId);

    set({ sfxResult: null, sfxError: null, sfxTemplates: null,
          sfxProgress: { percent: 0, message: 'Starting…' } });

    try {
      get().updatePipelineJob(jobId, { progress: 5, message: 'Extracting page image…' });

      const { SfxTranslationService } = await import('./services/SfxTranslationService.js');
      const pageImageDataUrl = await SfxTranslationService.extractPageImage(targetPageId);
      if (!pageImageDataUrl) throw new Error('Could not extract page image.');

      get().updatePipelineJob(jobId, { progress: 20, message: 'Building template…' });
      set({ sfxProgress: { percent: 20, message: 'Building template…' } });

      const result = await SfxTranslationService.buildTemplate({
        pageImageDataUrl,
        sfxRegions: pageRegions,
      });

      // Stamp the originating page so Phase 2 attaches assets to the right page.
      const stamped = { ...result, pageId: targetPageId };

      get().completePipelineJob(jobId, { sfxCount: pageRegions.length });
      set({ sfxTemplates: stamped, sfxProgress: null });
      toast.success(`✅ Template ready — download and translate it, then upload.`);

    } catch (err) {
      if (err.name === 'AbortError') return;
      console.error('[SFX Build Error]', err);
      get().failPipelineJob(jobId, err.message || 'Template build failed');
      set({ sfxError: err.message || 'Template build failed', sfxProgress: null });
      toast.error(err.message || 'Template build failed');
    }
  },

  /**
   * Phase 2 — Process uploaded translated template PNG(s).
   * uploadedChunks: [{ index: number, translatedPng: string (data URL) }]
   * Uses the layoutMetadata / templateInfo stored in sfxTemplates from Phase 1.
   * On success, sets sfxResult exactly as runSfxTranslatePipeline does.
   */
  processSfxUploadedTemplates: async (uploadedChunks) => {
    const state = get();
    const { sfxTemplates } = state;

    if (!sfxTemplates) {
      toast.error('No template data found. Generate the template first.');
      return;
    }
    if (!uploadedChunks || uploadedChunks.length === 0) {
      toast.error('No translated images uploaded.');
      return;
    }
    if (state.pipelineActiveJobId) {
      toast.error('Another pipeline is already running.');
      return;
    }

    const targetPageId = sfxTemplates.pageId || get().getActivePageId();
    if (!targetPageId) { toast.error('No page is currently open.'); return; }

    const jobId = get().queuePipelineJob(PIPELINE_TYPES.SFX_TRANSLATE, { sfxCount: uploadedChunks.length });
    get().startPipelineJob(jobId);

    set({ sfxResult: null, sfxError: null,
          sfxProgress: { percent: 0, message: 'Processing uploaded template…' } });

    try {
      // Merge stored layout data with the user-supplied translated PNGs.
      const chunks = sfxTemplates.chunks.map((storedChunk) => {
        const uploaded = uploadedChunks.find(u => u.index === storedChunk.index)
                      ?? uploadedChunks[storedChunk.index];
        return {
          index:          storedChunk.index,
          translatedPng:  uploaded?.translatedPng,
          layoutMetadata: storedChunk.layoutMetadata,
          templateInfo:   storedChunk.templateInfo,
        };
      });

      const missing = chunks.find(c => !c.translatedPng);
      if (missing) throw new Error(`Missing translated image for chunk ${missing.index + 1}.`);

      get().updatePipelineJob(jobId, { progress: 30, message: 'Slicing translated assets…' });
      set({ sfxProgress: { percent: 30, message: 'Slicing translated assets…' } });

      const { SfxTranslationService } = await import('./services/SfxTranslationService.js');
      const result = await SfxTranslationService.processTemplate({
        chunks,
        pageWidth:  sfxTemplates.pageWidth,
        pageHeight: sfxTemplates.pageHeight,
      });

      get().completePipelineJob(jobId, { sfxCount: result.sfxCount });
      // Stamp pageId so applySfxResult attaches assets to the translated page.
      set({ sfxResult: { ...result, pageId: targetPageId },
            sfxTemplates: null, sfxProgress: null });
      toast.success(
        `✅ SFX processed — ${result.sfxCount} asset(s) ready. Click "Place on Page".`
      );

    } catch (err) {
      if (err.name === 'AbortError') return;
      console.error('[SFX Process Error]', err);
      get().failPipelineJob(jobId, err.message || 'Template processing failed');
      set({ sfxError: err.message || 'Template processing failed', sfxProgress: null });
      toast.error(err.message || 'Template processing failed');
    }
  },

  /** Discard built templates without processing them. */
  discardSfxTemplates: () => set({ sfxTemplates: null }),
  // ─────────────────────────────────────────────────────────────────────────

  // Project Management
  currentProjectId: null,
  currentPageId: null,
  activeHoverPageId: null, // Tracks which page is currently under the cursor in Webtoon Mode
  viewMode: 'single', // 'single' or 'webtoon'
  setViewMode: (mode) => set((state) => {
    if (mode === 'single' && state.currentPageId && state.pagesCache[state.currentPageId]) {
      const pageState = state.pagesCache[state.currentPageId].state;
      return {
        viewMode: mode,
        bubbles: pageState.bubbles || [],
        pastBubbles: pageState.pastBubbles || [],
        futureBubbles: pageState.futureBubbles || [],
        cameraState: pageState.camera || { zoom: 1, panX: 0, panY: 0 }
      };
    }
    return { viewMode: mode };
  }),

  projectMeta: null,
  pagesCache: {}, // { [pageId]: { state: { bubbles, pipeline, camera, uiState, originalImage, cleanImage, currentFile, version }, dirty: false, loadedAt: number, lastSavedAt: number, status: 'loading' | 'ready' | 'saving' | 'error', saveQueued: false } }
  cameraState: { zoom: 1, panX: 0, panY: 0 },
  isSaving: false,

  // Undo/Redo History
  pastBubbles: [],
  futureBubbles: [],

  ocrConfig: {
    source: 'grok', // local, grok, torii, hybrid
    mode: 'auto', // auto, manual
    language: 'kor',
    autoInpaint: true
  },
  typographyPresets: {
    speech: {
      fontFamily: "Comic Sans MS", fontStyle: 'normal', fontWeight: 'normal', textDecoration: 'none', fontSize: 30, autoFitText: true, textAlign: 'center', verticalAlign: 'center', lineHeight: 1.1, letterSpacing: 0, color: '#000000', strokeColor: '#141414', strokeWidth: 0.5, opacity: 1, rotation: 0, paddingTop: 4, paddingRight: 4, paddingBottom: 4, paddingLeft: 4
    },
    thought: {
      fontFamily: "Comic Sans MS", fontStyle: 'italic', fontWeight: 'normal', textDecoration: 'none', fontSize: 30, autoFitText: true, textAlign: 'center', verticalAlign: 'center', lineHeight: 1.1, letterSpacing: 0, color: '#000000', strokeColor: '#141414', strokeWidth: 0.5, opacity: 1, rotation: 0, paddingTop: 4, paddingRight: 4, paddingBottom: 4, paddingLeft: 4
    },
    sfx: {
      fontFamily: "Impact", fontStyle: 'italic', fontWeight: 'bold', textDecoration: 'none', fontSize: null, autoFitText: true, textAlign: 'center', verticalAlign: 'center', lineHeight: 1.1, letterSpacing: 0, color: '#ff0000', strokeColor: '#141414', strokeWidth: 1.5, opacity: 1, rotation: 0, paddingTop: 4, paddingRight: 4, paddingBottom: 4, paddingLeft: 4
    },
    narration: {
      fontFamily: "Comic Sans MS", fontStyle: 'normal', fontWeight: 'normal', textDecoration: 'none', fontSize: 30, autoFitText: true, textAlign: 'left', verticalAlign: 'center', lineHeight: 1.1, letterSpacing: 0, color: '#000000', strokeColor: '#141414', strokeWidth: 0.5, opacity: 1, rotation: 0, paddingTop: 4, paddingRight: 4, paddingBottom: 4, paddingLeft: 4
    }
  },

  setTypographyPreset: (type, preset) => set(state => ({
    typographyPresets: {
      ...state.typographyPresets,
      [type]: { ...state.typographyPresets[type], ...preset }
    }
  })),


  // Functions bound from vanilla JS that React can call
  legacyActions: {
    runOcr: null,
    addCutLine: null,
    clearCutLines: null,
    runTranslation: null,
    setTranslateEngine: null
  },

  // Project Management Actions
  setCurrentProjectId: (id) => set({ currentProjectId: id }),
  setCurrentPageId: (id) => set({ currentPageId: id }),
  setProjectMeta: (meta) => set({ projectMeta: meta }),
  setCameraState: (camera) => set({ cameraState: camera }),

  retrySavePage: async (pageIdParam) => {
    const pageId = pageIdParam || get().currentPageId;
    const state = get();
    if (!state.currentProjectId || !pageId) return;

    console.error(`[Store] savePage called for page ${pageId}`, new Error().stack);

    const cachedPage = get().pagesCache[pageId];
    if (!cachedPage || !cachedPage.dirty) return;

    // Fallback to calling savePage if it's the current page
    if (pageId === state.currentPageId) {
      await state.savePage();
    } else {
      // Logic for saving a non-active page is similar to runTranslationPipeline save loop
      set((draft) => {
        if (draft.pagesCache[pageId]) draft.pagesCache[pageId].status = 'saving';
        return { pagesCache: draft.pagesCache };
      });

      try {
        const payload = {
          version: cachedPage.state.version,
          bubbles: cachedPage.state.bubbles,
          ...(Array.isArray(cachedPage.state.sfxAssets)
            ? { sfxAssets: get().sfxAssets.filter(a => a.pageId === pageId) }
            : {}),
          pipeline: cachedPage.state.pipeline,
          camera: cachedPage.state.camera,
          uiState: cachedPage.state.uiState
        };

        const res = await authFetch(`/api/projects/${state.currentProjectId}/pages/${pageId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });

        if (!res.ok) {
          throw new Error('Save failed with status ' + res.status);
        }

        const data = await res.json();

        await deleteRecoveryData(`ocr_recovery_${state.currentProjectId}_${pageId}`);

        set((draft) => {
          if (draft.pagesCache[pageId]) {
            draft.pagesCache[pageId].dirty = false;
            draft.pagesCache[pageId].lastSavedAt = Date.now();
            draft.pagesCache[pageId].status = 'ready';
            if (data.version) {
              draft.pagesCache[pageId].state.version = data.version;
              const socket = getSocket();
              if (socket.connected && state.currentProjectId) {
                socket.emit('page:saved', { projectId: state.currentProjectId, pageId, version: data.version });
              }
            }
            if (draft.pagesCache[pageId].saveQueued) {
              draft.pagesCache[pageId].saveQueued = false;
              // A new modification happened during this save
              setTimeout(() => get().retrySavePage(pageId), 0);
            }
          }
          return { pagesCache: draft.pagesCache };
        });
      } catch (err) {
        console.error('[Store] Retry save failed:', err);
        set((draft) => {
          if (draft.pagesCache[pageId]) draft.pagesCache[pageId].status = 'error';
          return { pagesCache: draft.pagesCache };
        });
      }
    }
  },

  savePage: async (pageIdParam) => {
    const pageId = pageIdParam || get().currentPageId;
    const state = get();
    if (!state.currentProjectId || !pageId) return;

    // First sync the current active state to cache to ensure we have latest data
    state.syncCurrentStateToCache(true);

    // Grab the freshly synced cache
    const cachedPage = get().pagesCache[pageId];
    if (!cachedPage || !cachedPage.dirty) return; // Skip if clean

    if (cachedPage.status === 'saving') {
      // Save already in progress, queue the next save
      set((draft) => {
        if (draft.pagesCache[pageId]) {
          draft.pagesCache[pageId].saveQueued = true;
        }
        return { pagesCache: draft.pagesCache };
      });
      return;
    }

    set({ isSaving: true });

    // Set status to saving
    set((draft) => {
      if (draft.pagesCache[pageId]) {
        draft.pagesCache[pageId].status = 'saving';
      }
      return { pagesCache: draft.pagesCache };
    });

    try {
      const payload = {
        version: cachedPage.state.version,
        bubbles: cachedPage.state.bubbles,
        // Placed SFX overlays for THIS page — required for export parity, since
        // the export renders from persisted page data, not from browser state.
        // Only sent once the page's assets have been hydrated; otherwise the
        // field is omitted so the backend merge keeps what is already stored
        // rather than us overwriting it with an empty list.
        ...(Array.isArray(cachedPage.state.sfxAssets)
          ? { sfxAssets: get().sfxAssets.filter(a => a.pageId === pageId) }
          : {}),
        pipeline: cachedPage.state.pipeline || {
          ocrCompleted: !!(cachedPage.state.bubbles && cachedPage.state.bubbles.length),
          translationCompleted: cachedPage.state.bubbles?.some(b => b.translatedText),
          cleanCompleted: false
        },
        camera: cachedPage.state.camera,
        uiState: cachedPage.state.uiState
      };

      const res = await authFetch(`/api/projects/${state.currentProjectId}/pages/${pageId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      if (!res.ok) {
        throw new Error('Save failed with status ' + res.status);
      }

      const data = await res.json();

      // Delete IDB recovery data upon successful backend save
      await deleteRecoveryData(`ocr_recovery_${state.currentProjectId}_${pageId}`);

      // Mark as clean on success
      set((draft) => {
        if (draft.pagesCache[pageId]) {
          draft.pagesCache[pageId].dirty = false;
          draft.pagesCache[pageId].lastSavedAt = Date.now();
          draft.pagesCache[pageId].status = 'ready';
          if (data.version) {
            draft.pagesCache[pageId].state.version = data.version;
            const socket = getSocket();
            if (socket.connected && draft.currentProjectId) {
              socket.emit('page:saved', { projectId: draft.currentProjectId, pageId, version: data.version });
            }
          }
          if (draft.pagesCache[pageId].saveQueued) {
            draft.pagesCache[pageId].saveQueued = false;
            // A new modification happened during this save, requeue
            setTimeout(() => get().savePage(pageId), 0);
          }
        }
        return { pagesCache: draft.pagesCache };
      });
    } catch (err) {
      console.error('[Store] Auto-save failed:', err);
      set((draft) => {
        const nextCache = { ...draft.pagesCache };
        if (nextCache[pageId]) {
          nextCache[pageId].status = 'error';
        }
        return { pagesCache: nextCache };
      });
    } finally {
      set({ isSaving: false });
    }
  },

  syncCurrentStateToCache: (markDirty = false) => {
    const state = get();
    if (!state.currentPageId || state.viewMode === 'webtoon') return;

    set((draft) => {
      const existing = draft.pagesCache[draft.currentPageId];
      if (!existing) return {};

      const updatedState = {
        ...existing.state,
        bubbles: draft.bubbles,
        // Keep placed SFX overlays in the cached page state so IndexedDB crash
        // recovery restores them alongside the bubbles.
        sfxAssets: draft.sfxAssets.filter(a => a.pageId === draft.currentPageId),
        camera: draft.cameraState,
        uiState: {
          selectedBubbleId: draft.selectedBubbleId,
          isSidebarExpanded: draft.isSidebarExpanded,
          isLeftSidebarExpanded: draft.isLeftSidebarExpanded
        },
        currentFile: draft.currentFile
      };

      if (markDirty) {
        // Write to IndexedDB for recovery. We strip currentFile out since it's a File/Blob.
        const recoveryState = { ...updatedState, currentFile: null };
        setRecoveryData(`ocr_recovery_${draft.currentProjectId}_${draft.currentPageId}`, recoveryState).catch(e => console.error('IDB set fail', e));
      }

      return {
        pagesCache: {
          ...draft.pagesCache,
          [draft.currentPageId]: {
            ...existing,
            dirty: markDirty ? true : existing.dirty,
            state: updatedState
          }
        }
      };
    });
  },

  switchPage: async (pageId) => {
    const state = get();
    if (state.currentPageId === pageId) return;

    // Save current state to backend immediately
    if (state.currentPageId) {
      state.syncCurrentStateToCache();
      await state.savePage(state.currentPageId);
    }

    await state.loadPage(pageId);
  },

  loadPage: async (pageId) => {
    const state = get();
    const projectId = state.currentProjectId;

    // If already cached and ready, just swap state if in single mode
    if (state.pagesCache[pageId]) {
      if (state.pagesCache[pageId].status === 'ready') {
        if (state.viewMode === 'single') {
          const cached = state.pagesCache[pageId].state;
          set({
            currentPageId: pageId,
            bubbles: cached.bubbles || [],
            cameraState: cached.camera || { zoom: 1, panX: 0, panY: 0 },
            selectedBubbleId: cached.uiState?.selectedBubbleId || null,
            isSidebarExpanded: cached.uiState?.isSidebarExpanded ?? true,
            isLeftSidebarExpanded: cached.uiState?.isLeftSidebarExpanded ?? true,
            currentFile: cached.currentFile || null,
            pastBubbles: [],
            futureBubbles: []
          });
        }
        return;
      }
      if (state.pagesCache[pageId].status === 'loading') {
        return; // already fetching
      }
    }

    // Set status to loading before fetch
    set((draft) => {
      return {
        pagesCache: {
          ...draft.pagesCache,
          [pageId]: {
            ...(draft.pagesCache[pageId] || {}),
            status: 'loading'
          }
        }
      };
    });

    // Otherwise, fetch from backend
    try {
      const res = await authFetch(`/api/projects/${projectId}/pages/${pageId}`);
      if (!res.ok) throw new Error('Failed to load page');
      const data = await res.json();

      // The editor renders `currentFile`, so the CLEANED image must win when one
      // exists. Loading originalImage unconditionally made every cleaned/brushed
      // page revert to the untouched artwork on reload — the translated text then
      // rendered on top of the original lettering it was supposed to replace.
      let imageToLoad = data.cleanImage || data.originalImage;

      let currentFileBlob = null;
      if (imageToLoad) {
        if (imageToLoad.startsWith('data:')) {
          const resBlob = await fetch(imageToLoad);
          currentFileBlob = await resBlob.blob();
          currentFileBlob.name = 'image'; // Fallback name
        } else {
          let imgRes = await authFetch(`/api/projects/${projectId}/pages/${pageId}/file/${imageToLoad}`);

          // Fall back to the original if the cleaned file is missing on disk
          // (e.g. deleted manually) rather than leaving the page blank.
          if (!imgRes.ok && data.cleanImage && data.originalImage && imageToLoad !== data.originalImage) {
            console.warn(`[Store] Cleaned image "${data.cleanImage}" missing for ${pageId}; falling back to original.`);
            imageToLoad = data.originalImage;
            imgRes = await authFetch(`/api/projects/${projectId}/pages/${pageId}/file/${imageToLoad}`);
          }

          if (imgRes.ok) {
            currentFileBlob = await imgRes.blob();
            currentFileBlob.name = imageToLoad;
          }
        }
      }

      const newPageData = {
        ...data,
        currentFile: currentFileBlob
      };

      // Check IDB for recovery data
      let finalPageData = newPageData;
      let isRecovered = false;
      try {
        const recoveryData = await getRecoveryData(`ocr_recovery_${projectId}_${pageId}`);
        if (recoveryData) {
          finalPageData = {
            ...recoveryData,
            currentFile: currentFileBlob // restore the file blob
          };
          isRecovered = true;
        }
      } catch (err) {
        console.error('IDB get fail', err);
      }

      set((draft) => {
        // Rehydrate this page's placed SFX overlays, replacing any stale copies
        // already held for the same page. Assets are keyed by pageId so pages
        // loaded in webtoon mode can coexist in the one global list.
        // Assets saved before rotation/scale/zIndex existed get them filled in
        // here, using array order as the fallback layer order so the stack comes
        // back exactly as it was rendered.
        const loadedSfxAssets = (finalPageData.sfxAssets || [])
          .map((a, i) => normalizeSfxAsset({ ...a, pageId }, i));
        const sfxAssets = [
          ...draft.sfxAssets.filter(a => a.pageId !== pageId),
          ...loadedSfxAssets
        ];

        const updates = {
          sfxAssets,
          pagesCache: {
            ...draft.pagesCache,
            [pageId]: {
              state: finalPageData,
              dirty: isRecovered, // If we recovered it, it needs to be saved to the backend
              loadedAt: Date.now(),
              lastSavedAt: Date.now(),
              status: 'ready',
              saveQueued: false
            }
          }
        };

        if (draft.viewMode === 'single') {
          updates.currentPageId = pageId;
          updates.bubbles = finalPageData.bubbles || [];
          updates.cameraState = finalPageData.camera || { zoom: 1, panX: 0, panY: 0 };
          updates.selectedBubbleId = finalPageData.uiState?.selectedBubbleId || null;
          updates.isSidebarExpanded = finalPageData.uiState?.isSidebarExpanded ?? true;
          updates.isLeftSidebarExpanded = finalPageData.uiState?.isLeftSidebarExpanded ?? true;
          updates.currentFile = currentFileBlob;
          updates.pastBubbles = [];
          updates.futureBubbles = [];
        }

        return updates;
      });

      if (isRecovered) {
        toast.success('Recovered unsaved changes from previous session');
        // Trigger save to immediately persist the recovered data
        setTimeout(() => get().savePage(pageId), 100);
      }
    } catch (err) {
      console.error('[Store] Load page failed:', err);
      toast.error('Failed to load page');
      set((draft) => {
        if (draft.pagesCache[pageId]) {
          draft.pagesCache[pageId].status = 'error';
        }
        return { pagesCache: draft.pagesCache };
      });
    } finally {
      // After DB load finishes, request any missed real-time events
      const socket = getSocket();
      if (socket.connected && projectId) {
        socket.emit('project:request_replay', { projectId, pageId });
      }
    }
  },

  deletePage: async (pageId) => {
    const state = get();
    const projectId = state.currentProjectId;
    if (!projectId) return;

    try {
      const res = await authFetch(`/api/projects/${projectId}/pages/${pageId}`, {
        method: 'DELETE'
      });
      if (!res.ok) throw new Error('Failed to delete page');
      const data = await res.json();
      
      set((draft) => {
        // Remove from cache
        const newCache = { ...draft.pagesCache };
        delete newCache[pageId];
        
        // Update project meta
        const newMeta = data.projectData || {
          ...draft.projectMeta,
          pages: (draft.projectMeta?.pages || []).filter(p => p !== pageId)
        };

        const updates = {
          pagesCache: newCache,
          projectMeta: newMeta
        };

        // If the active page is being deleted, pick another one
        if (draft.currentPageId === pageId) {
          const remainingPages = newMeta.pages;
          if (remainingPages.length > 0) {
            // Find a valid page to switch to
            setTimeout(() => get().switchPage(remainingPages[0]), 0);
          } else {
            // No pages left
            updates.currentPageId = null;
            updates.currentFile = null;
            updates.bubbles = [];
          }
        }
        
        return updates;
      });
      
      toast.success(`Deleted ${pageId}`);
    } catch (err) {
      console.error('Failed to delete page:', err);
      toast.error('Failed to delete page');
    }
  },

  loadProject: async (projectId) => {
    try {
      const res = await authFetch(`/api/projects/${projectId}`);
      if (!res.ok) throw new Error('Failed to load project');
      const data = await res.json();

      set({
        currentProjectId: data.id,
        projectMeta: {
          name: data.name,
          pages: data.pages || [],
          totalPages: data.totalPages || 0,
          totalBubbles: data.totalBubbles || 0,
          createdAt: data.createdAt,
          updatedAt: data.updatedAt
        },
        pagesCache: {},
        pastBubbles: [],
        futureBubbles: [],
        futureBubbles: [],
        currentFile: null,
        pendingRetryParent: null
      });

      // Automatically load the current page or first page
      const pageToLoad = data.currentPageId || data.pages?.[0];
      if (pageToLoad) {
        get().loadPage(pageToLoad);
      }


    } catch (err) {
      console.error('[Store] Load project failed:', err);
      toast.error('Failed to load project');
    }
  },

  // Undo/Redo Actions
  undo: () => {
    const targetPageId = (get().viewMode === 'webtoon' ? get().activeHoverPageId : null) || get().currentPageId;
    if (targetPageId) get().undoPage(targetPageId);
  },
  redo: () => {
    const targetPageId = (get().viewMode === 'webtoon' ? get().activeHoverPageId : null) || get().currentPageId;
    if (targetPageId) get().redoPage(targetPageId);
  },

  // State Updates
  setBubbles: (bubbles) => {
    const targetPageId = (get().viewMode === 'webtoon' ? get().activeHoverPageId : null) || get().currentPageId;
    if (targetPageId) {
      set((state) => state._syncPageBubbles(
        state, targetPageId,
        () => bubbles,
        (past, currentBubbles) => [...past, structuredClone(currentBubbles)],
        () => []
      ));
    }
  },

  // -- PAGE-SPECIFIC BUBBLE ACTIONS (Webtoon Mode) --
  _syncPageBubbles: (state, pageId, bubblesFn, pastBubblesFn, futureBubblesFn, skipSocketSync = false) => {
    const cachedPage = state.pagesCache[pageId];
    if (!cachedPage) return state;
    const currentBubbles = cachedPage.state?.bubbles || [];
    const currentPast = cachedPage.state?.pastBubbles || [];
    const currentFuture = cachedPage.state?.futureBubbles || [];

    const newBubbles = bubblesFn ? bubblesFn(currentBubbles) : currentBubbles;
    const newPast = pastBubblesFn ? pastBubblesFn(currentPast, currentBubbles) : currentPast;
    const newFuture = futureBubblesFn ? futureBubblesFn(currentFuture, currentFuture) : currentFuture;

    const newPagesCache = {
      ...state.pagesCache,
      [pageId]: {
        ...cachedPage,
        state: {
          ...cachedPage.state,
          bubbles: newBubbles,
          pastBubbles: newPast,
          futureBubbles: newFuture
        },
        dirty: skipSocketSync ? cachedPage.dirty : true,
        lastSavedAt: skipSocketSync ? cachedPage.lastSavedAt : null
      }
    };

    // Mark as dirty and schedule auto-save only if this was a local action
    if (!skipSocketSync) {
      if (cachedPage.state.autoSaveTimer) clearTimeout(cachedPage.state.autoSaveTimer);
      const newTimer = setTimeout(() => {
        get().savePage(pageId);
      }, 2000);
      newPagesCache[pageId].state.autoSaveTimer = newTimer;
    }

    // If this page is currently active, also sync to the global legacy 'bubbles' state
    const isActive = ((state.viewMode === 'webtoon' ? state.activeHoverPageId : null) || state.currentPageId) === pageId;

    return {
      pagesCache: newPagesCache,
      ...(isActive ? { bubbles: newBubbles, pastBubbles: newPast, futureBubbles: newFuture } : {})
    };
  },

  addPageBubble: (pageId, bubble, skipSocketSync = false) => set((state) => {
    if (!skipSocketSync && state.currentProjectId) {
      const socket = getSocket();
      if (socket.connected) {
        socket.emit('bubble:created', { projectId: state.currentProjectId, pageId, bubble, eventId: generateUUID(), clientId });
      }
    }
    return state._syncPageBubbles(
      state, pageId,
      (bubbles) => [...bubbles, bubble],
      (past, currentBubbles) => [...past, structuredClone(currentBubbles)],
      () => [],
      skipSocketSync
    );
  }),

  updatePageBubble: (pageId, id, updates, skipSocketSync = false) => set((state) => {
    if (!skipSocketSync && state.currentProjectId) {
      const socket = getSocket();
      debounceSocketEmit(socket, state.currentProjectId, pageId, id, updates);
    }
    return state._syncPageBubbles(
      state, pageId,
      (bubbles) => bubbles.map(b => (String(b.id) === String(id) ? { ...b, ...updates } : b)),
      (past, currentBubbles) => [...past, structuredClone(currentBubbles)],
      () => [],
      skipSocketSync
    );
  }),

  removePageBubble: (pageId, id, skipSocketSync = false) => set((state) => {
    if (!skipSocketSync && state.currentProjectId) {
      const socket = getSocket();
      if (socket.connected) {
        socket.emit('bubble:deleted', { projectId: state.currentProjectId, pageId, bubbleId: id, eventId: generateUUID(), clientId });
      }
    }
    return state._syncPageBubbles(
      state, pageId,
      (bubbles) => bubbles.filter(b => String(b.id) !== String(id)),
      (past, currentBubbles) => [...past, structuredClone(currentBubbles)],
      () => [],
      skipSocketSync
    );
  }),

  undoPage: (pageId) => set((state) => {
    return state._syncPageBubbles(
      state, pageId,
      (bubbles) => {
        const past = state.pagesCache[pageId]?.state?.pastBubbles || [];
        return past.length > 0 ? past[past.length - 1] : bubbles;
      },
      (past) => past.length > 0 ? past.slice(0, -1) : past,
      (future) => {
        const past = state.pagesCache[pageId]?.state?.pastBubbles || [];
        const bubbles = state.pagesCache[pageId]?.state?.bubbles || [];
        return past.length > 0 ? [structuredClone(bubbles), ...future] : future;
      }
    );
  }),

  redoPage: (pageId) => set((state) => {
    return state._syncPageBubbles(
      state, pageId,
      (bubbles) => {
        const future = state.pagesCache[pageId]?.state?.futureBubbles || [];
        return future.length > 0 ? future[0] : bubbles;
      },
      (past) => {
        const future = state.pagesCache[pageId]?.state?.futureBubbles || [];
        const bubbles = state.pagesCache[pageId]?.state?.bubbles || [];
        return future.length > 0 ? [...past, structuredClone(bubbles)] : past;
      },
      (future) => future.length > 0 ? future.slice(1) : future
    );
  }),
  updateBubble: (id, updates, skipSocketSync = false) => {
    const targetPageId = (get().viewMode === 'webtoon' ? get().activeHoverPageId : null) || get().currentPageId;
    if (targetPageId) get().updatePageBubble(targetPageId, id, updates, skipSocketSync);
  },
  removeBubble: (id, skipSocketSync = false) => {
    const targetPageId = (get().viewMode === 'webtoon' ? get().activeHoverPageId : null) || get().currentPageId;
    if (targetPageId) get().removePageBubble(targetPageId, id, skipSocketSync);
    // Unselect bubble if removed
    if (String(get().selectedBubbleId) === String(id)) {
      set({ selectedBubbleId: null });
    }
  },
  addBubble: (bubble, skipSocketSync = false) => {
    const targetPageId = (get().viewMode === 'webtoon' ? get().activeHoverPageId : null) || get().currentPageId;
    if (targetPageId) get().addPageBubble(targetPageId, bubble, skipSocketSync);
  },
  addManualBubble: () => {
    const newId = 'manual_' + Date.now();
    const newBubble = {
      id: newId,
      bbox: { x0: 100, y0: 100, x1: 250, y1: 180 },
      originalText: '',
      translatedText: '',
      type: 'speech',
      manuallyAdded: true,
      fontFamily: 'Comic Sans MS',
      fontSize: 30,
      lineHeight: 1.1,
      fontWeight: 'normal',
      fontStyle: 'normal',
      color: '#000000',
      opacity: 1,
      strokeColor: '#141414',
      strokeWidth: 0.5,
      outlineColor: '#ffffff',
      outlineWidth: 3,
      textAlign: 'center',
      direction: 'ltr',
      dropShadow: false,
      shadowColor: 'rgba(0,0,0,0.5)',
      shadowBlur: 4,
      shadowOffsetX: 2,
      shadowOffsetY: 2
    };
    get().addBubble(newBubble);
    set({ selectedBubbleId: newId, moveModeBubbleId: newId });
  },

  // Selection state for Canvas interaction
  selectedBubbleId: null,
  setSelectedBubbleId: (id) => set((state) => {
    const socket = getSocket();
    if (state.currentProjectId && socket.connected) {
      if (state.selectedBubbleId && String(state.selectedBubbleId) !== String(id)) {
        socket.emit('bubble:unlock', { projectId: state.currentProjectId, bubbleId: state.selectedBubbleId });
      }
      if (id && String(state.selectedBubbleId) !== String(id)) {
        socket.emit('bubble:lock', { projectId: state.currentProjectId, bubbleId: id });
      }
    }
    return { selectedBubbleId: id };
  }),
  placementModeBubbleId: null,
  setPlacementModeBubbleId: (id) => set({ placementModeBubbleId: id }),
  moveModeBubbleId: null,
  setMoveModeBubbleId: (id) => {
    set({ moveModeBubbleId: id });
  },

  // SFX Styling System
  sfxFonts: [],
  setSfxFonts: (fonts) => set({ sfxFonts: fonts }),
  
  sfxPresets: (() => {
    try {
      const stored = JSON.parse(localStorage.getItem('sfxTemplates') || '[]');
      // Merge stored custom templates with defaults, avoiding duplicate IDs
      const customIds = new Set(stored.map(t => t.id));
      const defaultsToAdd = sfxDefaults.filter(t => !customIds.has(t.id));
      return [...defaultsToAdd, ...stored];
    } catch {
      return [...sfxDefaults];
    }
  })(), // array of { id, name, style, isCustom }
  
  addSfxPreset: (preset) => set((state) => {
    const newPreset = { ...preset, id: preset.id || `sfx-custom-${Date.now()}`, isCustom: true };
    const newPresets = [...state.sfxPresets, newPreset];
    localStorage.setItem('sfxTemplates', JSON.stringify(newPresets.filter(p => p.isCustom)));
    return { sfxPresets: newPresets };
  }),
  
  updateSfxPreset: (id, newPresetData) => set((state) => {
    const newPresets = state.sfxPresets.map(p => p.id === id ? { ...p, ...newPresetData } : p);
    localStorage.setItem('sfxTemplates', JSON.stringify(newPresets.filter(p => p.isCustom)));
    return { sfxPresets: newPresets };
  }),
  
  removeSfxPreset: (id) => set((state) => {
    const newPresets = state.sfxPresets.filter(p => p.id !== id);
    localStorage.setItem('sfxTemplates', JSON.stringify(newPresets.filter(p => p.isCustom)));
    return { sfxPresets: newPresets };
  }),
  
  importSfxPresets: (presetsToImport) => set((state) => {
    const current = [...state.sfxPresets];
    presetsToImport.forEach(pt => {
       if(!current.find(c => c.id === pt.id)) {
          current.push({ ...pt, isCustom: true });
       }
    });
    localStorage.setItem('sfxTemplates', JSON.stringify(current.filter(p => p.isCustom)));
    return { sfxPresets: current };
  }),

  // --- Pipeline Manager ---
  // Jobs are immutable: updates produce new array entries, never mutate existing objects.
  // History persisted to localStorage (metadata only — no images, OCR data, translations).
  pipelineJobs: (() => { try { return JSON.parse(localStorage.getItem('pipelineJobHistory') || '[]'); } catch { return []; } })(),
  pipelineActiveJobId: null,

  queuePipelineJob: (type, meta = {}) => {
    const jobId = generateUUID();
    let parentJobId = meta._parentJobId || null;
    let retryCount = meta._retryCount || 0;

    const pendingRetryParent = get().pendingRetryParent;
    if (pendingRetryParent) {
      parentJobId = pendingRetryParent.id;
      retryCount = pendingRetryParent.retryCount + 1;
      set({ pendingRetryParent: null }); // clear it
    }

    const cleanMeta = { ...meta };
    delete cleanMeta._parentJobId;
    delete cleanMeta._retryCount;

    const job = {
      id: jobId,
      type,
      status: PIPELINE_STATUS.QUEUED,
      progress: null,
      indeterminate: true,
      startedAt: null,
      finishedAt: null,
      currentPage: null,
      message: `${PIPELINE_TYPE_LABELS[type] || type} queued`,
      error: null,
      meta: cleanMeta,
      result: null,
      parentJobId,
      retryCount,
    };

    set(state => {
      let jobs = [...state.pipelineJobs, job];
      // Enforce history limit — drop oldest terminal jobs
      const terminalStatuses = [PIPELINE_STATUS.COMPLETED, PIPELINE_STATUS.FAILED, PIPELINE_STATUS.CANCELLED];
      while (jobs.length > PIPELINE_HISTORY_LIMIT) {
        const idx = jobs.findIndex(j => terminalStatuses.includes(j.status));
        if (idx === -1) break;
        jobs = [...jobs.slice(0, idx), ...jobs.slice(idx + 1)];
      }
      _persistJobHistory(jobs);
      return { pipelineJobs: jobs };
    });

    pipelineEvents.dispatchEvent(new CustomEvent(PIPELINE_EVENTS.QUEUED, { detail: job }));
    return jobId;
  },

  startPipelineJob: (jobId) => {
    const controller = new AbortController();
    _abortControllers.set(jobId, controller);

    set(state => {
      const jobs = state.pipelineJobs.map(j =>
        j.id === jobId ? { ...j, status: PIPELINE_STATUS.RUNNING, startedAt: Date.now(), message: `${PIPELINE_TYPE_LABELS[j.type] || j.type} running...` } : j
      );
      _persistJobHistory(jobs);
      return { pipelineJobs: jobs, pipelineActiveJobId: jobId };
    });

    const job = get().pipelineJobs.find(j => j.id === jobId);
    pipelineEvents.dispatchEvent(new CustomEvent(PIPELINE_EVENTS.STARTED, { detail: job }));
  },

  updatePipelineJob: (jobId, updates) => {
    set(state => ({
      pipelineJobs: state.pipelineJobs.map(j =>
        j.id === jobId ? { ...j, ...updates } : j
      )
    }));
    // Don't persist or dispatch on every progress tick for performance
  },

  completePipelineJob: (jobId, result = null) => {
    _abortControllers.delete(jobId);

    set(state => {
      const jobs = state.pipelineJobs.map(j =>
        j.id === jobId ? { ...j, status: PIPELINE_STATUS.COMPLETED, finishedAt: Date.now(), result, progress: 100, indeterminate: false, message: `${PIPELINE_TYPE_LABELS[j.type] || j.type} completed` } : j
      );
      _persistJobHistory(jobs);
      return { pipelineJobs: jobs, pipelineActiveJobId: null };
    });

    const job = get().pipelineJobs.find(j => j.id === jobId);
    pipelineEvents.dispatchEvent(new CustomEvent(PIPELINE_EVENTS.COMPLETED, { detail: job }));
  },

  failPipelineJob: (jobId, errorMessage) => {
    _abortControllers.delete(jobId);

    set(state => {
      const jobs = state.pipelineJobs.map(j =>
        j.id === jobId ? { ...j, status: PIPELINE_STATUS.FAILED, finishedAt: Date.now(), error: errorMessage, indeterminate: false, message: `${PIPELINE_TYPE_LABELS[j.type] || j.type} failed` } : j
      );
      _persistJobHistory(jobs);
      return { pipelineJobs: jobs, pipelineActiveJobId: null };
    });

    const job = get().pipelineJobs.find(j => j.id === jobId);
    pipelineEvents.dispatchEvent(new CustomEvent(PIPELINE_EVENTS.FAILED, { detail: job }));
  },

  cancelPipelineJob: (jobId) => {
    const controller = _abortControllers.get(jobId);
    if (controller) {
      controller.abort();
      _abortControllers.delete(jobId);
    }

    set(state => {
      const jobs = state.pipelineJobs.map(j =>
        j.id === jobId ? { ...j, status: PIPELINE_STATUS.CANCELLED, finishedAt: Date.now(), indeterminate: false, message: `${PIPELINE_TYPE_LABELS[j.type] || j.type} cancelled` } : j
      );
      _persistJobHistory(jobs);
      return { pipelineJobs: jobs, pipelineActiveJobId: null };
    });

    const job = get().pipelineJobs.find(j => j.id === jobId);
    pipelineEvents.dispatchEvent(new CustomEvent(PIPELINE_EVENTS.CANCELLED, { detail: job }));
  },

  retryPipelineJob: (jobId) => {
    const oldJob = get().pipelineJobs.find(j => j.id === jobId);
    if (!oldJob) return null;

    set({ pendingRetryParent: oldJob });

    if (oldJob.type === 'ocr') {
      if (get().legacyActions.runOcr) get().legacyActions.runOcr();
    } else if (oldJob.type === 'translation') {
      if (get().legacyActions.runTranslation) get().legacyActions.runTranslation();
    }

    // the action should synchronously call queuePipelineJob which clears pendingRetryParent
    return null;
  },

  clearPipelineHistory: () => {
    set(state => {
      const jobs = state.pipelineActiveJobId
        ? state.pipelineJobs.filter(j => j.id === state.pipelineActiveJobId)
        : [];
      _persistJobHistory(jobs);
      return { pipelineJobs: jobs };
    });
  },

  getPipelineAbortSignal: (jobId) => {
    return _abortControllers.get(jobId)?.signal || null;
  },

  /**
   * The page a user-initiated action should apply to.
   *
   * In webtoon mode every page is on screen at once, so `currentPageId` can
   * point at a page the user is not looking at. Toolbar actions (clean, replace
   * image, Torii) must follow the hovered page instead, or their result lands on
   * the wrong page — which silently leaves the intended page uncleaned.
   */
  getActivePageId: () => {
    const state = get();
    return (state.viewMode === 'webtoon' ? state.activeHoverPageId : null) || state.currentPageId;
  },

  setCurrentFile: (file) => set({ currentFile: file }),
  setOcrConfig: (config) => set((state) => ({ ocrConfig: { ...state.ocrConfig, ...config } })),
  setLegacyActions: (actions) => set((state) => ({ legacyActions: { ...state.legacyActions, ...actions } })),

  // UI/UX Workspace State
  isSidebarExpanded: localStorage.getItem('isSidebarExpanded') !== 'false',
  toggleSidebar: () => set((state) => {
    const newState = !state.isSidebarExpanded;
    localStorage.setItem('isSidebarExpanded', newState);
    return { isSidebarExpanded: newState };
  }),

  isLeftSidebarExpanded: localStorage.getItem('isLeftSidebarExpanded') !== 'false',
  toggleLeftSidebar: () => set((state) => {
    const newState = !state.isLeftSidebarExpanded;
    localStorage.setItem('isLeftSidebarExpanded', newState);
    return { isLeftSidebarExpanded: newState };
  }),

  showDevModal: false,
  setShowDevModal: (show) => set({ showDevModal: show }),

  // --- Phase 4 React Native Engine ---
  useLegacyEngine: false, // Toggled off to use new React Native engine
  setUseLegacyEngine: (useLegacy) => set({ useLegacyEngine: useLegacy }),

  // --- Detector Engine Selector ---
  // 'legacy_stable' = main.js Grok/Torii flow (default, proven working)
  // 'qwen_experimental' = Qwen 72B single-pass grid detection
  // 'rtdetr_experimental' = RT-DETR ONNX local model
  // 'hybrid_experimental' = RT-DETR detection + Qwen OCR
  detectorEngine: 'legacy_stable',
  setDetectorEngine: (engine) => set({ detectorEngine: engine }),

  runOcrPipeline: async (options = { scope: 'page' }) => {
    const { currentFile, ocrConfig, currentProjectId, projectMeta } = get();

    if (options.scope === 'page' && !currentFile && !get().currentPageId) {
      toast.error('No page active for OCR.');
      return;
    }

    if (get().pipelineActiveJobId) {
      toast.error('Another pipeline is already running.');
      return;
    }

    const scope = options.scope;
    const pagesToProcess = scope === 'project'
      ? (projectMeta?.pages || [])
      : (get().currentPageId ? [get().currentPageId] : []);

    if (pagesToProcess.length === 0) {
      toast.error('No pages to process.');
      return;
    }

    const jobId = get().queuePipelineJob(PIPELINE_TYPES.OCR, { source: ocrConfig.source, scope });
    get().startPipelineJob(jobId);
    const signal = get().getPipelineAbortSignal(jobId);
    const startedAt = Date.now();

    try {
      let totalBubbles = 0;
      const totalPages = pagesToProcess.length;

      console.log(`[OCR Pipeline] Batch OCR started. Scope: ${scope}`);
      console.log(`[OCR Pipeline] Project pages:`, pagesToProcess);

      for (let i = 0; i < totalPages; i++) {
        const pageId = pagesToProcess[i];
        console.log(`[OCR Pipeline] Processing page ${i + 1}/${totalPages} (${pageId})`);

        get().updatePipelineJob(jobId, {
          progress: Math.round((i / totalPages) * 100),
          message: `Loading page ${i + 1} of ${totalPages}...`,
          indeterminate: false,
          currentPage: pageId
        });

        const onProgress = (percent, statusText) => {
          const baseProgress = (i / totalPages) * 100;
          const pageProgress = (percent / 100) * (100 / totalPages);
          get().updatePipelineJob(jobId, {
            progress: Math.round(baseProgress + pageProgress),
            message: `[Page ${i + 1}/${totalPages}] ` + (statusText || 'Detecting regions...')
          });
        };

        // Ensure page is loaded in cache FIRST so we can access its currentFile
        if (!get().pagesCache[pageId]) {
          await get().loadPage(pageId);
        }

        // 1. Try to get image from current active file (single page mode)
        let imageBlob = (scope === 'page' && currentFile) ? currentFile : null;

        // 2. Try to get image from the page's cache (loaded from backend)
        if (!imageBlob) {
          imageBlob = get().pagesCache[pageId]?.state?.currentFile;
        }

        // 3. Fallback to old db.js for backwards compatibility
        if (!imageBlob) {
          const { getImage } = await import('./db.js');
          imageBlob = await getImage(pageId, 'original');
        }

        if (!imageBlob) {
          throw new Error(`Failed to load image for page ${pageId}`);
        }

        console.log(`[OCR Pipeline] Sending OCR request for ${pageId}`);

        let result;
        if (ocrConfig.source === 'grok') {
          result = await OcrService.runGrokOCR(imageBlob, onProgress, signal, currentProjectId);
        } else if (ocrConfig.source === 'torii') {
          result = await OcrService.runToriiOCR(imageBlob, onProgress); // torii doesn't support signal yet
        } else {
          throw new Error('Local OCR not yet migrated. Please use Grok or Torii.');
        }

        console.log(`[OCR Pipeline] OCR completed for ${pageId} - ${result.bubbles.length} bubbles detected`);

        totalBubbles += result.bubbles.length;

        // Update the page cache and conditionally update global bubbles if active
        set((draft) => draft._syncPageBubbles(draft, pageId, () => result.bubbles, null, null, false));
        console.log(`[OCR Pipeline] Saved OCR results into pagesCache[${pageId}]`);
      }

      get().completePipelineJob(jobId, {
        pagesProcessed: totalPages,
        bubblesProcessed: totalBubbles,
        duration: Date.now() - startedAt,
        output: null,
      });
      console.log(`[OCR Pipeline] Batch OCR completed successfully.`);
      toast.success(`OCR completed — ${totalBubbles} regions detected across ${totalPages} pages.`);

    } catch (err) {
      if (err.name === 'AbortError') return;
      console.error('[OCR Pipeline Error]', err);
      get().failPipelineJob(jobId, err.message || 'OCR failed');
      toast.error(err.message || 'OCR failed');
    }
  },

  runTranslationPipeline: async (engine, targetLang = 'en', scope = 'project') => {
    const state = get();

    if (state.pipelineActiveJobId) {
      toast.error('Another pipeline is already running.');
      return;
    }

    // Auto-sync current active page before doing anything
    if (state.currentPageId) {
      state.syncCurrentStateToCache();
    }

    const { currentProjectId, projectMeta } = get();
    if (!currentProjectId || !projectMeta || !projectMeta.pages?.length) return;

    const pagesToProcess = scope === 'project'
      ? projectMeta.pages
      : (state.currentPageId ? [state.currentPageId] : []);

    if (pagesToProcess.length === 0) {
      toast.error('No pages to process.');
      return;
    }

    const jobId = get().queuePipelineJob(PIPELINE_TYPES.TRANSLATION, { engine, targetLang, scope });
    get().startPipelineJob(jobId);
    const signal = get().getPipelineAbortSignal(jobId);
    const startedAt = Date.now();
    const totalPages = pagesToProcess.length;

    try {
      // 1. Ensure all pages are in pagesCache
      for (let i = 0; i < totalPages; i++) {
        const pageId = pagesToProcess[i];
        get().updatePipelineJob(jobId, {
          message: `Loading page ${i + 1} / ${totalPages}...`,
          currentPage: pageId,
          progress: Math.round((i / totalPages) * 30),
          indeterminate: false,
        });
        if (!get().pagesCache[pageId]) {
          await get().loadPage(pageId);
        }
      }

      // 2. Build Chapter JSON
      const fullState = get();
      const chapterData = {
        projectId: currentProjectId,
        pages: pagesToProcess.map(pageId => {
          const cachedPage = fullState.pagesCache[pageId];
          return {
            pageId,
            bubbles: (cachedPage?.state?.bubbles || []).filter(b => !b.skipTranslation && b.originalText).map(b => ({
              id: b.id,
              originalText: b.originalText,
              type: b.type || 'dialogue',
              order: b.order || 0
            }))
          };
        }).filter(p => p.bubbles.length > 0)
      };

      if (!chapterData.pages.length) {
        toast.error('No eligible text regions for translation in the entire chapter.');
        get().failPipelineJob(jobId, 'No eligible text regions for translation.');
        return;
      }

      get().updatePipelineJob(jobId, {
        progress: null,
        indeterminate: true,
        message: `Translating ${chapterData.pages.length} pages via ${engine}...`,
        currentPage: null,
      });

      // 3. Send to API with AbortController signal
      const res = await authFetch('/api/translate/chapter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chapterData,
          engine,
          systemPrompt: `You are translating a manga chapter into ${targetLang}.`
        }),
        signal,
      });

      if (!res.ok) {
        throw new Error('Translation API error');
      }

      const data = await res.json();

      let parsedResult;
      try {
        let rawText = data.translatedText;
        if (rawText.startsWith('```json')) {
          rawText = rawText.replace(/```json/g, '').replace(/```/g, '').trim();
        }
        parsedResult = JSON.parse(rawText);
      } catch (parseErr) {
        console.error('Failed to parse LLM output as JSON:', data.translatedText);
        throw new Error('LLM did not return valid JSON');
      }

      // 4. Merge translations back to pagesCache
      let totalBubblesTranslated = 0;
      if (parsedResult.pages) {
        const modifiedPageIds = new Set();

        set((draft) => {
          const newCache = { ...draft.pagesCache };
          let newGlobalBubbles = draft.bubbles;
          let updateGlobal = false;

          parsedResult.pages.forEach(translatedPage => {
            const pageId = translatedPage.pageId;
            if (newCache[pageId] && newCache[pageId].state) {
              const currentBubbles = newCache[pageId].state.bubbles || [];
              const updatedBubbles = currentBubbles.map(b => {
                const translatedBubble = translatedPage.bubbles?.find(tb => tb.id === b.id);
                if (translatedBubble && translatedBubble.translatedText && translatedBubble.translatedText !== b.translatedText) {
                  totalBubblesTranslated++;
                  return { ...b, translatedText: translatedBubble.translatedText };
                }
                return b;
              });

              modifiedPageIds.add(pageId);
              newCache[pageId] = {
                ...newCache[pageId],
                dirty: true,
                state: {
                  ...newCache[pageId].state,
                  bubbles: updatedBubbles
                }
              };

              if (((draft.viewMode === 'webtoon' ? draft.activeHoverPageId : null) || draft.currentPageId) === pageId) {
                newGlobalBubbles = updatedBubbles;
                updateGlobal = true;
              }
            }
          });

          return {
            pagesCache: newCache,
            ...(updateGlobal ? { bubbles: newGlobalBubbles } : {})
          };
        });

        // 5. Save modified pages
        get().updatePipelineJob(jobId, {
          progress: 90,
          indeterminate: false,
          message: `Saving ${modifiedPageIds.size} modified pages...`,
        });

        let savedCount = 0;
        for (const pageId of modifiedPageIds) {
          savedCount++;
          get().updatePipelineJob(jobId, {
            message: `Saving page ${savedCount} / ${modifiedPageIds.size}...`,
            currentPage: pageId,
          });

          const cachedPage = get().pagesCache[pageId];
          if (!cachedPage || !cachedPage.dirty) continue;

          set((draft) => {
            if (draft.pagesCache[pageId]) draft.pagesCache[pageId].status = 'saving';
            return { pagesCache: draft.pagesCache };
          });

          // Write dirty state to IDB before sending
          const recoveryState = { ...cachedPage.state, currentFile: null };
          setRecoveryData(`ocr_recovery_${currentProjectId}_${pageId}`, recoveryState).catch(e => console.error(e));

          try {
            const saveRes = await authFetch(`/api/projects/${currentProjectId}/pages/${pageId}`, {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                version: cachedPage.state.version,
                bubbles: cachedPage.state.bubbles,
                camera: cachedPage.state.camera,
                uiState: cachedPage.state.uiState,
                pipeline: cachedPage.state.pipeline
              }),
              signal,
            });

            if (!saveRes.ok) {
              throw new Error('Save failed with status ' + saveRes.status);
            }
            const saveData = await saveRes.json();

            await deleteRecoveryData(`ocr_recovery_${currentProjectId}_${pageId}`);

            set((draft) => {
              if (draft.pagesCache[pageId]) {
                draft.pagesCache[pageId].dirty = false;
                draft.pagesCache[pageId].lastSavedAt = Date.now();
                draft.pagesCache[pageId].status = 'ready';
                if (saveData.version) {
                  draft.pagesCache[pageId].state.version = saveData.version;
                }
              }
              return { pagesCache: draft.pagesCache };
            });
          } catch (saveErr) {
            if (saveErr.name === 'AbortError') return;
            console.error('[Pipeline] Failed to save page during translation:', pageId, saveErr);
            set((draft) => {
              if (draft.pagesCache[pageId]) draft.pagesCache[pageId].status = 'error';
              return { pagesCache: draft.pagesCache };
            });
          }
        }
      }

      get().completePipelineJob(jobId, {
        pagesProcessed: chapterData.pages.length,
        bubblesProcessed: totalBubblesTranslated,
        duration: Date.now() - startedAt,
        output: null,
      });
      toast.success(`Chapter translation complete — ${totalBubblesTranslated} bubbles translated`);

    } catch (err) {
      if (err.name === 'AbortError') return; // Already handled by cancelPipelineJob
      console.error('[Translation Pipeline Error]', err);
      get().failPipelineJob(jobId, err.message || 'Translation failed');
      toast.error(err.message || 'Translation failed');
    }
  },

  runExportPipeline: async (options = { mode: 'current' }) => {
    const state = get();

    if (state.pipelineActiveJobId) {
      toast.error('Another pipeline is already running.');
      return;
    }

    const { currentProjectId, currentPageId, pagesCache } = state;

    if (!currentProjectId) {
      toast.error('No project loaded.');
      return;
    }

    const jobId = get().queuePipelineJob(PIPELINE_TYPES.EXPORT, options);
    get().startPipelineJob(jobId);
    const signal = get().getPipelineAbortSignal(jobId);
    const startedAt = Date.now();

    try {
      if (options.mode === 'current') {
        if (!currentPageId) throw new Error('No active page to export.');

        const onProgress = (percent, msg) => {
          get().updatePipelineJob(jobId, { progress: percent, message: msg });
        };

        onProgress(5, 'Starting single page export...');

        // Flush any pending (debounced) edits to disk first — the export engine reads
        // page.json directly from the filesystem, so an in-flight edit that hasn't been
        // auto-saved yet would otherwise be exported with stale bubble data (e.g. font).
        await get().savePage(currentPageId);

        const res = await authFetch(`/api/projects/${currentProjectId}/export-batch`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pageId: currentPageId }),
          signal,
        });

        if (!res.ok) {
          throw new Error('Export API error');
        }

        const data = await res.json();

        set((state) => {
          const newJobs = [...state.pipelineJobs];
          const jobIndex = newJobs.findIndex(j => j.id === jobId);
          if (jobIndex !== -1) {
            newJobs[jobIndex] = { ...newJobs[jobIndex], id: data.jobId };
          }
          return { pipelineJobs: newJobs, pipelineActiveJobId: data.jobId };
        });
      } else if (options.mode === 'project') {
        const onProgress = (percent, msg) => {
          get().updatePipelineJob(jobId, { progress: percent, message: msg });
        };

        onProgress(5, 'Starting batch export...');

        // Flush every dirty cached page to disk first, for the same reason as the
        // single-page path above — the export engine only ever reads page.json from disk.
        await Promise.all(Object.keys(get().pagesCache).map(id => get().savePage(id)));

        const res = await authFetch(`/api/projects/${currentProjectId}/export-batch`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal,
        });

        if (!res.ok) {
          throw new Error('Export API error');
        }

        const data = await res.json();

        // Wait, the backend returns jobId. We need to sync our local tracking with the backend job.
        // The store handles socket events in `socketClient.js` which dispatch `updatePipelineJob`
        // However, our local `jobId` might be different from the backend `data.jobId`.
        // We must link them or replace the local job ID with the backend one.

        // We can just update the local job ID to match the backend ID so socket events map correctly!
        set((state) => {
          const newJobs = [...state.pipelineJobs];
          const jobIndex = newJobs.findIndex(j => j.id === jobId);
          if (jobIndex >= 0) {
            newJobs[jobIndex] = { ...newJobs[jobIndex], id: data.jobId };
          }
          return { pipelineJobs: newJobs, pipelineActiveJobId: data.jobId };
        });

        // The backend job queue and socket client will handle the rest of the updates and completion.
      } else {
        throw new Error('Export mode not supported yet.');
      }
    } catch (err) {
      if (err.name === 'AbortError') return;
      console.error('[Export Pipeline Error]', err);
      get().failPipelineJob(jobId, err.message || 'Export failed');
      toast.error(err.message || 'Export failed');
    }
  }
}));

export default useStore;
if (typeof window !== 'undefined') {
  window.useStore = useStore;
  import('./auth/socketClient.js').then(m => window.getSocket = m.getSocket);
}
if (typeof window !== 'undefined') window.useStore = useStore;

let saveTimeout = null;
useStore.subscribe((state, prevState) => {
  if (!state.currentProjectId) return;

  if (
    state.bubbles !== prevState.bubbles ||
    state.cameraState !== prevState.cameraState ||
    state.selectedBubbleId !== prevState.selectedBubbleId ||
    state.isSidebarExpanded !== prevState.isSidebarExpanded ||
    state.isLeftSidebarExpanded !== prevState.isLeftSidebarExpanded ||
    state.projectMeta?.pipeline !== prevState.projectMeta?.pipeline
  ) {
    if (saveTimeout) clearTimeout(saveTimeout);
    saveTimeout = setTimeout(() => {
      state.savePage();
    }, 1000);
  }
});
