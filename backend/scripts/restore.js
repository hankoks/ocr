import fs from 'fs';
import path from 'path';

const BACKUP_DIR = path.join(process.cwd(), 'backend', 'data', 'backups');
const DB_PATH = path.join(process.cwd(), 'backend', 'data', 'lensocr.db');

function restoreBackup() {
  const args = process.argv.slice(2);
  if (args.length === 0) {
    console.error('Usage: npm run restore <backup-filename>');
    console.log('Available backups:');
    if (fs.existsSync(BACKUP_DIR)) {
      const files = fs.readdirSync(BACKUP_DIR).filter(f => f.endsWith('.db'));
      files.forEach(f => console.log(`  - ${f}`));
    }
    process.exit(1);
  }

  const filename = args[0];
  const backupFile = path.join(BACKUP_DIR, filename);

  if (!fs.existsSync(backupFile)) {
    console.error(`Error: Backup file not found: ${backupFile}`);
    process.exit(1);
  }

  // Backup current DB before restoring just in case
  if (fs.existsSync(DB_PATH)) {
    const safeBackup = DB_PATH + '.pre-restore.bak';
    fs.copyFileSync(DB_PATH, safeBackup);
    console.log(`Created safety backup of current DB at ${safeBackup}`);
  }

  try {
    fs.copyFileSync(backupFile, DB_PATH);
    console.log(`Successfully restored database from ${filename}`);
  } catch (err) {
    console.error(`Failed to restore database: ${err.message}`);
    process.exit(1);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  restoreBackup();
}
