import { useEffect, useCallback } from 'react';
import { getSocket } from '../auth/socketClient.js';
import useStore, { clientId, processedEvents } from '../store.js';
import { generateUUID } from '../utils/uuid.js';

// Debounce helper for emitting updates
function debounce(func, wait) {
  let timeout;
  return function (...args) {
    clearTimeout(timeout);
    timeout = setTimeout(() => func.apply(this, args), wait);
  };
}

export function useCollaboration(projectId, pageId, isVisible = true) {
  const socket = getSocket();
  const lockedBubbles = useStore(state => state.lockedBubbles);

  // Debounced emitter for bubble updates (deprecated, now handled in store.js)
  const emitBubbleUpdate = useCallback(debounce((bubbleId, partialData) => {
    if (!socket.connected || !projectId) return;
    const pageId = useStore.getState().currentPageId;
    socket.emit('bubble:update', { projectId, pageId, bubbleId, partialData, eventId: generateUUID(), clientId });
  }, 100), [projectId, socket]);

  useEffect(() => {
    if (!projectId || !pageId || !isVisible) return;

    console.log(`useCollaboration active for page: ${pageId}`);

    const handleBubbleLocked = ({ bubbleId, userId, userName }) => {
      useStore.setState(state => ({
        lockedBubbles: {
          ...state.lockedBubbles,
          [bubbleId]: { userId, userName }
        }
      }));
    };

    const handleBubbleUnlocked = ({ bubbleId }) => {
      useStore.setState(state => {
        const nextLocks = { ...state.lockedBubbles };
        delete nextLocks[bubbleId];
        return { lockedBubbles: nextLocks };
      });
    };

    const handleBubbleUpdated = ({ bubbleId, partialData, eventId, clientId: eventClientId, pageId: eventPageId }) => {
      if (String(eventPageId) !== String(pageId)) return;
      if (eventClientId === clientId || processedEvents.has(eventId)) return;
      if (eventId) processedEvents.add(eventId);

      // Call store directly without syncing back to socket
      useStore.getState().updatePageBubble(pageId, bubbleId, partialData, true);
    };

    const handleBubbleCreated = ({ bubble, eventId, clientId: eventClientId, pageId: eventPageId }) => {
      console.log(`[useCollaboration:${pageId}] Received bubble:created for page ${eventPageId} from ${eventClientId}`);
      if (String(eventPageId) !== String(pageId)) return;
      if (eventClientId === clientId || processedEvents.has(eventId)) return;
      processedEvents.add(eventId);

      // Call store directly
      useStore.getState().addPageBubble(pageId, bubble, true);
    };

    const handleBubbleDeleted = ({ bubbleId, eventId, clientId: eventClientId, pageId: eventPageId }) => {
      if (String(eventPageId) !== String(pageId)) return;
      if (eventClientId === clientId || processedEvents.has(eventId)) return;
      if (eventId) processedEvents.add(eventId);

      // Call store directly
      useStore.getState().removePageBubble(pageId, bubbleId, true);
    };

    const handleReplayLog = ({ pageId: replayPageId, log }) => {
      if (String(replayPageId) !== String(pageId)) return;

      for (const action of log) {
        if (action.data.clientId === clientId || processedEvents.has(action.data.eventId)) continue;
        if (action.data.eventId) processedEvents.add(action.data.eventId);

        if (action.event === 'bubble:created') {
          useStore.getState().addPageBubble(pageId, action.data.bubble, true);
        } else if (action.event === 'bubble:updated') {
          useStore.getState().updatePageBubble(pageId, action.data.bubbleId, action.data.partialData, true);
        } else if (action.event === 'bubble:deleted') {
          useStore.getState().removePageBubble(pageId, action.data.bubbleId, true);
        }
      }
    };

    const handlePageSaved = ({ pageId, version }) => {
      useStore.setState(state => {
        if (!state.pagesCache[pageId]) return state;
        const newCache = { ...state.pagesCache };
        newCache[pageId] = {
          ...newCache[pageId],
          state: {
            ...newCache[pageId].state,
            version
          }
        };
        return { pagesCache: newCache };
      });
    };

    socket.on('bubble:locked', handleBubbleLocked);
    socket.on('bubble:unlocked', handleBubbleUnlocked);
    socket.on('bubble:updated', handleBubbleUpdated);
    socket.on('bubble:created', handleBubbleCreated);
    socket.on('bubble:deleted', handleBubbleDeleted);
    socket.on('project:replay_log', handleReplayLog);
    socket.on('page:saved', handlePageSaved);

    console.log(`[useCollaboration:${pageId}] Listeners added`);

    return () => {
      console.log(`[useCollaboration:${pageId}] Listeners removed`);
      socket.off('bubble:locked', handleBubbleLocked);
      socket.off('bubble:unlocked', handleBubbleUnlocked);
      socket.off('bubble:updated', handleBubbleUpdated);
      socket.off('bubble:created', handleBubbleCreated);
      socket.off('bubble:deleted', handleBubbleDeleted);
      socket.off('project:replay_log', handleReplayLog);
      socket.off('page:saved', handlePageSaved);
    };
  }, [projectId, pageId, isVisible, socket]);

  return {
    emitBubbleUpdate,
    lockedBubbles
  };
}
