/**
 * ============================================
 *  LensOCR — SQLite Database (better-sqlite3)
 * ============================================
 *
 * Stores: users, sessions, audit_logs
 * Projects remain as JSON files — this module does NOT touch them.
 *
 * Usage:
 *   import { initDatabase, getDb } from './database.js';
 *   initDatabase();          // call once at server startup
 *   const db = getDb();      // get singleton instance
 */

import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, 'data');
const DB_PATH = path.join(DATA_DIR, 'lensocr.db');

let db = null;

/**
 * Get the singleton database instance.
 * @returns {import('better-sqlite3').Database}
 */
export function getDb() {
  if (!db) {
    throw new Error('[Database] Not initialized. Call initDatabase() first.');
  }
  return db;
}

/**
 * Initialize the SQLite database.
 * Creates tables if they don't exist. Safe to call multiple times.
 */
export function initDatabase() {
  if (db) return db;

  // Ensure data directory exists
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  db = new Database(DB_PATH);

  // Enable WAL mode for better concurrent read performance
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  // ═══ USERS ═══
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id            TEXT PRIMARY KEY,
      name          TEXT NOT NULL,
      email         TEXT UNIQUE NOT NULL,
      passwordHash  TEXT NOT NULL,
      salt          TEXT NOT NULL,
      role          TEXT NOT NULL DEFAULT 'employee',
      status        TEXT NOT NULL DEFAULT 'pending',
      permissions   TEXT NOT NULL DEFAULT '{}',
      approvedBy    TEXT,
      approvedAt    INTEGER,
      lastLogin     INTEGER,
      createdAt     INTEGER NOT NULL DEFAULT (unixepoch()),
      updatedAt     INTEGER NOT NULL DEFAULT (unixepoch())
    )
  `);

  // ═══ SESSIONS ═══
  db.exec(`
    CREATE TABLE IF NOT EXISTS sessions (
      id            TEXT PRIMARY KEY,
      userId        TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token         TEXT UNIQUE NOT NULL,
      ipAddress     TEXT,
      userAgent     TEXT,
      createdAt     INTEGER NOT NULL DEFAULT (unixepoch()),
      expiresAt     INTEGER NOT NULL
    )
  `);

  // ═══ AUDIT LOGS (immutable) ═══
  db.exec(`
    CREATE TABLE IF NOT EXISTS audit_logs (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      userId        TEXT,
      action        TEXT NOT NULL,
      targetType    TEXT,
      targetId      TEXT,
      details       TEXT,
      ipAddress     TEXT,
      createdAt     INTEGER NOT NULL DEFAULT (unixepoch())
    )
  `);

    // ==========================================
    // PHASE 3: BACKGROUND JOBS SCHEMA
    // ==========================================
    db.exec(`
      CREATE TABLE IF NOT EXISTS jobs (
        id TEXT PRIMARY KEY,
        userId INTEGER,
        projectId TEXT,
        type TEXT NOT NULL,
        status TEXT DEFAULT 'pending',
        progress INTEGER DEFAULT 0,
        progressMessage TEXT,
        payloadPath TEXT,
        result TEXT,
        error TEXT,
        retryCount INTEGER DEFAULT 0,
        createdAt INTEGER NOT NULL DEFAULT (unixepoch()),
        updatedAt INTEGER NOT NULL DEFAULT (unixepoch()),
        startedAt INTEGER,
        completedAt INTEGER,
        FOREIGN KEY (userId) REFERENCES users(id)
      )
    `);

  // ═══ SYSTEM SETTINGS ═══
  db.exec(`
    CREATE TABLE IF NOT EXISTS system_settings (
      key           TEXT PRIMARY KEY,
      value         TEXT NOT NULL,
      updatedAt     INTEGER NOT NULL DEFAULT (unixepoch())
    )
  `);

  // ═══ INDEXES ═══
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_sessions_token ON sessions(token);
    CREATE INDEX IF NOT EXISTS idx_sessions_userId ON sessions(userId);
    CREATE INDEX IF NOT EXISTS idx_sessions_expiresAt ON sessions(expiresAt);
    CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
    CREATE INDEX IF NOT EXISTS idx_users_status ON users(status);
    CREATE INDEX IF NOT EXISTS idx_audit_logs_userId ON audit_logs(userId);
    CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON audit_logs(action);
    CREATE INDEX IF NOT EXISTS idx_audit_logs_createdAt ON audit_logs(createdAt);
    CREATE INDEX IF NOT EXISTS idx_jobs_status ON jobs(status);
    CREATE INDEX IF NOT EXISTS idx_jobs_type ON jobs(type);
  `);

  // ═══ MIGRATIONS ═══
  // Safely add new columns if they don't exist
  try { db.exec(`ALTER TABLE users ADD COLUMN deletedAt INTEGER`); } catch (e) { /* ignore if exists */ }
  try { db.exec(`ALTER TABLE users ADD COLUMN deletedBy TEXT`); } catch (e) { /* ignore if exists */ }
  try { db.exec(`ALTER TABLE users ADD COLUMN lastActive INTEGER`); } catch (e) { /* ignore if exists */ }
  try { db.exec(`ALTER TABLE sessions ADD COLUMN lastActive INTEGER`); } catch (e) { /* ignore if exists */ }

  console.log(`[Database] SQLite initialized at ${DB_PATH}`);
  return db;
}

/**
 * Close the database connection gracefully.
 * Call on server shutdown.
 */
export function closeDatabase() {
  if (db) {
    db.close();
    db = null;
    console.log('[Database] Connection closed.');
  }
}
