import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

export function validateEnvironment() {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  
  // Load .env file
  try {
    const envContent = fs.readFileSync(path.join(process.cwd(), '.env'), 'utf-8');
    envContent.split('\n').forEach(line => {
      line = line.trim();
      if (!line || line.startsWith('#')) return;
      const eqIdx = line.indexOf('=');
      if (eqIdx > 0) {
        const key = line.substring(0, eqIdx).trim();
        const val = line.substring(eqIdx + 1).trim();
        if (!process.env[key]) process.env[key] = val;
      }
    });
  } catch (_) { /* .env not found */ }

  const requiredVars = [
    'JWT_SECRET'
  ];

  const missing = requiredVars.filter(v => !process.env[v]);
  
  if (missing.length > 0) {
    console.error(JSON.stringify({
      timestamp: new Date().toISOString(),
      level: 'error',
      message: `CRITICAL: Missing required environment variables: ${missing.join(', ')}`
    }));
    process.exit(1);
  }

  // Define required directories
  const dataDir = path.join(process.cwd(), 'backend', 'data');
  const requiredDirs = [
    dataDir,
    path.join(dataDir, 'tmp', 'jobs'),
    path.join(dataDir, 'backups'),
    path.join(dataDir, 'logs')
  ];

  requiredDirs.forEach(dir => {
    if (!fs.existsSync(dir)) {
      try {
        fs.mkdirSync(dir, { recursive: true });
      } catch (err) {
        console.error(JSON.stringify({
          timestamp: new Date().toISOString(),
          level: 'error',
          message: `CRITICAL: Failed to create required directory: ${dir}. Error: ${err.message}`
        }));
        process.exit(1);
      }
    }

    // Check writability
    try {
      fs.accessSync(dir, fs.constants.W_OK);
    } catch (err) {
      console.error(JSON.stringify({
        timestamp: new Date().toISOString(),
        level: 'error',
        message: `CRITICAL: Directory is not writable: ${dir}`
      }));
      process.exit(1);
    }
  });
}
