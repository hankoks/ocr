/**
 * ============================================
 *  LensOCR — Admin Settings Cache
 * ============================================
 *
 * In-memory cache for system_settings to avoid SQLite queries on every request.
 */

import { getDb } from '../database.js';

class AdminSettingsService {
  constructor() {
    this.cache = {
      maintenance_mode: false,
      allow_signup: true,
      default_ocr_engine: 'tesseract',
      default_translation_engine: 'ollama',
      max_concurrent_ocr: 2,
      max_concurrent_translation: 5,
      max_retries: 3,
      retry_delay_ms: 5000,
      job_retention_days: 7
    };
    this.initialized = false;
  }

  /**
   * Loads settings from SQLite into memory. Call once at startup.
   */
  init() {
    try {
      const db = getDb();
      const rows = db.prepare('SELECT key, value FROM system_settings').all();
      
      for (const row of rows) {
        if (row.key === 'maintenance_mode' || row.key === 'allow_signup') {
          this.cache[row.key] = row.value === 'true';
        } else {
          this.cache[row.key] = row.value;
        }
      }
      this.initialized = true;
      console.log('[AdminSettings] Loaded settings from database.');
    } catch (err) {
      console.error('[AdminSettings] Error initializing settings:', err);
    }
  }

  /**
   * Get all current settings.
   */
  getSettings() {
    if (!this.initialized) this.init();
    return this.cache;
  }

  /**
   * Update a specific setting in DB and cache.
   */
  updateSetting(key, value) {
    if (!this.initialized) this.init();
    
    const db = getDb();
    const strValue = typeof value === 'boolean' ? (value ? 'true' : 'false') : String(value);
    
    db.prepare(`
      INSERT INTO system_settings (key, value, updatedAt)
      VALUES (?, ?, unixepoch())
      ON CONFLICT(key) DO UPDATE SET value = excluded.value, updatedAt = unixepoch()
    `).run(key, strValue);
    
    this.cache[key] = value;
  }
}

export const adminSettings = new AdminSettingsService();
