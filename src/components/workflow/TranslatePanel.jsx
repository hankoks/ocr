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

  const handleTranslate = (scope = 'project') => {
    if (useLegacyEngine) {
      if (legacyActions.runTranslation) {
        legacyActions.runTranslation();
      } else {
        console.warn("Legacy runTranslation action not bound to React store yet.");
      }
    } else {
      runTranslationPipeline(engineSelectRef.current.value, 'en', scope);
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

        <div style={{ display: 'flex', gap: '8px', marginBottom: '16px' }}>
          <button 
            onClick={() => handleTranslate('page')} 
            className="btn-translate" 
            disabled={(!useStore.getState().currentPageId) || isPipelineRunning}
            style={{ flex: 1 }}
          >
            {isTranslating ? (
              <>
                <span className="spinner"></span>
                <span>Translating...</span>
              </>
            ) : (
              <>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M5 8l6 6"/>
                  <path d="M4 14l6-6 2-3"/>
                  <path d="M2 5h12"/>
                  <path d="M7 2h1"/>
                </svg>
                <span>Current Page</span>
              </>
            )}
          </button>

          <button 
            onClick={() => handleTranslate('project')} 
            className="btn-translate" 
            disabled={isPipelineRunning}
            style={{ flex: 1, background: 'var(--accent-secondary)', borderColor: 'var(--accent-secondary)' }}
            title="Translate all pages via LLM batching"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="3" y="3" width="18" height="18" rx="2" ry="2"/>
              <line x1="3" y1="9" x2="21" y2="9"/>
              <line x1="9" y1="21" x2="9" y2="9"/>
            </svg>
            <span>All Pages</span>
          </button>
        </div>

      </div>
    </div>
  );
}
