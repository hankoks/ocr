import { getDb, initDatabase } from '../database.js';
import fs from 'fs';
import path from 'path';
import { logger } from '../utils/logger.js';
import { adminSettings } from '../services/adminSettings.js';
import Database from 'better-sqlite3';

export function createBackup() {
  const BACKUP_DIR = path.join(process.cwd(), 'backend', 'data', 'backups');
  if (!fs.existsSync(BACKUP_DIR)) {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
  }

  const date = new Date();
  const pad = (n) => n.toString().padStart(2, '0');
  const timestamp = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}-${pad(date.getHours())}-${pad(date.getMinutes())}`;
  const backupFile = path.join(BACKUP_DIR, `lensocr-${timestamp}.db`);

  try {
    const db = getDb();
    logger.info(`Starting database backup to ${backupFile}...`);
    
    // SQLite Online Backup API via better-sqlite3
    db.backup(backupFile)
      .then(() => {
        logger.info(`Backup successfully created: ${backupFile}`);
        
        // 6. Backup Verification
        try {
          const testDb = new Database(backupFile, { fileMustExist: true });
          testDb.prepare('SELECT 1 FROM users').get();
          testDb.close();
          logger.info(`Backup verified successfully: ${backupFile}`);
        } catch (verifyErr) {
          logger.error(`Backup verification failed for ${backupFile}. Marking as invalid. Error: ${verifyErr.message}`);
          fs.renameSync(backupFile, backupFile + '.invalid');
        }

        // Rotate backups
        rotateBackups(BACKUP_DIR);
      })
      .catch((err) => {
        logger.error(`Backup failed: ${err.message}`);
      });
  } catch (err) {
    logger.error(`Failed to initiate backup: ${err.message}`);
  }
}

function rotateBackups(backupDir) {
  try {
    const files = fs.readdirSync(backupDir)
      .filter(f => f.startsWith('lensocr-') && f.endsWith('.db'))
      .map(f => ({ name: f, path: path.join(backupDir, f), stat: fs.statSync(path.join(backupDir, f)) }))
      .sort((a, b) => b.stat.mtimeMs - a.stat.mtimeMs); // newest first

    // Configurable retention (default 30)
    let maxBackups = 30;
    try {
       const settings = adminSettings.getSettings();
       if (settings && settings.max_backups) maxBackups = settings.max_backups;
    } catch(e) {}

    if (files.length > maxBackups) {
      const toDelete = files.slice(maxBackups);
      toDelete.forEach(file => {
        fs.unlinkSync(file.path);
        logger.info(`Deleted old backup: ${file.name}`);
      });
    }
  } catch (err) {
    logger.error(`Failed to rotate backups: ${err.message}`);
  }
}

// Allow running directly from command line
if (import.meta.url === `file://${process.argv[1]}`) {
  initDatabase();
  adminSettings.init();
  createBackup();
  // process will exit when backup promise completes
}
