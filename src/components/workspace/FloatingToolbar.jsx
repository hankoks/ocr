import React from 'react';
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
    setViewMode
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

  const [translationSuccess, setTranslationSuccess] = React.useState(false);
  const cleanFileInputRef = React.useRef(null);

  const handleRunOcr = () => {
    if (useLegacyEngine) {
      if (legacyActions.runOcr) legacyActions.runOcr();
    } else {
      runOcrPipeline();
    }
  };

  const handleTranslate = async () => {
    console.log("[TRACE] handleTranslate called");
    console.log("[TRACE] Bypassing legacy engine check for translation, routing to runTranslationPipeline('grok')");
    
    await runTranslationPipeline('grok');
    setTranslationSuccess(true);
    setTimeout(() => setTranslationSuccess(false), 3000);
  };

  const handleExport = () => {
    runExportPipeline({ mode: 'current' });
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
      if (state.currentProjectId && state.currentPageId) {
        const formData = new FormData();
        formData.append('file', file);
        formData.append('type', 'cleaned');
        
        try {
          await authFetch(`/api/projects/${state.currentProjectId}/pages/${state.currentPageId}/upload`, {
            method: 'POST',
            body: formData
          });
        } catch (err) {
          console.error("Failed to upload cleaned image to backend", err);
        }
      }
    }
    // Reset the input value so the same file can be uploaded again if needed
    e.target.value = null;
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
      <button 
        onClick={handleRunOcr} 
        disabled={isPipelineRunning}
        className="btn-ghost" 
        style={{ padding: '8px 16px', fontWeight: 'bold' }}
      >
        {isOcrRunning ? 'Detecting...' : '👁 OCR'}
      </button>

      <button 
        onClick={handleTranslate} 
        disabled={isPipelineRunning}
        className="btn-ghost" 
        style={{ 
          padding: '8px 16px', 
          fontWeight: 'bold', 
          color: translationSuccess ? '#00d4aa' : '#7857ff',
          transition: 'all 0.3s ease'
        }}
      >
        {isTranslating ? 'Translating...' : (translationSuccess ? '✓ Translated' : 'A文 Translate')}
      </button>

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

      <button 
        onClick={handleExport}
        disabled={isPipelineRunning}
        className="btn-ghost" 
        style={{ padding: '8px 16px' }}
      >
        💾 Export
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
