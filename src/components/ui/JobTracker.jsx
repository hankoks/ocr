import React, { useEffect, useState } from 'react';
import { authFetch } from '../../auth/authApi.js';
import { getSocket } from '../../auth/socketClient.js';

export default function JobTracker() {
  const [activeJobs, setActiveJobs] = useState([]);
  const [historyJobs, setHistoryJobs] = useState([]);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);

  useEffect(() => {
    let intervalId;

    const fetchJobs = async () => {
      try {
        const res = await authFetch('/api/v2/jobs');
        if (!res.ok) return;
        const data = await res.json();
        
        const active = data.data.items.filter(j => j.status === 'pending' || j.status === 'processing');
        const history = data.data.items.filter(j => j.status === 'completed' || j.status === 'failed' || j.status === 'cancelled').slice(0, 10);
        
        setActiveJobs(active);
        setHistoryJobs(history);
      } catch (err) {
        console.error('Error fetching jobs:', err);
      }
    };

    fetchJobs();
    intervalId = setInterval(fetchJobs, 10000); // Low-frequency fallback

    const socket = getSocket();
    
    const handleJobCreated = (data) => {
      setActiveJobs(prev => {
        if (prev.some(j => j.id === data.jobId)) return prev;
        return [...prev, { id: data.jobId, type: data.type, status: data.status, progress: 0 }];
      });
    };

    const handleJobStarted = (data) => {
      setActiveJobs(prev => prev.map(j => j.id === data.jobId ? { ...j, status: data.status } : j));
    };

    const handleJobProgress = (data) => {
      setActiveJobs(prev => prev.map(j => j.id === data.jobId ? { ...j, progress: data.progress, progressMessage: data.message } : j));
    };

    const handleTerminalEvent = (data) => {
      const id = data.jobId || data.id;
      
      setActiveJobs(prev => {
        const job = prev.find(j => j.id === id);
        if (job) {
          setHistoryJobs(hist => {
            if (hist.some(h => h.id === id)) return hist;
            return [{ ...job, status: data.status, error: data.error }, ...hist].slice(0, 10);
          });
        }
        return prev.filter(j => j.id !== id);
      });
    };

    if (socket) {
      socket.on('job:created', handleJobCreated);
      socket.on('job:started', handleJobStarted);
      socket.on('job:progress', handleJobProgress);
      socket.on('job:completed', handleTerminalEvent);
      socket.on('job:failed', handleTerminalEvent);
      socket.on('job:cancelled', handleTerminalEvent);
    }

    return () => {
      clearInterval(intervalId);
      if (socket) {
        socket.off('job:created', handleJobCreated);
        socket.off('job:started', handleJobStarted);
        socket.off('job:progress', handleJobProgress);
        socket.off('job:completed', handleTerminalEvent);
        socket.off('job:failed', handleTerminalEvent);
        socket.off('job:cancelled', handleTerminalEvent);
      }
    };
  }, []);

  if (activeJobs.length === 0 && historyJobs.length === 0) return null;

  const formatDuration = (start, end) => {
    const diff = end - start;
    if (diff <= 0) return '0s';
    if (diff < 60) return `${diff}s`;
    return `${Math.floor(diff / 60)}m ${diff % 60}s`;
  };

  const getStatusColor = (status) => {
    if (status === 'completed') return '#10b981'; // emerald
    if (status === 'failed') return '#ef4444'; // red
    if (status === 'cancelled') return '#f59e0b'; // amber
    return '#888';
  };

  return (
    <div style={{
      position: 'fixed',
      bottom: '20px',
      left: '20px',
      zIndex: 9999,
      display: 'flex',
      flexDirection: 'column',
      gap: '8px'
    }}>
      {/* Active Jobs */}
      {activeJobs.map(job => (
        <div key={job.id} style={{
          background: 'rgba(20, 20, 20, 0.9)',
          backdropFilter: 'blur(8px)',
          border: '1px solid rgba(255,255,255,0.1)',
          borderRadius: '8px',
          padding: '12px 16px',
          minWidth: '280px',
          boxShadow: '0 4px 12px rgba(0,0,0,0.5)',
          color: '#fff',
          fontFamily: 'Inter, sans-serif'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
            <span style={{ fontWeight: 500, fontSize: '13px', textTransform: 'capitalize' }}>
              {job.type} Job
            </span>
            <span style={{ fontSize: '12px', color: '#888' }}>
              {job.status === 'pending' ? 'Waiting...' : `${job.progress}%`}
            </span>
          </div>
          
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            {job.status === 'processing' ? (
              <div style={{
                width: '14px',
                height: '14px',
                border: '2px solid rgba(255,255,255,0.3)',
                borderTop: '2px solid #fff',
                borderRadius: '50%',
                animation: 'spin 1s linear infinite'
              }} />
            ) : (
              <div style={{ width: '14px', height: '14px', borderRadius: '50%', background: '#555' }} />
            )}
            <span style={{ fontSize: '12px', color: '#ccc', flex: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {job.progressMessage || (job.status === 'pending' ? 'Queued' : 'Processing...')}
            </span>
          </div>
          
          <div style={{ marginTop: '10px', height: '4px', background: 'rgba(255,255,255,0.1)', borderRadius: '2px', overflow: 'hidden' }}>
            <div style={{ 
              height: '100%', 
              background: '#0ea5e9', 
              width: `${job.progress}%`,
              transition: 'width 0.3s ease'
            }} />
          </div>
        </div>
      ))}

      {/* History Toggle */}
      {historyJobs.length > 0 && (
        <div style={{
          background: 'rgba(20, 20, 20, 0.9)',
          backdropFilter: 'blur(8px)',
          border: '1px solid rgba(255,255,255,0.1)',
          borderRadius: '8px',
          minWidth: '280px',
          boxShadow: '0 4px 12px rgba(0,0,0,0.5)',
          color: '#fff',
          fontFamily: 'Inter, sans-serif',
          overflow: 'hidden'
        }}>
          <button 
            onClick={() => setIsHistoryOpen(!isHistoryOpen)}
            style={{
              width: '100%',
              padding: '10px 16px',
              background: 'transparent',
              border: 'none',
              color: '#ccc',
              fontSize: '12px',
              fontWeight: 500,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              cursor: 'pointer'
            }}
          >
            <span>Job History ({historyJobs.length})</span>
            <span style={{ transform: isHistoryOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }}>▼</span>
          </button>
          
          {isHistoryOpen && (
            <div style={{ padding: '0 16px 12px 16px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {historyJobs.map(job => (
                <div key={job.id} style={{
                  padding: '8px',
                  background: 'rgba(255,255,255,0.03)',
                  borderRadius: '6px',
                  borderLeft: `3px solid ${getStatusColor(job.status)}`
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                    <span style={{ fontSize: '12px', fontWeight: 500, textTransform: 'capitalize' }}>{job.type}</span>
                    <span style={{ fontSize: '11px', color: getStatusColor(job.status), textTransform: 'capitalize' }}>{job.status}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: '#888' }}>
                    <span>{new Date(job.updatedAt * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                    <span>{formatDuration(job.createdAt, job.updatedAt)} {job.retryCount > 0 && `· ${job.retryCount} retries`}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <style>{`
        @keyframes spin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
      `}</style>
    </div>
  );
}
