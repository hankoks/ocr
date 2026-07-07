import { create } from 'zustand';
import { authFetch, API_BASE } from './auth/authApi.js';
import { getSocket } from './auth/socketClient.js';
import { OcrService } from './services/OcrService.js';
import { TranslationService } from './services/TranslationService.js';
import { ExportService } from './services/ExportService.js';
import toast from 'react-hot-toast';
import { setRecoveryData, getRecoveryData, deleteRecoveryData } from './utils/idb.js';
import { PIPELINE_TYPES, PIPELINE_STATUS, PIPELINE_EVENTS, PIPELINE_HISTORY_LIMIT, PIPELINE_TYPE_LABELS } from './constants/pipelineConstants.js';

// --- Pipeline Manager Infrastructure (module-level, not serialized) ---
export const pipelineEvents = new EventTarget();
const _abortControllers = new Map();
const _debounceTimers = new Map();
export const clientId = crypto.randomUUID();
export const processedEvents = new Set();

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
      eventId: crypto.randomUUID(),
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
      fontFamily: "CCMightyMouth", fontStyle: 'normal', fontWeight: 'normal', textDecoration: 'none', fontSize: null, autoFitText: true, textAlign: 'center', verticalAlign: 'center', lineHeight: 1.1, letterSpacing: 0, color: '#000000', strokeColor: '#ffffff', strokeWidth: 0.5, opacity: 1, rotation: 0, paddingTop: 4, paddingRight: 4, paddingBottom: 4, paddingLeft: 4
    },
    thought: {
      fontFamily: "CCMightyMouth", fontStyle: 'italic', fontWeight: 'normal', textDecoration: 'none', fontSize: null, autoFitText: true, textAlign: 'center', verticalAlign: 'center', lineHeight: 1.1, letterSpacing: 0, color: '#000000', strokeColor: '#ffffff', strokeWidth: 0.5, opacity: 1, rotation: 0, paddingTop: 4, paddingRight: 4, paddingBottom: 4, paddingLeft: 4
    },
    sfx: {
      fontFamily: "ZapRaygun", fontStyle: 'italic', fontWeight: 'bold', textDecoration: 'none', fontSize: null, autoFitText: true, textAlign: 'center', verticalAlign: 'center', lineHeight: 1.1, letterSpacing: 0, color: '#ff0000', strokeColor: '#ffffff', strokeWidth: 1.5, opacity: 1, rotation: 0, paddingTop: 4, paddingRight: 4, paddingBottom: 4, paddingLeft: 4
    },
    narration: {
      fontFamily: "DomCasualBT", fontStyle: 'normal', fontWeight: 'normal', textDecoration: 'none', fontSize: null, autoFitText: true, textAlign: 'left', verticalAlign: 'center', lineHeight: 1.1, letterSpacing: 0, color: '#000000', strokeColor: '#ffffff', strokeWidth: 0.2, opacity: 1, rotation: 0, paddingTop: 4, paddingRight: 4, paddingBottom: 4, paddingLeft: 4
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
    
    // If already cached, just swap state if in single mode
    if (state.pagesCache[pageId]) {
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
      
      let currentFileBlob = null;
      if (data.originalImage) {
        const imgRes = await authFetch(`/api/projects/${projectId}/pages/${pageId}/file/${data.originalImage}`);
        if (imgRes.ok) {
          currentFileBlob = await imgRes.blob();
          currentFileBlob.name = data.originalImage;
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
        const updates = {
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
    const targetPageId = get().activeHoverPageId || get().currentPageId;
    if (targetPageId) get().undoPage(targetPageId);
  },
  redo: () => {
    const targetPageId = get().activeHoverPageId || get().currentPageId;
    if (targetPageId) get().redoPage(targetPageId);
  },

  // State Updates
  setBubbles: (bubbles) => {
    const targetPageId = get().activeHoverPageId || get().currentPageId;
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
    const isActive = (state.activeHoverPageId || state.currentPageId) === pageId;
    
    return {
      pagesCache: newPagesCache,
      ...(isActive ? { bubbles: newBubbles, pastBubbles: newPast, futureBubbles: newFuture } : {})
    };
  },

  addPageBubble: (pageId, bubble, skipSocketSync = false) => set((state) => {
    if (!skipSocketSync && state.currentProjectId) {
      const socket = getSocket();
      if (socket.connected) {
        socket.emit('bubble:created', { projectId: state.currentProjectId, pageId, bubble, eventId: crypto.randomUUID(), clientId });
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
        socket.emit('bubble:deleted', { projectId: state.currentProjectId, pageId, bubbleId: id, eventId: crypto.randomUUID(), clientId });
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
    const targetPageId = get().activeHoverPageId || get().currentPageId;
    if (targetPageId) get().updatePageBubble(targetPageId, id, updates, skipSocketSync);
  },
  removeBubble: (id, skipSocketSync = false) => {
    const targetPageId = get().activeHoverPageId || get().currentPageId;
    if (targetPageId) get().removePageBubble(targetPageId, id, skipSocketSync);
    // Unselect bubble if removed
    if (String(get().selectedBubbleId) === String(id)) {
      set({ selectedBubbleId: null });
    }
  },
  addBubble: (bubble, skipSocketSync = false) => {
    const targetPageId = get().activeHoverPageId || get().currentPageId;
    if (targetPageId) get().addPageBubble(targetPageId, bubble, skipSocketSync);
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
  sfxPresets: [], // array of { name, style }
  addSfxPreset: (preset) => set((state) => ({ sfxPresets: [...state.sfxPresets, preset] })),
  removeSfxPreset: (name) => set((state) => ({ sfxPresets: state.sfxPresets.filter(p => p.name !== name) })),

  // --- Pipeline Manager ---
  // Jobs are immutable: updates produce new array entries, never mutate existing objects.
  // History persisted to localStorage (metadata only — no images, OCR data, translations).
  pipelineJobs: (() => { try { return JSON.parse(localStorage.getItem('pipelineJobHistory') || '[]'); } catch { return []; } })(),
  pipelineActiveJobId: null,

  queuePipelineJob: (type, meta = {}) => {
    const jobId = crypto.randomUUID();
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
  useLegacyEngine: true, // Default to true until parity verified
  setUseLegacyEngine: (useLegacy) => set({ useLegacyEngine: useLegacy }),

  // --- Detector Engine Selector ---
  // 'legacy_stable' = main.js Grok/Torii flow (default, proven working)
  // 'qwen_experimental' = Qwen 72B single-pass grid detection
  // 'rtdetr_experimental' = RT-DETR ONNX local model
  // 'hybrid_experimental' = RT-DETR detection + Qwen OCR
  detectorEngine: 'legacy_stable',
  setDetectorEngine: (engine) => set({ detectorEngine: engine }),

  runOcrPipeline: async () => {
    const { currentFile, ocrConfig } = get();

    if (!currentFile) {
      toast.error('No image uploaded.');
      return;
    }

    if (get().pipelineActiveJobId) {
      toast.error('Another pipeline is already running.');
      return;
    }

    const jobId = get().queuePipelineJob(PIPELINE_TYPES.OCR, { source: ocrConfig.source });
    get().startPipelineJob(jobId);
    const signal = get().getPipelineAbortSignal(jobId);
    const startedAt = Date.now();

    get().updatePipelineJob(jobId, { progress: 10, message: 'Uploading image...', indeterminate: false });

    const onProgress = (percent, statusText) => {
      get().updatePipelineJob(jobId, { progress: percent, message: statusText || 'Detecting regions...' });
    };

    try {
      let result;
      if (ocrConfig.source === 'grok') {
        result = await OcrService.runGrokOCR(currentFile, onProgress, signal);
      } else if (ocrConfig.source === 'torii') {
        result = await OcrService.runToriiOCR(currentFile, onProgress, signal);
      } else {
        throw new Error('Local OCR not yet migrated. Please use Grok or Torii.');
      }

      get().setBubbles(result.bubbles);
      get().completePipelineJob(jobId, {
        pagesProcessed: 1,
        bubblesProcessed: result.bubbles.length,
        duration: Date.now() - startedAt,
        output: null,
      });
      toast.success(`OCR completed — ${result.bubbles.length} regions detected`);

    } catch (err) {
      if (err.name === 'AbortError') return; // Already handled by cancelPipelineJob
      console.error('[OCR Pipeline Error]', err);
      get().failPipelineJob(jobId, err.message || 'OCR failed');
      toast.error(err.message || 'OCR failed');
    }
  },

  runTranslationPipeline: async (engine, targetLang = 'en') => {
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

    const jobId = get().queuePipelineJob(PIPELINE_TYPES.TRANSLATION, { engine, targetLang });
    get().startPipelineJob(jobId);
    const signal = get().getPipelineAbortSignal(jobId);
    const startedAt = Date.now();
    const totalPages = projectMeta.pages.length;

    try {
      // 1. Ensure all pages are in pagesCache
      for (let i = 0; i < totalPages; i++) {
        const pageId = projectMeta.pages[i];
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
        pages: projectMeta.pages.map(pageId => {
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

          parsedResult.pages.forEach(translatedPage => {
            const pageId = translatedPage.pageId;
            if (newCache[pageId] && newCache[pageId].state) {
              let pageModified = false;
              const updatedBubbles = newCache[pageId].state.bubbles.map(b => {
                const translatedBubble = translatedPage.bubbles?.find(tb => tb.id === b.id);
                if (translatedBubble && translatedBubble.translatedText && translatedBubble.translatedText !== b.translatedText) {
                  pageModified = true;
                  totalBubblesTranslated++;
                  return { ...b, translatedText: translatedBubble.translatedText };
                }
                return b;
              });

              if (pageModified) {
                modifiedPageIds.add(pageId);
                newCache[pageId] = {
                  ...newCache[pageId],
                  dirty: true,
                  state: {
                    ...newCache[pageId].state,
                    bubbles: updatedBubbles
                  }
                };
              }
            }
          });

          // Also update active bubbles if the translated page is the current one
          const newActiveBubbles = newCache[draft.currentPageId]?.state?.bubbles || draft.bubbles;
          return { pagesCache: newCache, bubbles: newActiveBubbles };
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

        // Get fresh active page data
        const pageData = pagesCache[currentPageId]?.state;
        if (!pageData) throw new Error('Active page data not found.');
        
        const fileToExport = pageData.currentFile;
        if (!fileToExport) throw new Error('No image file found for the active page.');

        const onProgress = (percent, msg) => {
          get().updatePipelineJob(jobId, { progress: percent, message: msg });
        };

        await ExportService.exportSinglePage(fileToExport, state.bubbles, onProgress, signal);

        get().completePipelineJob(jobId, {
          pagesProcessed: 1,
          duration: Date.now() - startedAt,
        });
        toast.success('Export completed successfully!');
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
