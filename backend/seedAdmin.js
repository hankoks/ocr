/**
 * ============================================
 *  LensOCR — Seed Admin Script
 * ============================================
 *
 * Creates (or updates) the initial admin user.
 * Idempotent: safe to run multiple times.
 *
 * Usage:
 *   node backend/seedAdmin.js
 *   node backend/seedAdmin.js --email admin@lensocr.com --password admin123 --name "Admin"
 */

import { initDatabase, getDb } from './database.js';
import { hashPassword } from './middleware/authMiddleware.js';
import crypto from 'crypto';

// Parse CLI args
const args = process.argv.slice(2);
function getArg(flag, defaultValue) {
  const idx = args.indexOf(flag);
  return idx !== -1 && args[idx + 1] ? args[idx + 1] : defaultValue;
}

const email = getArg('--email', 'admin@lensocr.com').trim().toLowerCase();
const password = getArg('--password', 'admin123');
const name = getArg('--name', 'Admin');

const ADMIN_PERMISSIONS = JSON.stringify({
  canOCR: true,
  canTranslate: true,
  canExport: true,
  canDeleteProjects: true,
  canManageUsers: true,
  canAccessAdmin: true
});

// Initialize database
initDatabase();
const db = getDb();

// Check if user already exists
const existing = db.prepare('SELECT id, role, status FROM users WHERE email = ?').get(email);

if (existing) {
  // Update existing user to admin + approved
  const { hash, salt } = hashPassword(password);
  db.prepare(`
    UPDATE users
    SET role = 'admin',
        status = 'approved',
        permissions = ?,
        passwordHash = ?,
        salt = ?,
        name = ?,
        updatedAt = unixepoch()
    WHERE id = ?
  `).run(ADMIN_PERMISSIONS, hash, salt, name, existing.id);

  console.log(`\n✅ Admin user updated:`);
  console.log(`   ID:       ${existing.id}`);
} else {
  // Create new admin user
  const userId = crypto.randomUUID();
  const { hash, salt } = hashPassword(password);

  db.prepare(`
    INSERT INTO users (id, name, email, passwordHash, salt, role, status, permissions)
    VALUES (?, ?, ?, ?, ?, 'admin', 'approved', ?)
  `).run(userId, name, email, hash, salt, ADMIN_PERMISSIONS);

  console.log(`\n✅ Admin user created:`);
  console.log(`   ID:       ${userId}`);
}

console.log(`   Email:    ${email}`);
console.log(`   Password: ${password}`);
console.log(`   Role:     admin`);
console.log(`   Status:   approved\n`);

process.exit(0);
