/**
 * ============================================
 *  LensOCR — Admin Routes (v1)
 * ============================================
 *
 * All routes mounted under /api/admin/v1
 * All protected by requireAdmin middleware.
 */

import express from 'express';
import { getDb } from '../database.js';
import { adminSettings } from '../services/adminSettings.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const router = express.Router();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECTS_DIR = path.join(__dirname, '../../backend/projects');

// ─── Helpers ────────────────────────────────────────────────────────

const respond = (res, data = {}) => res.json({ success: true, data });
const respondError = (res, error, status = 400) => res.status(status).json({ success: false, error });

function logAudit(db, userId, action, targetType, targetId, details, ipAddress) {
  db.prepare(`
    INSERT INTO audit_logs (userId, action, targetType, targetId, details, ipAddress, createdAt)
    VALUES (?, ?, ?, ?, ?, ?, unixepoch())
  `).run(userId, action, targetType, targetId, JSON.stringify(details), ipAddress);
}

// ─── Stats & Dashboard ──────────────────────────────────────────────

router.get('/stats', (req, res) => {
  try {
    const db = getDb();
    const stats = {
      users: { approved: 0, pending: 0, rejected: 0, disabled: 0 },
      activeSessions: 0,
      totalProjects: 0,
    };

    // User stats (ignore deleted)
    const userRows = db.prepare(`SELECT status, COUNT(*) as count FROM users WHERE deletedAt IS NULL GROUP BY status`).all();
    for (const r of userRows) {
      if (stats.users[r.status] !== undefined) stats.users[r.status] = r.count;
    }

    // Active sessions
    const sessionRow = db.prepare(`SELECT COUNT(DISTINCT userId) as count FROM sessions WHERE expiresAt > unixepoch()`).get();
    stats.activeSessions = sessionRow.count;

    // Cache total projects (fast directory read, not deep scan)
    if (fs.existsSync(PROJECTS_DIR)) {
      stats.totalProjects = fs.readdirSync(PROJECTS_DIR).filter(f => f.endsWith('.json')).length;
    }

    // Daily usage arrays for charts (simplified)
    // We would group by strftime('%Y-%m-%d', datetime(createdAt, 'unixepoch')) but for simplicity return aggregates
    const ocrUsage = db.prepare(`SELECT COUNT(*) as count FROM audit_logs WHERE action = 'ocr_run'`).get().count;
    const translationUsage = db.prepare(`SELECT COUNT(*) as count FROM audit_logs WHERE action = 'translation_run'`).get().count;
    const exportUsage = db.prepare(`SELECT COUNT(*) as count FROM audit_logs WHERE action = 'export_run'`).get().count;

    stats.usage = { ocrUsage, translationUsage, exportUsage };

    respond(res, stats);
  } catch (err) {
    respondError(res, err.message, 500);
  }
});

// ─── Users ──────────────────────────────────────────────────────────

router.get('/users', (req, res) => {
  try {
    const db = getDb();
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit) || 20));
    const offset = (page - 1) * limit;
    
    let query = `SELECT id, name, email, role, status, createdAt, lastLogin, lastActive FROM users WHERE deletedAt IS NULL`;
    const params = [];

    if (req.query.search) {
      query += ` AND (name LIKE ? OR email LIKE ?)`;
      params.push(`%${req.query.search}%`, `%${req.query.search}%`);
    }
    if (req.query.status) {
      query += ` AND status = ?`;
      params.push(req.query.status);
    }
    if (req.query.role) {
      query += ` AND role = ?`;
      params.push(req.query.role);
    }

    // Total count
    const totalRow = db.prepare(`SELECT COUNT(*) as total FROM (${query})`).get(...params);
    const total = totalRow.total;

    // Fetch data
    query += ` ORDER BY createdAt DESC LIMIT ? OFFSET ?`;
    params.push(limit, offset);
    
    const users = db.prepare(query).all(...params);

    respond(res, {
      items: users,
      pagination: { total, page, limit, totalPages: Math.ceil(total / limit) }
    });
  } catch (err) {
    respondError(res, err.message, 500);
  }
});

router.post('/users/:id/:action', (req, res) => {
  try {
    const db = getDb();
    const { id } = req.params;
    const action = req.params.action; // approve, reject, disable, reactivate, logout
    const adminId = req.user.id;

    if (id === adminId && (action === 'disable' || action === 'reject')) {
      return respondError(res, 'Cannot disable yourself.');
    }

    db.transaction(() => {
      if (action === 'approve') {
        db.prepare(`UPDATE users SET status = 'approved', approvedBy = ?, approvedAt = unixepoch() WHERE id = ?`).run(adminId, id);
      } else if (action === 'reject') {
        db.prepare(`UPDATE users SET status = 'rejected' WHERE id = ?`).run(id);
      } else if (action === 'disable') {
        // Last admin check
        const adminCount = db.prepare(`SELECT COUNT(*) as count FROM users WHERE role = 'admin' AND status = 'approved' AND deletedAt IS NULL`).get().count;
        const target = db.prepare(`SELECT role FROM users WHERE id = ?`).get(id);
        if (target && target.role === 'admin' && adminCount <= 1) {
          throw new Error('Cannot disable the last active administrator.');
        }
        db.prepare(`UPDATE users SET status = 'disabled' WHERE id = ?`).run(id);
        db.prepare(`DELETE FROM sessions WHERE userId = ?`).run(id); // Force logout
      } else if (action === 'reactivate') {
        db.prepare(`UPDATE users SET status = 'approved' WHERE id = ?`).run(id);
      } else if (action === 'logout') {
        db.prepare(`DELETE FROM sessions WHERE userId = ?`).run(id);
      } else {
        throw new Error('Invalid action.');
      }

      logAudit(db, adminId, `user_${action}`, 'user', id, {}, req.ip);
    })();

    respond(res, { message: `User ${action} successful.` });
  } catch (err) {
    respondError(res, err.message, 500);
  }
});

router.put('/users/:id/role', (req, res) => {
  try {
    const db = getDb();
    const { id } = req.params;
    const { role } = req.body;
    const adminId = req.user.id;

    if (role !== 'admin' && role !== 'employee') return respondError(res, 'Invalid role.');
    if (id === adminId && role === 'employee') return respondError(res, 'Cannot demote yourself.');

    db.transaction(() => {
      const adminCount = db.prepare(`SELECT COUNT(*) as count FROM users WHERE role = 'admin' AND status = 'approved' AND deletedAt IS NULL`).get().count;
      const target = db.prepare(`SELECT role FROM users WHERE id = ?`).get(id);
      
      if (target && target.role === 'admin' && role === 'employee' && adminCount <= 1) {
        throw new Error('Cannot demote the last active administrator.');
      }

      db.prepare(`UPDATE users SET role = ? WHERE id = ?`).run(role, id);
      logAudit(db, adminId, 'user_role_change', 'user', id, { newRole: role }, req.ip);
    })();

    respond(res, { message: 'Role updated.' });
  } catch (err) {
    respondError(res, err.message, 500);
  }
});

router.delete('/users/:id', (req, res) => {
  try {
    const db = getDb();
    const { id } = req.params;
    const adminId = req.user.id;

    if (id === adminId) return respondError(res, 'Cannot delete yourself.');

    db.transaction(() => {
      const adminCount = db.prepare(`SELECT COUNT(*) as count FROM users WHERE role = 'admin' AND status = 'approved' AND deletedAt IS NULL`).get().count;
      const target = db.prepare(`SELECT role FROM users WHERE id = ?`).get(id);
      
      if (target && target.role === 'admin' && adminCount <= 1) {
        throw new Error('Cannot delete the last active administrator.');
      }

      db.prepare(`UPDATE users SET deletedAt = unixepoch(), deletedBy = ? WHERE id = ?`).run(adminId, id);
      db.prepare(`DELETE FROM sessions WHERE userId = ?`).run(id); // Log out immediately
      logAudit(db, adminId, 'user_deleted', 'user', id, {}, req.ip);
    })();

    respond(res, { message: 'User soft-deleted successfully.' });
  } catch (err) {
    respondError(res, err.message, 500);
  }
});

// User Profile Stats
router.get('/users/:id/profile', (req, res) => {
  try {
    const db = getDb();
    const { id } = req.params;

    const user = db.prepare(`SELECT id, name, email, role, status, createdAt, lastLogin, lastActive FROM users WHERE id = ?`).get(id);
    if (!user) return respondError(res, 'User not found.', 404);

    const stats = {
      ocrJobs: db.prepare(`SELECT COUNT(*) as count FROM audit_logs WHERE userId = ? AND action = 'ocr_run'`).get(id).count,
      translationJobs: db.prepare(`SELECT COUNT(*) as count FROM audit_logs WHERE userId = ? AND action = 'translation_run'`).get(id).count,
      exportJobs: db.prepare(`SELECT COUNT(*) as count FROM audit_logs WHERE userId = ? AND action = 'export_run'`).get(id).count,
      totalProjects: db.prepare(`SELECT COUNT(*) as count FROM audit_logs WHERE userId = ? AND action = 'project_created'`).get(id).count,
    };

    respond(res, { profile: user, metrics: stats });
  } catch (err) {
    respondError(res, err.message, 500);
  }
});

// ─── Logs & Activity ────────────────────────────────────────────────

router.get('/logs', (req, res) => {
  try {
    const db = getDb();
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = req.query.export === 'csv' ? 10000 : Math.min(100, Math.max(1, parseInt(req.query.limit) || 20));
    const offset = (page - 1) * limit;

    const { search, actionFilter, startDate, endDate } = req.query;

    let query = `SELECT l.*, u.email as userEmail FROM audit_logs l LEFT JOIN users u ON l.userId = u.id WHERE l.action NOT IN ('ocr_run', 'translation_run', 'export_run')`;
    const params = [];

    if (search) {
      query += ` AND (u.email LIKE ? OR l.action LIKE ? OR l.details LIKE ?)`;
      params.push(`%${search}%`, `%${search}%`, `%${search}%`);
    }
    if (actionFilter) {
      query += ` AND l.action = ?`;
      params.push(actionFilter);
    }
    if (startDate) {
      query += ` AND l.createdAt >= ?`;
      params.push(startDate);
    }
    if (endDate) {
      query += ` AND l.createdAt <= ?`;
      params.push(endDate);
    }

    const total = db.prepare(`SELECT COUNT(*) as total FROM (${query})`).get(...params).total;

    query += ` ORDER BY l.createdAt DESC LIMIT ? OFFSET ?`;
    params.push(limit, offset);

    const logs = db.prepare(query).all(...params);

    if (req.query.export === 'csv') {
      const csv = ['ID,User,Action,IP,Date,Details'];
      logs.forEach(l => {
        csv.push(`"${l.id}","${l.userEmail || l.userId}","${l.action}","${l.ipAddress}","${l.createdAt}","${(l.details || '').replace(/"/g, '""')}"`);
      });
      res.header('Content-Type', 'text/csv');
      res.attachment('audit_logs.csv');
      return res.send(csv.join('\n'));
    }

    respond(res, {
      items: logs,
      pagination: { total, page, limit, totalPages: Math.ceil(total / limit) }
    });
  } catch (err) {
    respondError(res, err.message, 500);
  }
});

router.get('/activity', (req, res) => {
  try {
    const db = getDb();
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = req.query.export === 'csv' ? 10000 : Math.min(100, Math.max(1, parseInt(req.query.limit) || 20));
    const offset = (page - 1) * limit;
    
    const { search, actionFilter, startDate, endDate } = req.query;

    let query = `SELECT l.*, u.email as userEmail FROM audit_logs l LEFT JOIN users u ON l.userId = u.id WHERE l.action IN ('ocr_run', 'translation_run', 'export_run', 'project_created', 'project_deleted')`;
    const params = [];

    if (search) {
      query += ` AND (u.email LIKE ? OR l.action LIKE ?)`;
      params.push(`%${search}%`, `%${search}%`);
    }
    if (actionFilter) {
      query += ` AND l.action = ?`;
      params.push(actionFilter);
    }
    if (startDate) {
      query += ` AND l.createdAt >= ?`;
      params.push(startDate);
    }
    if (endDate) {
      query += ` AND l.createdAt <= ?`;
      params.push(endDate);
    }

    const total = db.prepare(`SELECT COUNT(*) as total FROM (${query})`).get(...params).total;

    query += ` ORDER BY l.createdAt DESC LIMIT ? OFFSET ?`;
    params.push(limit, offset);

    const logs = db.prepare(query).all(...params);
    
    if (req.query.export === 'csv') {
      const csv = ['ID,User,Action,IP,Date,Details'];
      logs.forEach(l => {
        csv.push(`"${l.id}","${l.userEmail || l.userId}","${l.action}","${l.ipAddress}","${l.createdAt}","${(l.details || '').replace(/"/g, '""')}"`);
      });
      res.header('Content-Type', 'text/csv');
      res.attachment('activity_logs.csv');
      return res.send(csv.join('\n'));
    }

    respond(res, {
      items: logs,
      pagination: { total, page, limit, totalPages: Math.ceil(total / limit) }
    });
  } catch (err) {
    respondError(res, err.message, 500);
  }
});

// ─── Sessions ───────────────────────────────────────────────────────

router.get('/sessions', (req, res) => {
  try {
    const db = getDb();
    // Active in last 5 minutes
    const fiveMinsAgo = Math.floor(Date.now() / 1000) - 300;
    
    const active = db.prepare(`
      SELECT s.ipAddress, s.userAgent, s.lastActive, u.email, u.name 
      FROM sessions s
      JOIN users u ON s.userId = u.id
      WHERE s.lastActive > ? AND s.expiresAt > unixepoch()
      ORDER BY s.lastActive DESC
    `).all(fiveMinsAgo);

    respond(res, { active });
  } catch (err) {
    respondError(res, err.message, 500);
  }
});

// ─── Projects ───────────────────────────────────────────────────────

router.get('/projects', (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit) || 20));
    const offset = (page - 1) * limit;

    if (!fs.existsSync(PROJECTS_DIR)) {
      return respond(res, { items: [], pagination: { total: 0, page, limit, totalPages: 0 } });
    }

    const files = fs.readdirSync(PROJECTS_DIR).filter(f => f.endsWith('.json'));
    const total = files.length;
    
    // Simple stat to get dates if we want to sort by modified, but readdir is arbitrary.
    // For large scale, we read file stats to sort, but that's heavy. 
    // We'll just slice the array, then read the JSON for the slice.
    
    // Sort by modified time descending
    const sortedFiles = files.map(file => {
      const stats = fs.statSync(path.join(PROJECTS_DIR, file));
      return { file, mtime: stats.mtime.getTime() };
    }).sort((a, b) => b.mtime - a.mtime);

    const slice = sortedFiles.slice(offset, offset + limit);
    const items = [];

    for (const { file } of slice) {
      try {
        const content = fs.readFileSync(path.join(PROJECTS_DIR, file), 'utf-8');
        const proj = JSON.parse(content);
        items.push({
          id: proj.id || file.replace('.json', ''),
          name: proj.name || 'Untitled',
          createdAt: proj.createdAt || null,
          updatedAt: proj.updatedAt || null,
          owner: proj.owner || 'Unassigned',
          status: proj.status || 'Active',
          totalBubbles: proj.totalBubbles || 0,
          totalPages: proj.totalPages || 0
        });
      } catch (err) {
        // Skip corrupted
      }
    }

    respond(res, {
      items,
      pagination: { total, page, limit, totalPages: Math.ceil(total / limit) }
    });
  } catch (err) {
    respondError(res, err.message, 500);
  }
});

// ─── Notifications ──────────────────────────────────────────────────

router.get('/notifications', (req, res) => {
  try {
    const db = getDb();
    // Very simple dynamic notification generator from recent logs
    const recentLogs = db.prepare(`
      SELECT action, createdAt, details 
      FROM audit_logs 
      WHERE action IN ('signup', 'user_disabled', 'settings_changed', 'login_failed')
      ORDER BY createdAt DESC LIMIT 10
    `).all();

    respond(res, { notifications: recentLogs });
  } catch (err) {
    respondError(res, err.message, 500);
  }
});

// ─── Settings ───────────────────────────────────────────────────────

router.get('/settings', (req, res) => {
  try {
    respond(res, { settings: adminSettings.getSettings() });
  } catch (err) {
    respondError(res, err.message, 500);
  }
});

router.put('/settings', (req, res) => {
  try {
    const db = getDb();
    const newSettings = req.body.settings;
    
    db.transaction(() => {
      for (const [key, value] of Object.entries(newSettings)) {
        adminSettings.updateSetting(key, value);
      }
      logAudit(db, req.user.id, 'settings_changed', 'system', 'settings', newSettings, req.ip);
    })();
    
    respond(res, { message: 'Settings updated successfully.', settings: adminSettings.getSettings() });
  } catch (err) {
    respondError(res, err.message, 500);
  }
});

// ==========================================
// QUEUE METRICS
// ==========================================

router.get('/queue', (req, res) => {
  try {
    const db = getDb();
    const todaySeconds = Math.floor(Date.now() / 1000) - 86400; // last 24h for "today" stats
    
    // Status counts
    const counts = db.prepare(`SELECT status, COUNT(*) as c FROM jobs GROUP BY status`).all();
    const statusMap = { pending: 0, processing: 0, completed: 0, failed: 0, cancelled: 0 };
    counts.forEach(row => { statusMap[row.status] = row.c; });

    // Today stats
    const completedToday = db.prepare(`SELECT COUNT(*) as c FROM jobs WHERE status = 'completed' AND updatedAt >= ?`).get(todaySeconds).c;
    const failedToday = db.prepare(`SELECT COUNT(*) as c FROM jobs WHERE status = 'failed' AND updatedAt >= ?`).get(todaySeconds).c;

    // Retry counts
    const totalRetries = db.prepare(`SELECT SUM(retryCount) as s FROM jobs WHERE retryCount > 0`).get().s || 0;

    // Averages (using SQLite AVG and unixepoch timestamps)
    // Queue Wait Time = startedAt - createdAt
    // Processing Time = completedAt - startedAt
    const avgWait = db.prepare(`SELECT AVG(startedAt - createdAt) as avgWait FROM jobs WHERE startedAt IS NOT NULL`).get().avgWait || 0;
    
    const avgProcessing = db.prepare(`
      SELECT type, AVG(completedAt - startedAt) as avgProc 
      FROM jobs 
      WHERE status = 'completed' AND startedAt IS NOT NULL AND completedAt IS NOT NULL
      GROUP BY type
    `).all();

    let avgOcrProcessing = 0;
    let avgTranslationProcessing = 0;
    avgProcessing.forEach(row => {
      if (row.type === 'ocr') avgOcrProcessing = row.avgProc;
      if (row.type === 'translation') avgTranslationProcessing = row.avgProc;
    });

    const avgProcessingOverall = db.prepare(`
      SELECT AVG(completedAt - startedAt) as avgProc 
      FROM jobs 
      WHERE status = 'completed' AND startedAt IS NOT NULL AND completedAt IS NOT NULL
    `).get().avgProc || 0;

    respond(res, {
      statusMap,
      completedToday,
      failedToday,
      totalRetries,
      avgWaitTime: Math.round(avgWait),
      avgProcessingTime: Math.round(avgProcessingOverall),
      avgOcrTime: Math.round(avgOcrProcessing),
      avgTranslationTime: Math.round(avgTranslationProcessing)
    });
  } catch (err) {
    respondError(res, err.message, 500);
  }
});

export default router;
