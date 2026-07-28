import React, { useEffect, useState, useRef } from 'react';
import useStore from '../../store.js';
import { PIPELINE_STATUS, PIPELINE_TYPE_LABELS, PIPELINE_TYPE_ICONS } from '../../constants/pipelineConstants.js';

/**
 * PipelineStatusBar — Unified pipeline status display.
 * 
 * Replaces the old ProgressTracker. Shows:
 * - Running job: icon + message + progress bar (determinate or indeterminate) + elapsed timer + Cancel button
 * - Completed job: green success banner, auto-hides after 3s
 * - Failed job: red error banner + Retry button
 * - Cancelled job: grey banner, auto-hides after 2s
 * - Multi-page progress: "Page X / Y" when currentPage is set
 * 
 * Uses granular Zustand selectors to avoid re-rendering the entire app on progress ticks.
 */
export default function PipelineStatusBar() {
  // Granular selectors — only re-render when these specific slices change
  const activeJobId = useStore(s => s.pipelineActiveJobId);
  const jobs = useStore(s => s.pipelineJobs);
  const cancelPipelineJob = useStore(s => s.cancelPipelineJob);
  const retryPipelineJob = useStore(s => s.retryPipelineJob);
  const clearPipelineHistory = useStore(s => s.clearPipelineHistory);

  const [elapsed, setElapsed] = useState('0:00');
  const [showCompleted, setShowCompleted] = useState(null); // jobId of recently completed job to show
  const [showCancelled, setShowCancelled] = useState(null);
  const hideTimerRef = useRef(null);

  // Derive the active job
  const activeJob = activeJobId ? jobs.find(j => j.id === activeJobId) : null;

  // Find the most recent terminal job (for showing completion/failure/cancellation)
  const lastTerminalJob = !activeJob
    ? [...jobs].reverse().find(j => 
        j.status === PIPELINE_STATUS.COMPLETED || 
        j.status === PIPELINE_STATUS.FAILED || 
        j.status === PIPELINE_STATUS.CANCELLED
      )
    : null;

  // Elapsed timer for active job
  useEffect(() => {
    let interval;
    if (activeJob?.startedAt) {
      interval = setInterval(() => {
        const diff = Math.floor((Date.now() - activeJob.startedAt) / 1000);
        const mins = Math.floor(diff / 60);
        const secs = (diff % 60).toString().padStart(2, '0');
        setElapsed(`${mins}:${secs}`);
      }, 1000);
    } else {
      setElapsed('0:00');
    }
    return () => clearInterval(interval);
  }, [activeJob?.startedAt, activeJob?.id]);

  // Auto-hide completed/cancelled banners
  useEffect(() => {
    if (lastTerminalJob?.status === PIPELINE_STATUS.COMPLETED && !activeJob) {
      setShowCompleted(lastTerminalJob.id);
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
      // Auto-hide unless it has a download URL
      if (!lastTerminalJob.result?.url) {
        hideTimerRef.current = setTimeout(() => setShowCompleted(null), 3000);
      }
    }
    if (lastTerminalJob?.status === PIPELINE_STATUS.CANCELLED && !activeJob) {
      setShowCancelled(lastTerminalJob.id);
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
      hideTimerRef.current = setTimeout(() => setShowCancelled(null), 2000);
    }
    return () => { if (hideTimerRef.current) clearTimeout(hideTimerRef.current); };
  }, [lastTerminalJob?.id, lastTerminalJob?.status, activeJob]);

  // --- RENDER: Active Job ---
  if (activeJob) {
    const icon = PIPELINE_TYPE_ICONS[activeJob.type] || '⚙';
    const label = PIPELINE_TYPE_LABELS[activeJob.type] || activeJob.type;
    const progress = activeJob.progress;
    const isIndeterminate = activeJob.indeterminate || progress === null;

    return (
      <div style={styles.container}>
        <div style={styles.header}>
          <div style={styles.titleRow}>
            <span style={styles.icon}>{icon}</span>
            <span style={styles.label}>{label}</span>
            <span style={styles.elapsed}>{elapsed}</span>
          </div>
          <button onClick={() => cancelPipelineJob(activeJob.id)} style={styles.cancelBtn} title="Cancel">
            ✕
          </button>
        </div>

        <div style={styles.message}>{activeJob.message}</div>

        {/* Progress bar */}
        <div style={styles.progressTrack}>
          {isIndeterminate ? (
            <div style={styles.progressIndeterminate} />
          ) : (
            <div style={{ ...styles.progressFill, width: `${progress}%` }} />
          )}
        </div>

        {progress !== null && !isIndeterminate && (
          <div style={styles.progressText}>{Math.round(progress)}%</div>
        )}
      </div>
    );
  }

  // --- RENDER: Completed (auto-hide after 3s) ---
  if (showCompleted && lastTerminalJob?.id === showCompleted && lastTerminalJob?.status === PIPELINE_STATUS.COMPLETED) {
    const icon = PIPELINE_TYPE_ICONS[lastTerminalJob.type] || '⚙';
    const duration = lastTerminalJob.result?.duration 
      ? `${(lastTerminalJob.result.duration / 1000).toFixed(1)}s`
      : '';
    const pages = lastTerminalJob.result?.pagesProcessed;
    const bubbles = lastTerminalJob.result?.bubblesProcessed;

    return (
      <div style={{ ...styles.container, borderColor: 'rgba(0, 212, 170, 0.3)' }}>
        <div style={styles.header}>
          <div style={styles.titleRow}>
            <span style={styles.icon}>{icon}</span>
            <span style={{ ...styles.label, color: '#00d4aa' }}>✓ Completed</span>
            {duration && <span style={styles.elapsed}>{duration}</span>}
          </div>
        </div>
        {(pages || bubbles) && (
          <div style={{ ...styles.message, color: '#00d4aa' }}>
            {pages && `${pages} page${pages > 1 ? 's' : ''}`}
            {pages && bubbles && ' · '}
            {bubbles && `${bubbles} bubble${bubbles > 1 ? 's' : ''}`}
          </div>
        )}
        <div style={{ ...styles.progressTrack }}>
          <div style={{ ...styles.progressFill, width: '100%', background: '#00d4aa' }} />
        </div>
        {lastTerminalJob.result?.url && (
          <div style={{ marginTop: '12px', display: 'flex', justifyContent: 'flex-end' }}>
            <a 
              href={lastTerminalJob.result.url} 
              target="_blank"
              download
              style={{
                display: 'inline-block',
                background: '#00d4aa',
                color: '#000',
                padding: '6px 12px',
                borderRadius: '6px',
                textDecoration: 'none',
                fontWeight: 'bold',
                fontSize: '0.85rem'
              }}
            >
              📥 Download ZIP
            </a>
          </div>
        )}
      </div>
    );
  }

  // --- RENDER: Failed ---
  if (lastTerminalJob?.status === PIPELINE_STATUS.FAILED && !activeJob) {
    const icon = PIPELINE_TYPE_ICONS[lastTerminalJob.type] || '⚙';

    return (
      <div style={{ ...styles.container, borderColor: 'rgba(255, 85, 85, 0.3)' }}>
        <div style={styles.header}>
          <div style={styles.titleRow}>
            <span style={styles.icon}>{icon}</span>
            <span style={{ ...styles.label, color: '#ff5555' }}>✕ Failed</span>
          </div>
          <button onClick={() => retryPipelineJob(lastTerminalJob.id)} style={styles.retryBtn}>
            ↻ Retry
          </button>
        </div>
        <div style={{ ...styles.message, color: '#ff8888' }}>
          {lastTerminalJob.error || 'Unknown error'}
        </div>
        {lastTerminalJob.retryCount > 0 && (
          <div style={{ ...styles.message, color: '#888', fontSize: '0.7rem' }}>
            Attempt #{lastTerminalJob.retryCount + 1}
          </div>
        )}
      </div>
    );
  }

  // --- RENDER: Cancelled (auto-hide after 2s) ---
  if (showCancelled && lastTerminalJob?.id === showCancelled && lastTerminalJob?.status === PIPELINE_STATUS.CANCELLED) {
    return (
      <div style={{ ...styles.container, borderColor: 'rgba(136, 136, 136, 0.3)' }}>
        <div style={styles.header}>
          <div style={styles.titleRow}>
            <span style={styles.icon}>⊘</span>
            <span style={{ ...styles.label, color: '#888' }}>Cancelled</span>
          </div>
        </div>
      </div>
    );
  }

  // --- RENDER: Nothing ---
  return null;
}

// --- Styles ---
const styles = {
  container: {
    padding: '14px 16px',
    marginBottom: '16px',
    background: 'rgba(0, 0, 0, 0.5)',
    border: '1px solid rgba(120, 87, 255, 0.2)',
    borderRadius: '10px',
    backdropFilter: 'blur(8px)',
  },
  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: '6px',
  },
  titleRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
  },
  icon: {
    fontSize: '1rem',
  },
  label: {
    fontSize: '0.85rem',
    fontWeight: 'bold',
    color: '#7857ff',
  },
  elapsed: {
    fontSize: '0.75rem',
    color: '#888',
    fontFamily: 'monospace',
  },
  message: {
    fontSize: '0.78rem',
    color: '#ccc',
    marginBottom: '8px',
    lineHeight: 1.3,
  },
  progressTrack: {
    width: '100%',
    height: '6px',
    background: 'rgba(255, 255, 255, 0.08)',
    borderRadius: '3px',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    background: 'linear-gradient(90deg, #7857ff, #a78bfa)',
    borderRadius: '3px',
    transition: 'width 0.3s ease',
  },
  progressIndeterminate: {
    height: '100%',
    width: '40%',
    background: 'linear-gradient(90deg, transparent, #7857ff, transparent)',
    borderRadius: '3px',
    animation: 'pipeline-indeterminate 1.5s ease-in-out infinite',
  },
  progressText: {
    fontSize: '0.7rem',
    color: '#888',
    textAlign: 'right',
    marginTop: '4px',
    fontFamily: 'monospace',
  },
  cancelBtn: {
    background: 'rgba(255, 85, 85, 0.15)',
    border: '1px solid rgba(255, 85, 85, 0.3)',
    color: '#ff5555',
    borderRadius: '4px',
    padding: '2px 8px',
    fontSize: '0.75rem',
    cursor: 'pointer',
    fontWeight: 'bold',
  },
  retryBtn: {
    background: 'rgba(120, 87, 255, 0.15)',
    border: '1px solid rgba(120, 87, 255, 0.3)',
    color: '#7857ff',
    borderRadius: '4px',
    padding: '4px 12px',
    fontSize: '0.75rem',
    cursor: 'pointer',
    fontWeight: 'bold',
  },
};
