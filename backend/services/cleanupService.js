import { getDb } from '../database.js';
import { adminSettings } from './adminSettings.js';
import { logger } from '../utils/logger.js';
import fs from 'fs';
import path from 'path';

let cleanupIntervalId = null;

export const cleanupService = {
  start: () => {
    if (cleanupIntervalId) clearInterval(cleanupIntervalId);
    
    // Default to running every 1 hour (3600000 ms)
    let intervalMs = 3600000;
    try {
      const settings = adminSettings.getSettings();
      if (settings?.cleanup_interval_minutes) {
        intervalMs = settings.cleanup_interval_minutes * 60000;
      }
    } catch (err) {}

    cleanupIntervalId = setInterval(() => {
      cleanupService.runCleanup();
    }, intervalMs);
    
    logger.info(`[CleanupService] Started with interval ${intervalMs}ms`);
  },

  stop: () => {
    if (cleanupIntervalId) {
      clearInterval(cleanupIntervalId);
      cleanupIntervalId = null;
    }
  },

  runCleanup: () => {
    logger.info('[CleanupService] Starting scheduled cleanup...');
    try {
      const db = getDb();
      const settings = adminSettings.getSettings();
      
      const retentionDays = parseInt(settings?.job_retention_days || 7, 10);
      const retentionSeconds = retentionDays * 86400;

      // 1. Cleanup old completed, failed, cancelled jobs
      const oldJobs = db.prepare(`
        SELECT id, type, status FROM jobs 
        WHERE status IN ('completed', 'failed', 'cancelled') 
        AND updatedAt < unixepoch() - ?
      `).all(retentionSeconds);

      let deletedJobsCount = 0;
      for (const job of oldJobs) {
        // Cleanup temp directory for job
        const jobDir = path.join(process.cwd(), 'backend', 'data', 'tmp', 'jobs', job.id);
        if (fs.existsSync(jobDir)) {
          try {
            fs.rmSync(jobDir, { recursive: true, force: true });
          } catch (e) {
            logger.warn(`[CleanupService] Failed to remove temp dir for job ${job.id}`);
          }
        }
        db.prepare(`DELETE FROM jobs WHERE id = ?`).run(job.id);
        deletedJobsCount++;
      }
      
      // 2. Cleanup stray temp directories (if DB row was already deleted)
      // This happens if a job was hard-deleted but files remained.
      const tmpJobsDir = path.join(process.cwd(), 'backend', 'data', 'tmp', 'jobs');
      if (fs.existsSync(tmpJobsDir)) {
        const jobDirs = fs.readdirSync(tmpJobsDir);
        for (const dirName of jobDirs) {
          const dirPath = path.join(tmpJobsDir, dirName);
          const dirStat = fs.statSync(dirPath);
          // If directory is older than retention period
          if (Date.now() - dirStat.mtimeMs > retentionSeconds * 1000) {
             const existsInDb = db.prepare('SELECT id FROM jobs WHERE id = ?').get(dirName);
             if (!existsInDb) {
                try {
                  fs.rmSync(dirPath, { recursive: true, force: true });
                } catch(e) {}
             }
          }
        }
      }

      // 3. Expired sessions
      // We don't store standard sessions (we use JWTs), but if we had a sessions table or tokens table, we'd clear it here.
      // E.g., if we stored revoked JWTs in `revoked_tokens` table. 
      // We will leave this extensible.

      // 4. Audit logs (Only if explicitly configured)
      const auditRetention = parseInt(settings?.audit_retention_days || 0, 10);
      if (auditRetention > 0) {
        const res = db.prepare(`DELETE FROM audit_logs WHERE createdAt < unixepoch() - ?`).run(auditRetention * 86400);
        if (res.changes > 0) {
          logger.info(`[CleanupService] Removed ${res.changes} old audit logs.`);
        }
      }

      logger.info(`[CleanupService] Cleanup complete. Removed ${deletedJobsCount} old jobs.`);
    } catch (err) {
      logger.error(`[CleanupService] Cleanup failed: ${err.message}`);
    }
  }
};
