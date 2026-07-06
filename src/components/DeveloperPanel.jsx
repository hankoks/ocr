import React from 'react';
import useStore from '../store.js';

const DETECTOR_ENGINES = [
  { value: 'legacy_stable', label: '🟢 Legacy Stable (main.js)', desc: 'Production-ready Grok/Torii pipeline' },
  { value: 'qwen_experimental', label: '🟡 Qwen Detection (Experimental)', desc: 'Qwen 72B single-pass grid detection' },
  { value: 'rtdetr_experimental', label: '🟡 RT-DETR (Experimental)', desc: 'Local ONNX comic-text-bubble-detector' },
  { value: 'hybrid_experimental', label: '🟡 Hybrid (Experimental)', desc: 'RT-DETR detection + Qwen OCR' }
];

export default function DeveloperPanel() {
  const { 
    pipelineStatus, 
    pipelineProgress,
    bubbles
  } = useStore();

  return (
    <div style={{
      background: 'rgba(20, 20, 30, 0.95)',
      border: '1px solid #444',
      borderRadius: '8px',
      padding: '16px',
      marginTop: '16px',
      fontFamily: 'monospace',
      fontSize: '12px',
      color: '#0f0'
    }}>
      <h3 style={{ margin: '0 0 12px 0', color: '#fff', fontSize: '14px', textTransform: 'uppercase' }}>
        🛠 Developer Mode
      </h3>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
        <div>
          <span style={{ color: '#aaa' }}>Engine: </span>
          <strong style={{ color: '#00ff88' }}>
            Legacy Stable (main.js)
          </strong>
        </div>
        <div>
          <span style={{ color: '#aaa' }}>Pipeline: </span>
          {pipelineStatus} ({pipelineProgress}%)
        </div>
        <div>
          <span style={{ color: '#aaa' }}>Bubbles in Memory: </span>
          {bubbles.length}
        </div>
        <div>
          <span style={{ color: '#aaa' }}>React State: </span>
          Synced
        </div>
      </div>
      
      <div style={{ marginTop: '12px', borderTop: '1px dashed #444', paddingTop: '12px' }}>
        <span style={{ color: '#aaa' }}>Execution Logs:</span>
        <div style={{ 
          background: '#000', 
          padding: '8px', 
          marginTop: '8px', 
          borderRadius: '4px',
          height: '60px',
          overflowY: 'auto'
        }}>
          {pipelineStatus === 'idle' && '> Waiting for input...'}
          {pipelineStatus !== 'idle' && `> Transitioned to ${pipelineStatus} at ${pipelineProgress}%`}
          {pipelineStatus === 'completed' && <br />}
          {pipelineStatus === 'completed' && '> Pipeline execution finished successfully.'}
          {pipelineStatus === 'error' && <br />}
          {pipelineStatus === 'error' && '> Pipeline execution FAILED.'}
        </div>
      </div>
    </div>
  );
}
