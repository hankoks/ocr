import React from 'react';
import useStore from '../../store.js';

export default function TranslatePanel() {
  const { legacyActions, useLegacyEngine, runTranslationPipeline } = useStore();
  
  // Granular pipeline selector
  const isPipelineRunning = useStore(s => s.pipelineActiveJobId !== null);
  const isTranslating = useStore(s => {
    if (!s.pipelineActiveJobId) return false;
    return s.pipelineJobs.find(j => j.id === s.pipelineActiveJobId)?.type === 'translation';
  });

  const engineSelectRef = React.useRef(null);

  const handleTranslate = () => {
    if (useLegacyEngine) {
      if (legacyActions.runTranslation) {
        legacyActions.runTranslation();
      } else {
        console.warn("Legacy runTranslation action not bound to React store yet.");
      }
    } else {
      runTranslationPipeline(engineSelectRef.current.value);
    }
  };

  return (
    <div className="panel-card step-card active">
      <div className="panel-card-header step-header">
        <div className="step-title-group">
          <span className="step-number">3</span>
          <span className="step-title-text">Translate (React)</span>
        </div>
      </div>
      <div className="step-body" style={{ paddingTop: '10px' }}>
        
        <div className="engine-select-wrapper" style={{ marginBottom: '16px' }}>
          <label className="selector-label">Translation Engine</label>
          <select 
            className="engine-select" 
            id="translate-engine-react" 
            defaultValue="grok"
            ref={engineSelectRef}
            onChange={(e) => {
              if (useLegacyEngine) {
                legacyActions.setTranslateEngine?.(e.target.value);
              }
            }}
          >
            <option value="torii">Torii AI Translation (Auto-clean)</option>
            <option value="grok">Grok (xAI) - Contextual</option>
            <option value="openrouter">OpenRouter - Multi-Model</option>
            <option value="ollama">Ollama - Local LLM</option>
          </select>
        </div>

        <button 
          onClick={handleTranslate} 
          className="btn-translate" 
          disabled={isPipelineRunning}
          style={{ width: '100%', marginBottom: '16px' }}
        >
          {isTranslating ? (
            <>
              <span className="spinner"></span>
              <span>Translating...</span>
            </>
          ) : (
            <>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M5 8l6 6"/>
                <path d="M4 14l6-6 2-3"/>
                <path d="M2 5h12"/>
                <path d="M7 2h1"/>
                <path d="M22 22l-5-10-5 10"/>
                <path d="M14 18h6"/>
              </svg>
              <span>Run Translation</span>
            </>
          )}
        </button>

      </div>
    </div>
  );
}
