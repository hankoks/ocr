import express from 'express';
import { getDb } from '../database.js';
import jobQueue from '../services/jobQueue.js';

const router = express.Router();

router.get('/health', (req, res) => {
  try {
    const db = getDb();
    
    // Check DB
    let dbStatus = 'healthy';
    try {
      db.prepare('SELECT 1').get();
    } catch (e) {
      dbStatus = 'unhealthy';
    }

    // Active Sessions (sessions valid in the last 24h)
    // Actually we use JWTs, but we might track users? The prompt asks for "active sessions".
    // We don't store sessions in DB natively (JWT stateless), but we can count recent audit logs or users.
    // For now, let's query users logged in recently or just return N/A if stateless.
    // Let's count users who were active today based on audit_logs.
    let activeSessions = 0;
    try {
      activeSessions = db.prepare(`SELECT COUNT(DISTINCT userId) as c FROM audit_logs WHERE createdAt > unixepoch() - 86400`).get().c;
    } catch (e) {}

    // Jobs stats
    let pendingJobs = 0;
    let processingJobs = 0;
    try {
      const stats = db.prepare(`SELECT status, COUNT(*) as c FROM jobs GROUP BY status`).all();
      stats.forEach(s => {
        if (s.status === 'pending') pendingJobs = s.c;
        if (s.status === 'processing') processingJobs = s.c;
      });
    } catch (e) {}

    const memory = process.memoryUsage();
    
    // Overall status
    let status = 'healthy';
    if (dbStatus !== 'healthy') status = 'unhealthy';
    else if (pendingJobs > 100) status = 'degraded'; // Arbitrary degraded threshold

    res.json({
      success: true,
      data: {
        status,
        version: process.env.npm_package_version || '1.0.0',
        uptime: process.uptime(),
        database: dbStatus,
        queue: jobQueue.activeWorkers < 10 ? 'healthy' : 'degraded',
        memory: {
          rss: memory.rss,
          heapTotal: memory.heapTotal,
          heapUsed: memory.heapUsed
        },
        stats: {
          activeSessions,
          activeJobs: pendingJobs + processingJobs,
          pendingJobs,
          processingJobs
        }
      }
    });
  } catch (err) {
    res.status(500).json({
      success: false,
      error: 'Health check failed completely',
      details: err.message
    });
  }
});

export default router;
