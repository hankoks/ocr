import React, { useState, useRef, useEffect } from 'react';
import useStore from '../../store.js';
import { authFetch, API_BASE } from '../../auth/authApi.js';
import { PIPELINE_TYPES } from '../../constants/pipelineConstants.js';

export default function FloatingToolbar() {
  const { 
    useLegacyEngine, 
    legacyActions, 
    runOcrPipeline, 
    runTranslationPipeline, 
    runExportPipeline,
    setCurrentFile,
    isSaving,
    viewMode,
    setViewMode,
    brushMode,
    setBrushMode,
    sfxSelectMode,
    toggleSfxSelectMode,
  } = useStore();

  // Granular pipeline selector — only re-renders when activeJobId changes
  const activeJobId = useStore(s => s.pipelineActiveJobId);
  const activeJobType = useStore(s => {
    if (!s.pipelineActiveJobId) return null;
    return s.pipelineJobs.find(j => j.id === s.pipelineActiveJobId)?.type || null;
  });

  const isPipelineRunning = activeJobId !== null;
  const isOcrRunning = activeJobType === PIPELINE_TYPES.OCR;
  const isTranslating = activeJobType === PIPELINE_TYPES.TRANSLATION;

  const [translationSuccess, setTranslationSuccess] = useState(false);
  const [showOcrMenu, setShowOcrMenu] = useState(false);
  const [showTranslateMenu, setShowTranslateMenu] = useState(false);
  const [showExportMenu, setShowExportMenu] = useState(false);
  
  const ocrMenuRef = useRef(null);
  const translateMenuRef = useRef(null);
  const exportMenuRef = useRef(null);
  const cleanFileInputRef = useRef(null);

  // Close menus when clicking outside
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (ocrMenuRef.current && !ocrMenuRef.current.contains(e.target)) setShowOcrMenu(false);
      if (translateMenuRef.current && !translateMenuRef.current.contains(e.target)) setShowTranslateMenu(false);
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target)) setShowExportMenu(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleRunOcr = (scope = 'page') => {
    console.log(`[FloatingToolbar] handleRunOcr called with scope: ${scope}`);
    setShowOcrMenu(false);
    
    // If user explicitly requests batch (project scope), bypass legacy engine
    // Also bypass legacy engine if we are in Webtoon mode, as legacy is strictly for single page
    if (useLegacyEngine && scope === 'page' && viewMode === 'single') {
      console.log(`[FloatingToolbar] Routing to legacyActions.runOcr (Single Page)`);
      if (legacyActions.runOcr) legacyActions.runOcr();
    } else {
      console.log(`[FloatingToolbar] Routing to runOcrPipeline({ scope: '${scope}' })`);
      runOcrPipeline({ scope });
    }
  };

  const handleTranslate = async (scope = 'project') => {
    setShowTranslateMenu(false);
    await runTranslationPipeline('grok', 'en', scope);
    setTranslationSuccess(true);
    setTimeout(() => setTranslationSuccess(false), 3000);
  };

  const handleExport = (scope = 'current') => {
    setShowExportMenu(false);
    runExportPipeline({ mode: scope });
  };

  const handleCleanClick = () => {
    if (cleanFileInputRef.current) {
      cleanFileInputRef.current.click();
    }
  };

  const handleCleanUpload = async (e) => {
    const file = e.target.files[0];
    if (file) {
      setCurrentFile(file);
      
      const state = useStore.getState();
      const targetPageId = state.getActivePageId();
      if (state.currentProjectId && targetPageId) {
        const formData = new FormData();
        formData.append('type', 'cleaned');
        formData.append('file', file);

        try {
          const uploadRes = await authFetch(`/api/projects/${state.currentProjectId}/pages/${targetPageId}/upload`, {
            method: 'POST',
            body: formData
          });
          if (!uploadRes.ok) throw new Error(`HTTP ${uploadRes.status}`);
          const { filename: savedName } = await uploadRes.json().catch(() => ({}));

          useStore.setState((draft) => {
            if (draft.pagesCache[targetPageId]) {
              const newCache = { ...draft.pagesCache };
              newCache[targetPageId] = {
                ...newCache[targetPageId],
                state: {
                  ...newCache[targetPageId].state,
                  currentFile: file,
                  cleanImage: savedName || newCache[targetPageId].state.cleanImage
                }
              };
              return { pagesCache: newCache };
            }
            return draft;
          });
        } catch (err) {
          console.error("Failed to upload cleaned image to backend", err);
        }
      }
    }
    // Reset the input value so the same file can be uploaded again if needed
    e.target.value = null;
  };

  const [isToriiCleaning, setIsToriiCleaning] = useState(false);

  const handleToriiClean = async () => {
    const state = useStore.getState();
    // Act on the page the user is actually looking at (see store.getActivePageId).
    const targetPageId = state.getActivePageId();
    if (!state.currentProjectId || !targetPageId) return;

    try {
      setIsToriiCleaning(true);
      let base64Image = null;
      
      // 1. FIRST PRIORITY: Grab image from the DOM using Canvas. 
      // This is 100% resilient to browser Blob storage and IndexedDB crashes.
      const imgElement = document.querySelector(`img[alt="Page ${targetPageId}"]`) || document.getElementById('image-preview');
      if (imgElement && imgElement.complete) {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = imgElement.naturalWidth;
          canvas.height = imgElement.naturalHeight;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(imgElement, 0, 0);
          base64Image = canvas.toDataURL('image/jpeg', 0.95);
        } catch (e) {
          console.warn("Canvas extraction failed:", e);
        }
      }
      
      // 2. FALLBACK: Read from Memory/IDB if DOM fails
      if (!base64Image) {
        let originalBlob = state.pagesCache[targetPageId]?.state?.currentFile || state.currentFile;
        
        if (!originalBlob) {
          const { getImage } = await import('../../db.js');
          originalBlob = await getImage(targetPageId, 'original');
        }
        
        if (originalBlob) {
          const { blobToDataUrl } = await import('../../db.js');
          base64Image = await blobToDataUrl(originalBlob);
        }
      }
      
      if (!base64Image) throw new Error("Could not extract image data to send to Torii.");

      // Send just the image — Torii /api/v2/upload auto-detects and cleans all text
      const response = await authFetch('/api/torii/auto-clean', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image: base64Image })
      });

      if (!response.ok) {
        throw new Error("Failed to get cleaned image from Torii");
      }

      const data = await response.json();
      if (data.inpainted) {
        // Convert Base64 response back to Blob
        const fetchRes = await fetch(data.inpainted);
        const cleanedBlob = await fetchRes.blob();
        const file = new File([cleanedBlob], "torii_cleaned.png", { type: "image/png" });
        setCurrentFile(file);

        // Save it using the same upload endpoint as manual replacement
        const formData = new FormData();
        formData.append('type', 'cleaned');
        formData.append('file', file);

        const uploadRes = await authFetch(`/api/projects/${state.currentProjectId}/pages/${targetPageId}/upload`, {
          method: 'POST',
          body: formData
        });
        if (!uploadRes.ok) throw new Error(`Failed to save cleaned image (HTTP ${uploadRes.status}).`);
        const { filename: savedName } = await uploadRes.json().catch(() => ({}));

        useStore.setState((draft) => {
          if (draft.pagesCache[targetPageId]) {
            const newCache = { ...draft.pagesCache };
            newCache[targetPageId] = {
              ...newCache[targetPageId],
              state: {
                ...newCache[targetPageId].state,
                currentFile: file,
                cleanImage: savedName || newCache[targetPageId].state.cleanImage
              }
            };
            return { pagesCache: newCache };
          }
          return draft;
        });
      }
    } catch (err) {
      console.error("Torii clean failed", err);
      alert("Torii cleaning failed: " + err.message);
    } finally {
      setIsToriiCleaning(false);
    }
  };

  const handleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(err => console.error(err));
    } else {
      document.exitFullscreen();
    }
  };

  return (
    <div style={{
      position: 'absolute',
      top: '16px',
      left: '50%',
      transform: 'translateX(-50%)',
      display: 'flex',
      gap: '8px',
      background: 'rgba(20, 20, 25, 0.9)',
      border: '1px solid #444',
      padding: '8px',
      borderRadius: '8px',
      boxShadow: '0 4px 12px rgba(0,0,0,0.5)',
      zIndex: 100
    }}>
      <div style={{ position: 'relative' }} ref={ocrMenuRef}>
        <div style={{ display: 'flex', alignItems: 'center' }}>
          <button 
            onClick={() => handleRunOcr('page')} 
            disabled={isPipelineRunning}
            className="btn-ghost" 
            style={{ padding: '8px 12px', fontWeight: 'bold', borderRadius: '8px 0 0 8px' }}
          >
            {isOcrRunning ? 'Detecting...' : '👁 OCR'}
          </button>
          <button 
            onClick={() => setShowOcrMenu(!showOcrMenu)}
            disabled={isPipelineRunning}
            className="btn-ghost"
            style={{ padding: '8px 8px', borderLeft: '1px solid #444', borderRadius: '0 8px 8px 0' }}
          >
            ▾
          </button>
        </div>
        {showOcrMenu && (
          <div style={{ position: 'absolute', top: '100%', left: 0, marginTop: '8px', background: '#222', border: '1px solid #444', borderRadius: '8px', padding: '4px', minWidth: '150px', display: 'flex', flexDirection: 'column', gap: '2px', zIndex: 1000, boxShadow: '0 4px 12px rgba(0,0,0,0.5)' }}>
            <button className="btn-ghost" style={{ textAlign: 'left', padding: '8px' }} onClick={() => handleRunOcr('page')}>📄 Current Page</button>
            <button className="btn-ghost" style={{ textAlign: 'left', padding: '8px', color: '#7857ff' }} onClick={() => handleRunOcr('project')}>📑 All Pages (Batch)</button>
          </div>
        )}
      </div>

      <div style={{ position: 'relative' }} ref={translateMenuRef}>
        <div style={{ display: 'flex', alignItems: 'center' }}>
          <button 
            onClick={() => handleTranslate('project')} 
            disabled={isPipelineRunning}
            className="btn-ghost" 
            style={{ 
              padding: '8px 12px', 
              fontWeight: 'bold', 
              color: translationSuccess ? '#00d4aa' : '#7857ff',
              transition: 'all 0.3s ease',
              borderRadius: '8px 0 0 8px'
            }}
          >
            {isTranslating ? 'Translating...' : (translationSuccess ? '✓ Translated' : 'A文 Translate')}
          </button>
          <button 
            onClick={() => setShowTranslateMenu(!showTranslateMenu)}
            disabled={isPipelineRunning}
            className="btn-ghost"
            style={{ padding: '8px 8px', borderLeft: '1px solid #444', borderRadius: '0 8px 8px 0', color: '#7857ff' }}
          >
            ▾
          </button>
        </div>
        {showTranslateMenu && (
          <div style={{ position: 'absolute', top: '100%', left: 0, marginTop: '8px', background: '#222', border: '1px solid #444', borderRadius: '8px', padding: '4px', minWidth: '160px', display: 'flex', flexDirection: 'column', gap: '2px', zIndex: 1000, boxShadow: '0 4px 12px rgba(0,0,0,0.5)' }}>
            <button className="btn-ghost" style={{ textAlign: 'left', padding: '8px' }} onClick={() => handleTranslate('page')}>📄 Current Page</button>
            <button className="btn-ghost" style={{ textAlign: 'left', padding: '8px', color: '#7857ff' }} onClick={() => handleTranslate('project')}>📑 All Pages (Batch)</button>
          </div>
        )}
      </div>

      <div style={{ width: '1px', background: '#444', margin: '0 4px' }} />

      <button 
        onClick={handleCleanClick}
        className="btn-ghost" 
        style={{ padding: '8px 16px' }}
      >
        ✨ Replace Cleaned Image
      </button>
      <input 
        type="file" 
        accept="image/*" 
        ref={cleanFileInputRef} 
        style={{ display: 'none' }} 
        onChange={handleCleanUpload} 
      />

      <div style={{ width: '1px', background: '#444', margin: '0 4px' }} />

      <button 
        onClick={handleToriiClean}
        disabled={isToriiCleaning || isPipelineRunning}
        className="btn-ghost" 
        style={{ padding: '8px 16px', color: '#00d4aa' }}
      >
        {isToriiCleaning ? '✨ Cleaning...' : '✨ Clean with Torii'}
      </button>

      <button 
        onClick={() => setBrushMode(!brushMode)}
        disabled={isPipelineRunning}
        className="btn-ghost" 
        style={{ 
          padding: '8px 16px', 
          color: brushMode ? '#111' : '#ff6b6b',
          background: brushMode ? '#ff6b6b' : 'transparent',
          borderRadius: '6px',
          fontWeight: brushMode ? 'bold' : 'normal',
          transition: 'all 0.2s ease'
        }}
        title="Paint over areas to erase with AI inpainting"
      >
        {brushMode ? '🖌 Brush ON' : '🖌 Brush'}
      </button>

      <button
        onClick={toggleSfxSelectMode}
        disabled={isPipelineRunning}
        className="btn-ghost"
        style={{
          padding: '8px 16px',
          color:      sfxSelectMode ? '#111'    : '#ff6b2b',
          background: sfxSelectMode ? '#ff6b2b' : 'transparent',
          borderRadius: '6px',
          fontWeight: sfxSelectMode ? 'bold' : 'normal',
          transition: 'all 0.2s ease',
          border: sfxSelectMode ? 'none' : '1px solid rgba(255,107,43,0.4)',
        }}
        title="Select SFX regions to translate"
      >
        {sfxSelectMode ? '🔊 SFX ON' : '🔊 SFX'}
      </button>

      <div style={{ width: '1px', background: '#444', margin: '0 4px' }} />

      <div style={{ position: 'relative' }} ref={exportMenuRef}>
        <div style={{ display: 'flex', alignItems: 'center' }}>
          <button 
            onClick={() => handleExport('current')}
            disabled={isPipelineRunning}
            className="btn-ghost" 
            style={{ padding: '8px 12px', borderRadius: '8px 0 0 8px' }}
          >
            💾 Export
          </button>
          <button 
            onClick={() => setShowExportMenu(!showExportMenu)}
            disabled={isPipelineRunning}
            className="btn-ghost"
            style={{ padding: '8px 8px', borderLeft: '1px solid #444', borderRadius: '0 8px 8px 0' }}
          >
            ▾
          </button>
        </div>
        {showExportMenu && (
          <div style={{ position: 'absolute', top: '100%', left: 0, marginTop: '8px', background: '#222', border: '1px solid #444', borderRadius: '8px', padding: '4px', minWidth: '180px', display: 'flex', flexDirection: 'column', gap: '2px', zIndex: 1000, boxShadow: '0 4px 12px rgba(0,0,0,0.5)' }}>
            <button className="btn-ghost" style={{ textAlign: 'left', padding: '8px' }} onClick={() => handleExport('current')}>📄 Current Page</button>
            <button className="btn-ghost" style={{ textAlign: 'left', padding: '8px' }} onClick={() => handleExport('project')}>📦 Entire Project (ZIP)</button>
          </div>
        )}
      </div>

      <div style={{ width: '1px', background: '#444', margin: '0 4px' }} />

      <button 
        onClick={() => setViewMode(viewMode === 'single' ? 'webtoon' : 'single')}
        className="btn-ghost" 
        style={{ padding: '8px 16px', color: viewMode === 'webtoon' ? '#00d4aa' : '#fff' }}
        title="Toggle between Single Page and Webtoon (Continuous Scroll) Mode"
      >
        {viewMode === 'single' ? '📄 Single Page' : '📜 Webtoon Mode'}
      </button>

      <div style={{ width: '1px', background: '#444', margin: '0 4px' }} />

      <div style={{ 
        display: 'flex', alignItems: 'center', padding: '0 16px', fontSize: '12px', 
        color: isSaving ? '#aaa' : '#00d4aa', fontWeight: 'bold' 
      }}>
        {isSaving ? 'Saving...' : 'Saved ✓'}
      </div>

      <button 
        onClick={handleFullscreen}
        className="btn-ghost" 
        style={{ padding: '8px 16px' }}
      >
        ⛶ Fullscreen
      </button>
    </div>
  );
}
