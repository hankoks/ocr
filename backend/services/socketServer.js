import { Server } from 'socket.io';
import { logger } from '../utils/logger.js';
import { extractToken, lookupSession } from '../middleware/authMiddleware.js';

let io;

// In-memory presence map: projectId -> Map(userId -> { user details, socketIds })
const presenceMap = new Map();

// In-memory lock map: projectId -> Map(bubbleId -> { userId, userName, socketId })
const lockedBubbles = new Map();

// In-memory replay log map: projectId:pageId -> Array of actions
const replayLogs = new Map();

export function initSocket(httpServer) {
  io = new Server(httpServer, {
    cors: {
      origin: ['http://localhost:5173', 'http://127.0.0.1:5173'],
      credentials: true
    }
  });

  // Socket.IO Authentication Middleware
  io.use((socket, next) => {
    try {
      // The socket.request object is a standard Node.js HTTP IncomingMessage,
      // so req.headers.cookie is accessible just like in Express.
      const token = extractToken(socket.request);
      if (!token) {
        return next(new Error('Authentication error: No session token provided'));
      }

      const session = lookupSession(token);
      if (!session || session.status !== 'approved') {
        return next(new Error('Authentication error: Invalid or unapproved session'));
      }

      // Attach user to socket
      socket.user = {
        id: session.id,
        name: session.name,
        email: session.email,
        role: session.role
      };
      
      next();
    } catch (err) {
      logger.error('[Socket.IO] Authentication exception:', err.message);
      next(new Error('Authentication error: Internal server error'));
    }
  });

  io.on('connection', (socket) => {
    logger.info(`[Socket.IO] User ${socket.user.name} (${socket.user.id}) connected. Socket ID: ${socket.id}`);

    // Join personal user room for targeted events
    socket.join(`user:${socket.user.id}`);
    
    // Join admin room if applicable
    if (socket.user.role === 'admin') {
      socket.join('admin');
    }

    // Track which projects this socket has joined
    const joinedProjects = new Set();

    socket.on('join_project', (projectId) => {
      socket.join(`project:${projectId}`);
      joinedProjects.add(projectId);
      
      // Update Presence Map
      if (!presenceMap.has(projectId)) {
        presenceMap.set(projectId, new Map());
      }
      const projectPresence = presenceMap.get(projectId);
      
      if (!projectPresence.has(socket.user.id)) {
        projectPresence.set(socket.user.id, {
          user: socket.user,
          sockets: new Set([socket.id])
        });
      } else {
        projectPresence.get(socket.user.id).sockets.add(socket.id);
      }

      logger.info(`[Socket.IO] User ${socket.user.name} joined project ${projectId}`);
      broadcastPresence(projectId);
    });

    socket.on('leave_project', (projectId) => {
      leaveProject(socket, projectId);
    });

    socket.on('disconnect', () => {
      logger.info(`[Socket.IO] User ${socket.user.name} (${socket.user.id}) disconnected.`);
      for (const projectId of joinedProjects) {
        leaveProject(socket, projectId);
      }
    });

    // --- Milestone 2: Bubble Locking & Sync ---

    socket.on('bubble:lock', ({ projectId, bubbleId }) => {
      if (!projectId || !bubbleId) return;
      if (!lockedBubbles.has(projectId)) lockedBubbles.set(projectId, new Map());
      
      const projectLocks = lockedBubbles.get(projectId);
      
      // If already locked by someone else, reject
      if (projectLocks.has(bubbleId) && projectLocks.get(bubbleId).userId !== socket.user.id) {
        return;
      }
      
      projectLocks.set(bubbleId, { userId: socket.user.id, userName: socket.user.name, socketId: socket.id });
      
      // Broadcast lock to others in room
      socket.to(`project:${projectId}`).emit('bubble:locked', {
        bubbleId,
        userId: socket.user.id,
        userName: socket.user.name
      });
    });

    socket.on('bubble:unlock', ({ projectId, bubbleId }) => {
      if (!projectId || !bubbleId) return;
      
      const projectLocks = lockedBubbles.get(projectId);
      if (!projectLocks || !projectLocks.has(bubbleId)) return;
      
      const lock = projectLocks.get(bubbleId);
      // Only the owner can unlock
      if (lock.userId !== socket.user.id) return;
      
      projectLocks.delete(bubbleId);
      
      // Broadcast unlock to others
      socket.to(`project:${projectId}`).emit('bubble:unlocked', { bubbleId });
    });

    socket.on('bubble:update', ({ projectId, pageId, bubbleId, partialData, eventId, clientId }) => {
      if (!projectId || !bubbleId || !partialData || !pageId) return;
      
      const projectLocks = lockedBubbles.get(projectId);
      
      // Enforce lock ownership: must be locked by this user to accept updates
      if (!projectLocks || !projectLocks.has(bubbleId) || projectLocks.get(bubbleId).userId !== socket.user.id) {
        logger.warn(`[Socket.IO] User ${socket.user.name} attempted to update bubble ${bubbleId} without owning the lock.`);
        return; // Reject update
      }

      // Log the event
      const logKey = `${projectId}:${pageId}`;
      if (!replayLogs.has(logKey)) replayLogs.set(logKey, []);
      replayLogs.get(logKey).push({ event: 'bubble:updated', data: { pageId, bubbleId, partialData, eventId, clientId } });

      // Broadcast update to others in room
      socket.to(`project:${projectId}`).emit('bubble:updated', { pageId, bubbleId, partialData, eventId, clientId });
    });

    socket.on('bubble:created', ({ projectId, pageId, bubble, eventId, clientId }) => {
      logger.info(`[Socket.IO] Received bubble:created for project ${projectId}, page ${pageId} from client ${clientId}`);
      if (!projectId || !pageId || !bubble) return;
      
      const logKey = `${projectId}:${pageId}`;
      if (!replayLogs.has(logKey)) replayLogs.set(logKey, []);
      replayLogs.get(logKey).push({ event: 'bubble:created', data: { pageId, bubble, eventId, clientId } });

      socket.to(`project:${projectId}`).emit('bubble:created', { pageId, bubble, eventId, clientId });
    });

    socket.on('bubble:deleted', ({ projectId, pageId, bubbleId, eventId, clientId }) => {
      if (!projectId || !pageId || !bubbleId) return;
      
      const logKey = `${projectId}:${pageId}`;
      if (!replayLogs.has(logKey)) replayLogs.set(logKey, []);
      replayLogs.get(logKey).push({ event: 'bubble:deleted', data: { pageId, bubbleId, eventId, clientId } });

      socket.to(`project:${projectId}`).emit('bubble:deleted', { pageId, bubbleId, eventId, clientId });
    });

    socket.on('page:saved', ({ projectId, pageId, version }) => {
      if (!projectId || !pageId || !version) return;
      
      // Clear the replay log for this page since DB is now the source of truth
      const logKey = `${projectId}:${pageId}`;
      replayLogs.delete(logKey);

      // Relay version bump to room
      socket.to(`project:${projectId}`).emit('page:saved', { pageId, version });
    });

    socket.on('project:request_replay', ({ projectId, pageId }) => {
      if (!projectId || !pageId) return;
      
      const logKey = `${projectId}:${pageId}`;
      const log = replayLogs.get(logKey) || [];
      
      socket.emit('project:replay_log', { pageId, log });
    });
  });

  function leaveProject(socket, projectId) {
    socket.leave(`project:${projectId}`);
    
    const projectPresence = presenceMap.get(projectId);
    if (projectPresence && projectPresence.has(socket.user.id)) {
      const userPresence = projectPresence.get(socket.user.id);
      userPresence.sockets.delete(socket.id);
      
      if (userPresence.sockets.size === 0) {
        projectPresence.delete(socket.user.id);
      }
      
      if (projectPresence.size === 0) {
        presenceMap.delete(projectId);
      }
    }
    
    // Release any bubble locks held by this socket in this project
    const projectLocks = lockedBubbles.get(projectId);
    if (projectLocks) {
      for (const [bubbleId, lock] of projectLocks.entries()) {
        if (lock.socketId === socket.id) {
          projectLocks.delete(bubbleId);
          io.to(`project:${projectId}`).emit('bubble:unlocked', { bubbleId });
        }
      }
      if (projectLocks.size === 0) {
        lockedBubbles.delete(projectId);
      }
    }
    
    logger.info(`[Socket.IO] User ${socket.user.name} left project ${projectId}`);
    broadcastPresence(projectId);
  }

  function broadcastPresence(projectId) {
    const projectPresence = presenceMap.get(projectId);
    const activeUsers = projectPresence ? Array.from(projectPresence.values()).map(p => p.user) : [];
    
    io.to(`project:${projectId}`).emit('sync_presence', {
      projectId,
      users: activeUsers
    });
  }

  logger.info('[Socket.IO] Infrastructure initialized successfully.');
}

export function getIO() {
  if (!io) throw new Error('Socket.IO has not been initialized.');
  return io;
}
