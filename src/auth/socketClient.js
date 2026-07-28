import { io } from 'socket.io-client';
import { API_BASE } from './authApi.js';

let socket = null;

export function getSocket() {
  if (!socket) {
    socket = io(API_BASE, {
      withCredentials: true,
      autoConnect: false // We will connect manually when needed
    });

    socket.on('connect', () => {
      console.log('[Socket] Connected to server.');
    });

    socket.on('disconnect', () => {
      console.log('[Socket] Disconnected from server.');
    });

    socket.on('connect_error', (err) => {
      console.error('[Socket] Connection error:', err.message);
    });
  }
  return socket;
}

export function connectSocket() {
  const s = getSocket();
  if (!s.connected) {
    s.connect();
  }
  return s;
}

export function disconnectSocket() {
  if (socket && socket.connected) {
    socket.disconnect();
  }
}

let globalListenersSetup = false;

export function setupGlobalJobListeners(useStore) {
  if (globalListenersSetup) return;
  
  const s = getSocket();
  
  s.on('job:progress', (data) => {
    // data: { jobId, progress, message }
    useStore.getState().updatePipelineJob(data.jobId, { 
      progress: data.progress, 
      message: data.message 
    });
  });

  s.on('job:completed', (data) => {
    // data is fullJobResult (including .result as JSON)
    const jobId = data.id || data.jobId;
    useStore.getState().completePipelineJob(jobId, data.result);
  });

  s.on('job:failed', (data) => {
    // data: { jobId, status, error, retryCount }
    const jobId = data.id || data.jobId;
    useStore.getState().failPipelineJob(jobId, data.error || 'Job failed');
  });

  s.on('job:cancelled', (data) => {
    const jobId = data.id || data.jobId;
    useStore.getState().failPipelineJob(jobId, 'Job was cancelled');
  });

  globalListenersSetup = true;
}
