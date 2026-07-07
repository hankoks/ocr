import express from 'express';
import { requireAuth } from '../middleware/authMiddleware.js';
import jobQueue from '../services/jobQueue.js';
import { getDb } from '../database.js';

const router = express.Router();

function respond(res, data) {
  res.json({ success: true, data });
}

function respondError(res, error, status = 400) {
  res.status(status).json({ success: false, error });
}

// Ensure user is authenticated
router.use(requireAuth);

/**
 * Submit a new async job
 * POST /api/v2/jobs
 */
router.post('/', async (req, res) => {
  try {
    const { type, projectId, payload } = req.body;
    if (!type || !payload) return respondError(res, 'Missing type or payload');

    const jobId = await jobQueue.enqueue({
      userId: req.user.id,
      projectId: projectId || null,
      type,
      payload
    });

    respond(res, { jobId });
  } catch (err) {
    respondError(res, err.message, 500);
  }
});

/**
 * Get job status
 * GET /api/v2/jobs/:id
 */
router.get('/:id', (req, res) => {
  try {
    const db = getDb();
    const job = db.prepare('SELECT id, type, status, progress, progressMessage, result, error, createdAt, updatedAt FROM jobs WHERE id = ? AND userId = ?').get(req.params.id, req.user.id);
    
    if (!job) return respondError(res, 'Job not found', 404);

    if (job.result) {
      try {
        job.result = JSON.parse(job.result);
      } catch (e) {
        // Leave as string if it's not valid JSON (e.g. raw LLM markdown response)
      }
    }

    respond(res, job);
  } catch (err) {
    respondError(res, err.message, 500);
  }
});

/**
 * Cancel a job
 * POST /api/v2/jobs/:id/cancel
 */
router.post('/:id/cancel', async (req, res) => {
  try {
    const db = getDb();
    const job = db.prepare('SELECT id FROM jobs WHERE id = ? AND userId = ?').get(req.params.id, req.user.id);
    if (!job) return respondError(res, 'Job not found', 404);

    await jobQueue.cancelJob(req.params.id);
    respond(res, { message: 'Job cancelled' });
  } catch (err) {
    respondError(res, err.message);
  }
});

/**
 * Retry a failed job
 * POST /api/v2/jobs/:id/retry
 */
router.post('/:id/retry', (req, res) => {
  try {
    const db = getDb();
    const job = db.prepare('SELECT id, type, status FROM jobs WHERE id = ? AND userId = ?').get(req.params.id, req.user.id);
    if (!job) return respondError(res, 'Job not found', 404);

    if (job.status !== 'failed' && job.status !== 'cancelled') {
      return respondError(res, `Cannot retry job in ${job.status} state`);
    }

    db.prepare(`UPDATE jobs SET status = 'pending', error = NULL, retryCount = 0, progress = 0, progressMessage = 'Retrying manually', updatedAt = unixepoch() WHERE id = ?`).run(job.id);
    
    jobQueue.memoryQueue[job.type].push(job.id);
    jobQueue.processNext(job.type);

    respond(res, { message: 'Job requeued' });
  } catch (err) {
    respondError(res, err.message, 500);
  }
});

/**
 * List all active/recent jobs for the user
 * GET /api/v2/jobs
 */
router.get('/', (req, res) => {
  try {
    const db = getDb();
    const jobs = db.prepare(`
      SELECT id, type, status, progress, progressMessage, createdAt, updatedAt 
      FROM jobs 
      WHERE userId = ? 
      ORDER BY createdAt DESC LIMIT 20
    `).all(req.user.id);
    
    respond(res, { items: jobs });
  } catch (err) {
    respondError(res, err.message, 500);
  }
});

export default router;
