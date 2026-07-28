import EventEmitter from 'events';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { getDb } from '../database.js';
import { adminSettings } from './adminSettings.js';
import { logger } from '../utils/logger.js';
import { getIO } from './socketServer.js';

const TMP_DIR = path.join(process.cwd(), 'backend', 'data', 'tmp', 'jobs');

class JobQueue extends EventEmitter {
  constructor() {
    super();
    this.memoryQueue = {
      ocr: [],
      translation: [],
      export: [],
      sfx_translate: []
    };
    this.activeWorkers = {
      ocr: 0,
      translation: 0,
      export: 0,
      sfx_translate: 0
    };
    this.jobHandlers = {};
    this.initialized = false;
  }

  /**
   * Registers a handler function for a job type.
   * Handler signature: async (job, updateProgress) => { return resultString; }
   */
  registerHandler(type, handlerFunc) {
    this.jobHandlers[type] = handlerFunc;
  }

  emitSocket(eventName, data, userId) {
    super.emit(eventName, data); // Keep internal EventEmitter working
    try {
      const io = getIO();
      if (userId) {
        io.to(`user:${userId}`).emit(eventName, data);
      }
      this.broadcastQueueStats(io);
    } catch (err) {
      // Ignore if socket IO not initialized yet
    }
  }

  broadcastQueueStats(io) {
    const db = getDb();
    const statsRow = db.prepare(`SELECT 
      SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) as pendingCount,
      SUM(CASE WHEN status = 'processing' THEN 1 ELSE 0 END) as activeCount,
      SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) as failedCount,
      SUM(CASE WHEN status = 'completed' AND createdAt >= unixepoch('start of day') THEN 1 ELSE 0 END) as completedTodayCount
    FROM jobs`).get();
    
    io.to('admin').emit('queue:stats_updated', {
      pendingCount: statsRow.pendingCount || 0,
      activeCount: statsRow.activeCount || 0,
      failedCount: statsRow.failedCount || 0,
      completedTodayCount: statsRow.completedTodayCount || 0
    });
  }

  async init() {
    if (this.initialized) return;
    
    // Ensure temp directory exists
    if (!fs.existsSync(TMP_DIR)) {
      fs.mkdirSync(TMP_DIR, { recursive: true });
    }

    const db = getDb();
    
    // Requeue processing jobs that were interrupted by server crash
    db.exec(`UPDATE jobs SET status = 'pending' WHERE status = 'processing'`);

    // Load all pending jobs into memory queue (ordered by createdAt ascending)
    const pendingJobs = db.prepare(`SELECT id, type FROM jobs WHERE status = 'pending' ORDER BY createdAt ASC`).all();
    
    for (const job of pendingJobs) {
      if (this.memoryQueue[job.type]) {
        this.memoryQueue[job.type].push(job.id);
      }
    }

    this.initialized = true;
    console.log(`[JobQueue] Initialized. Recovered ${pendingJobs.length} pending jobs.`);
    
    this.processNext('ocr');
    this.processNext('translation');
    this.processNext('export');
    this.processNext('sfx_translate');
  }

  /**
   * Enqueues a new job
   * @param {Object} params { userId, projectId, type, payload }
   * @returns {String} jobId
   */
  async enqueue({ userId, projectId, type, payload }) {
    if (!this.memoryQueue[type]) throw new Error(`Unsupported job type: ${type}`);

    const jobId = crypto.randomUUID();
    const jobDir = path.join(TMP_DIR, jobId);
    await fs.promises.mkdir(jobDir, { recursive: true });

    const payloadPath = path.join(jobDir, 'payload.json');
    await fs.promises.writeFile(payloadPath, JSON.stringify(payload));

    const db = getDb();
    db.prepare(`
      INSERT INTO jobs (id, userId, projectId, type, payloadPath, status, progress, createdAt, updatedAt)
      VALUES (?, ?, ?, ?, ?, 'pending', 0, unixepoch(), unixepoch())
    `).run(jobId, userId, projectId || null, type, payloadPath);

    this.memoryQueue[type].push(jobId);
    
    this.emitSocket('job:created', { jobId, type, status: 'pending' }, userId);
    
    // Trigger processing
    this.processNext(type);
    
    return jobId;
  }

  async readPayload(payloadPath) {
    if (!fs.existsSync(payloadPath)) return null;
    const content = await fs.promises.readFile(payloadPath, 'utf-8');
    return JSON.parse(content);
  }

  async processNext(type) {
    if (!this.initialized) return;
    if (this.memoryQueue[type].length === 0) return;

    // Check concurrency limits
    const limitKey = type === 'ocr' ? 'max_concurrent_ocr' : type === 'translation' ? 'max_concurrent_translation' : type === 'sfx_translate' ? 'max_concurrent_ocr' : 'max_concurrent_ocr';
    const limit = parseInt(adminSettings.getSettings()[limitKey]) || 2;
    
    if (this.activeWorkers[type] >= limit) return;

    // Dequeue
    const jobId = this.memoryQueue[type].shift();
    const db = getDb();

    // Lock job atomically
    const jobRow = db.prepare(`SELECT * FROM jobs WHERE id = ? AND status = 'pending'`).get(jobId);
    if (!jobRow) {
      // Job might be cancelled or already processed
      this.processNext(type);
      return;
    }

    db.prepare(`UPDATE jobs SET status = 'processing', startedAt = unixepoch(), updatedAt = unixepoch() WHERE id = ?`).run(jobId);
    this.activeWorkers[type]++;
    this.emitSocket('job:started', { jobId, type, status: 'processing' }, jobRow.userId);

    // Process asynchronously so we don't block the event loop
    this.executeJob(jobRow).catch(err => console.error(`[JobQueue] Execution error on ${jobId}:`, err)).finally(() => {
      this.activeWorkers[type]--;
      this.processNext(type); // Trigger next
    });

    // See if we can process another one immediately
    this.processNext(type);
  }

  async executeJob(jobRow) {
    const db = getDb();
    const { id, type, payloadPath } = jobRow;

    const updateProgress = (progress, message) => {
      // Check if job was cancelled
      const currentStatus = db.prepare('SELECT status FROM jobs WHERE id = ?').get(id).status;
      if (currentStatus === 'cancelled') {
        throw new Error('JOB_CANCELLED');
      }
      db.prepare(`UPDATE jobs SET progress = ?, progressMessage = ?, updatedAt = unixepoch() WHERE id = ?`).run(progress, message, id);
      this.emitSocket('job:progress', { jobId: id, progress, message }, jobRow.userId);
    };

    try {
      const handler = this.jobHandlers[type];
      if (!handler) throw new Error(`No handler registered for type ${type}`);

      const payload = await this.readPayload(payloadPath);
      
      const result = await handler(payload, updateProgress, { jobId: id, userId: jobRow.userId, projectId: jobRow.projectId });
      
      const resultStr = typeof result === 'string' ? result : JSON.stringify(result);

      db.prepare(`
        UPDATE jobs 
        SET status = 'completed', progress = 100, progressMessage = 'Completed', result = ?, completedAt = unixepoch(), updatedAt = unixepoch() 
        WHERE id = ? AND status != 'cancelled'
      `).run(resultStr, id);

      // Verify it wasn't cancelled at the last millisecond
      const finalStatus = db.prepare('SELECT status FROM jobs WHERE id = ?').get(id).status;
      if (finalStatus === 'completed') {
        const fullJobResult = db.prepare('SELECT * FROM jobs WHERE id = ?').get(id);
        if (fullJobResult && fullJobResult.result) {
          try { fullJobResult.result = JSON.parse(fullJobResult.result); } catch(e){}
        }
        this.emitSocket('job:completed', fullJobResult, jobRow.userId);
      }

    } catch (err) {
      if (err.message === 'JOB_CANCELLED') return; // Handled by cancel endpoint

      logger.error(`[JobQueue] Job ${id} failed:`, err);
      const maxRetries = parseInt(adminSettings.getSettings()['max_retries']) || 3;
      
      if (jobRow.retryCount < maxRetries) {
        const retryDelayMs = parseInt(adminSettings.getSettings()['retry_delay_ms']) || 5000;
        
        db.prepare(`
          UPDATE jobs 
          SET status = 'pending', error = ?, retryCount = retryCount + 1, progressMessage = 'Retrying...', updatedAt = unixepoch() 
          WHERE id = ? AND status != 'cancelled'
        `).run(err.message || String(err), id);

        this.emitSocket('job:failed', { jobId: id, status: 'pending', error: err.message, retryCount: jobRow.retryCount + 1 }, jobRow.userId);
        
        setTimeout(() => {
          this.memoryQueue[type].push(id);
          this.processNext(type);
        }, retryDelayMs);

      } else {
        db.prepare(`
          UPDATE jobs 
          SET status = 'failed', error = ?, progressMessage = 'Failed persistently', completedAt = unixepoch(), updatedAt = unixepoch() 
          WHERE id = ? AND status != 'cancelled'
        `).run(err.message || String(err), id);

        this.emitSocket('job:failed', { jobId: id, status: 'failed', error: err.message }, jobRow.userId);
      }
    }
  }

  async cancelJob(jobId) {
    const db = getDb();
    const job = db.prepare('SELECT status, type, userId FROM jobs WHERE id = ?').get(jobId);
    if (!job) throw new Error('Job not found');
    if (job.status === 'completed' || job.status === 'failed' || job.status === 'cancelled') {
      throw new Error(`Cannot cancel job in ${job.status} state`);
    }

    db.prepare(`UPDATE jobs SET status = 'cancelled', progressMessage = 'Cancelled by user', updatedAt = unixepoch() WHERE id = ?`).run(jobId);
    
    // Remove from memory queue if pending
    if (job.status === 'pending') {
      const idx = this.memoryQueue[job.type].indexOf(jobId);
      if (idx !== -1) this.memoryQueue[job.type].splice(idx, 1);
    }
    
    this.emitSocket('job:cancelled', { jobId, status: 'cancelled' }, job.userId);
  }
}

export default new JobQueue();
