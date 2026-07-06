import React from 'react';
import useStore from '../../store.js';
import { PIPELINE_TYPES } from '../../constants/pipelineConstants.js';

export default function OCRControls() {
  const { ocrConfig, setOcrConfig, currentFile, useLegacyEngine, legacyActions, runOcrPipeline } = useStore();
  
  // Granular pipeline selector
  const isPipelineRunning = useStore(s => s.pipelineActiveJobId !== null);
  const isOcrRunning = useStore(s => {
    if (!s.pipelineActiveJobId) return false;
    return s.pipelineJobs.find(j => j.id === s.pipelineActiveJobId)?.type === PIPELINE_TYPES.OCR;
  });

  const handleRunOcr = () => {
    if (useLegacyEngine) {
      if (legacyActions.runOcr) legacyActions.runOcr();
    } else {
      runOcrPipeline();
    }
  };

  const handleSourceChange = (e) => {
    setOcrConfig({ source: e.target.value });
    if (useLegacyEngine && legacyActions.setOcrSource) {
      legacyActions.setOcrSource(e.target.value);
    }
  };

  return (
    <div className="panel-card step-card active">
      <div className="panel-card-header step-header">
        <div className="step-title-group">
          <span className="step-number">1</span>
          <span className="step-title-text">Detect & OCR</span>
        </div>
      </div>
      
      <div className="step-body" style={{ paddingTop: '10px' }}>
        <div className="engine-select-wrapper" style={{ marginBottom: '16px' }}>
          <label className="selector-label">OCR Engine</label>
          <select 
            className="engine-select"
            value={ocrConfig.source}
            onChange={handleSourceChange}
          >
            <option value="grok">Grok Vision (Cloud - Recommended)</option>
            <option value="torii">Torii (Cloud - Manga Specific)</option>
            <option value="local_llama3.2_vision">Ollama Llama 3.2 Vision (Local)</option>
            <option value="local_tesseract">Tesseract (Local - Fallback)</option>
          </select>
        </div>

        <button 
          onClick={handleRunOcr} 
          className="btn-primary" 
          style={{ width: '100%', marginBottom: '16px' }}
          disabled={!currentFile || isPipelineRunning}
        >
          {isOcrRunning ? (
            <>
              <span className="spinner"></span>
              <span>Running OCR...</span>
            </>
          ) : (
            <>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/>
                <path d="M10 17l5-5-5-5"/>
                <path d="M13.8 12H3"/>
              </svg>
              <span>Run OCR</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
}
