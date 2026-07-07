import { useEffect, useState } from 'react';
import { connectSocket, getSocket } from '../auth/socketClient.js';

export function useSocketPresence(projectId) {
  const [activeUsers, setActiveUsers] = useState([]);

  useEffect(() => {
    if (!projectId) return;

    const socket = connectSocket();

    const handlePresenceSync = (data) => {
      if (data.projectId === projectId) {
        setActiveUsers(data.users);
      }
    };

    const handleConnect = () => {
      // Join the project room whenever we connect/reconnect
      socket.emit('join_project', projectId);
    };

    // If already connected, join immediately
    if (socket.connected) {
      handleConnect();
    }

    socket.on('connect', handleConnect);
    socket.on('sync_presence', handlePresenceSync);

    return () => {
      socket.off('connect', handleConnect);
      socket.off('sync_presence', handlePresenceSync);
      socket.emit('leave_project', projectId);
    };
  }, [projectId]);

  return activeUsers;
}
