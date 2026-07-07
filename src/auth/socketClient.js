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
