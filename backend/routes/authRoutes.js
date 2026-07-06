/**
 * ============================================
 *  LensOCR — Auth Routes
 * ============================================
 *
 * POST /api/auth/signup   — register (status=pending)
 * POST /api/auth/login    — authenticate, check status, set cookie
 * POST /api/auth/logout   — clear session
 * GET  /api/auth/me       — current user profile
 */

import { Router } from 'express';
import crypto from 'crypto';
import { getDb } from '../database.js';
import {
  hashPassword,
  verifyPassword,
  generateToken,
  requireAuth,
  rateLimit
} from '../middleware/authMiddleware.js';

const router = Router();

// Default permissions for new employees
const DEFAULT_EMPLOYEE_PERMISSIONS = JSON.stringify({
  canOCR: true,
  canTranslate: true,
  canExport: true,
  canDeleteProjects: false,
  canManageUsers: false,
  canAccessAdmin: false
});

// Session duration: 24 hours
const SESSION_DURATION_SECONDS = 24 * 60 * 60;

// Cookie options
const COOKIE_OPTIONS = `HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_DURATION_SECONDS}`;

/**
 * Record an audit log entry.
 */
function auditLog(userId, action, { targetType, targetId, details, ipAddress } = {}) {
  try {
    const db = getDb();
    db.prepare(`
      INSERT INTO audit_logs (userId, action, targetType, targetId, details, ipAddress)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(
      userId || null,
      action,
      targetType || null,
      targetId || null,
      details ? JSON.stringify(details) : null,
      ipAddress || null
    );
  } catch (err) {
    console.error('[Audit] Failed to write log:', err.message);
  }
}

// ─── Rate Limiters ──────────────────────────────────────────────

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  maxAttempts: 10,
  message: 'Too many login attempts. Please try again in 15 minutes.'
});

const signupLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  maxAttempts: 5,
  message: 'Too many signup attempts. Please try again later.'
});

// ═══════════════════════════════════════════════════════════════
//  POST /api/auth/signup
// ═══════════════════════════════════════════════════════════════

router.post('/signup', signupLimiter, (req, res) => {
  try {
    const { name, email, password } = req.body;

    // Validation
    if (!name || typeof name !== 'string' || name.trim().length < 2) {
      return res.status(400).json({ error: 'Name is required (minimum 2 characters).' });
    }
    if (!email || typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'A valid email address is required.' });
    }
    if (!password || typeof password !== 'string' || password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters.' });
    }

    const db = getDb();
    const normalizedEmail = email.trim().toLowerCase();

    // Check if email already exists
    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(normalizedEmail);
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    // Create user
    const userId = crypto.randomUUID();
    const { hash, salt } = hashPassword(password);

    db.prepare(`
      INSERT INTO users (id, name, email, passwordHash, salt, role, status, permissions)
      VALUES (?, ?, ?, ?, ?, 'employee', 'pending', ?)
    `).run(userId, name.trim(), normalizedEmail, hash, salt, DEFAULT_EMPLOYEE_PERMISSIONS);

    // Audit log
    auditLog(userId, 'signup', {
      targetType: 'user',
      targetId: userId,
      details: { name: name.trim(), email: normalizedEmail },
      ipAddress: req.ip
    });

    console.log(`[Auth] New signup: ${normalizedEmail} (pending approval)`);

    return res.status(201).json({
      message: 'Your account has been created and is awaiting administrator approval.'
    });
  } catch (err) {
    console.error('[Auth] Signup error:', err);
    return res.status(500).json({ error: 'Internal server error.' });
  }
});

// ═══════════════════════════════════════════════════════════════
//  POST /api/auth/login
// ═══════════════════════════════════════════════════════════════

router.post('/login', loginLimiter, (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    const db = getDb();
    const normalizedEmail = email.trim().toLowerCase();

    // Find user
    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(normalizedEmail);
    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    // Verify password
    if (!verifyPassword(password, user.passwordHash, user.salt)) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    // Check status
    const statusMessages = {
      pending: 'Your account is awaiting administrator approval.',
      rejected: 'Your account request has been rejected.',
      disabled: 'Your account has been disabled.'
    };

    if (user.status !== 'approved') {
      return res.status(403).json({
        error: statusMessages[user.status] || 'Access denied.',
        status: user.status
      });
    }

    // Create session
    const sessionId = crypto.randomUUID();
    const token = generateToken();
    const now = Math.floor(Date.now() / 1000);
    const expiresAt = now + SESSION_DURATION_SECONDS;

    db.prepare(`
      INSERT INTO sessions (id, userId, token, ipAddress, userAgent, createdAt, expiresAt)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(sessionId, user.id, token, req.ip, req.headers['user-agent'] || '', now, expiresAt);

    // Update last login
    db.prepare('UPDATE users SET lastLogin = ?, updatedAt = ? WHERE id = ?')
      .run(now, now, user.id);

    // Audit log
    auditLog(user.id, 'login', {
      targetType: 'session',
      targetId: sessionId,
      details: { userAgent: req.headers['user-agent'] },
      ipAddress: req.ip
    });

    // Set HttpOnly cookie
    res.setHeader('Set-Cookie', `session_token=${token}; ${COOKIE_OPTIONS}`);

    console.log(`[Auth] Login: ${normalizedEmail}`);

    return res.json({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        status: user.status,
        permissions: JSON.parse(user.permissions || '{}')
      }
    });
  } catch (err) {
    console.error('[Auth] Login error:', err);
    return res.status(500).json({ error: 'Internal server error.' });
  }
});

// ═══════════════════════════════════════════════════════════════
//  POST /api/auth/logout
// ═══════════════════════════════════════════════════════════════

router.post('/logout', requireAuth, (req, res) => {
  try {
    const db = getDb();

    // Delete session
    db.prepare('DELETE FROM sessions WHERE id = ?').run(req.user.sessionId);

    // Audit log
    auditLog(req.user.id, 'logout', {
      targetType: 'session',
      targetId: req.user.sessionId,
      ipAddress: req.ip
    });

    // Clear cookie
    res.setHeader('Set-Cookie', 'session_token=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');

    console.log(`[Auth] Logout: ${req.user.email}`);

    return res.json({ message: 'Logged out successfully.' });
  } catch (err) {
    console.error('[Auth] Logout error:', err);
    return res.status(500).json({ error: 'Internal server error.' });
  }
});

// ═══════════════════════════════════════════════════════════════
//  GET /api/auth/me
// ═══════════════════════════════════════════════════════════════

router.get('/me', requireAuth, (req, res) => {
  return res.json({
    user: {
      id: req.user.id,
      name: req.user.name,
      email: req.user.email,
      role: req.user.role,
      status: req.user.status,
      permissions: req.user.permissions
    }
  });
});

export default router;
