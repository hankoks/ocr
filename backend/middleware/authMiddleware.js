/**
 * ============================================
 *  LensOCR — Authentication Middleware
 * ============================================
 *
 * Provides:
 *   requireAuth      — validates session cookie, attaches req.user
 *   requireApproved  — requireAuth + status === 'approved'
 *   requireAdmin     — requireAuth + role === 'admin'
 *   hashPassword      — crypto.scryptSync hashing
 *   verifyPassword    — compare password against stored hash
 *   rateLimit         — in-memory rate limiter factory
 */

import crypto from 'crypto';
import { getDb } from '../database.js';

// ─── Password Utilities ─────────────────────────────────────────

const SCRYPT_KEYLEN = 64;
const SCRYPT_COST = { N: 16384, r: 8, p: 1 };

/**
 * Hash a password with a random salt.
 * @param {string} password
 * @returns {{ hash: string, salt: string }}
 */
export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, SCRYPT_KEYLEN, SCRYPT_COST).toString('hex');
  return { hash, salt };
}

/**
 * Verify a password against stored hash and salt.
 * @param {string} password
 * @param {string} storedHash
 * @param {string} storedSalt
 * @returns {boolean}
 */
export function verifyPassword(password, storedHash, storedSalt) {
  const hash = crypto.scryptSync(password, storedSalt, SCRYPT_KEYLEN, SCRYPT_COST).toString('hex');
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(storedHash, 'hex'));
}

/**
 * Generate a secure session token.
 * @returns {string}
 */
export function generateToken() {
  return crypto.randomBytes(48).toString('hex');
}

// ─── Session Lookup ─────────────────────────────────────────────

/**
 * Look up a valid session by token. Returns the joined user or null.
 * @param {string} token
 * @returns {object|null}
 */
export function lookupSession(token) {
  const db = getDb();
  const now = Math.floor(Date.now() / 1000);

  const row = db.prepare(`
    SELECT
      u.id, u.name, u.email, u.role, u.status, u.permissions,
      s.id AS sessionId, s.expiresAt
    FROM sessions s
    JOIN users u ON u.id = s.userId
    WHERE s.token = ? AND s.expiresAt > ?
  `).get(token, now);

  return row || null;
}

// ─── Middleware ──────────────────────────────────────────────────

/**
 * Extract session token from HttpOnly cookie.
 * @param {import('express').Request} req
 * @returns {string|null}
 */
export function extractToken(req) {
  const cookieHeader = req.headers.cookie;
  if (!cookieHeader) return null;

  const cookies = cookieHeader.split(';').reduce((acc, c) => {
    const [key, ...val] = c.trim().split('=');
    acc[key] = val.join('=');
    return acc;
  }, {});

  return cookies['session_token'] || null;
}

/**
 * Require a valid authenticated session.
 * Attaches req.user on success.
 */
export function requireAuth(req, res, next) {
  const token = extractToken(req);
  if (!token) {
    return res.status(401).json({ error: 'Authentication required.' });
  }

  const session = lookupSession(token);
  if (!session) {
    // Clear the invalid cookie
    res.setHeader('Set-Cookie', 'session_token=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');
    return res.status(401).json({ error: 'Session expired or invalid.' });
  }

  req.user = {
    id: session.id,
    name: session.name,
    email: session.email,
    role: session.role,
    status: session.status,
    permissions: JSON.parse(session.permissions || '{}'),
    sessionId: session.sessionId
  };

  next();
}

/**
 * Require an authenticated AND approved user.
 * Returns specific messages for pending/rejected/disabled.
 */
export function requireApproved(req, res, next) {
  // First run requireAuth
  requireAuth(req, res, () => {
    const { status } = req.user;

    if (status === 'approved') return next();

    const messages = {
      pending: 'Your account is awaiting administrator approval.',
      rejected: 'Your account request has been rejected.',
      disabled: 'Your account has been disabled.'
    };

    return res.status(403).json({
      error: messages[status] || 'Access denied.',
      status
    });
  });
}

/**
 * Require an authenticated user with admin role.
 */
export function requireAdmin(req, res, next) {
  requireAuth(req, res, () => {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Forbidden. Admin access required.' });
    }
    next();
  });
}

// ─── Rate Limiter ───────────────────────────────────────────────

/**
 * Simple in-memory rate limiter.
 * @param {object} opts
 * @param {number} opts.windowMs   — time window in milliseconds
 * @param {number} opts.maxAttempts — max requests per window
 * @param {string} [opts.message]  — error message
 * @returns {import('express').RequestHandler}
 */
export function rateLimit({ windowMs = 60000, maxAttempts = 10, message = 'Too many requests. Please try again later.' } = {}) {
  const attempts = new Map(); // key(ip) → { count, resetAt }

  // Cleanup expired entries every 5 minutes
  setInterval(() => {
    const now = Date.now();
    for (const [key, val] of attempts) {
      if (now > val.resetAt) attempts.delete(key);
    }
  }, 5 * 60 * 1000).unref();

  return (req, res, next) => {
    const key = req.ip || req.connection.remoteAddress || 'unknown';
    const now = Date.now();

    let entry = attempts.get(key);
    if (!entry || now > entry.resetAt) {
      entry = { count: 0, resetAt: now + windowMs };
      attempts.set(key, entry);
    }

    entry.count++;

    if (entry.count > maxAttempts) {
      const retryAfter = Math.ceil((entry.resetAt - now) / 1000);
      res.setHeader('Retry-After', String(retryAfter));
      return res.status(429).json({ error: message });
    }

    next();
  };
}
