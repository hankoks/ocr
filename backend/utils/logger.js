import fs from 'fs';
import path from 'path';

const LOG_DIR = path.join(process.cwd(), 'backend', 'data', 'logs');

// Ensure log directory exists synchronously during module load
if (!fs.existsSync(LOG_DIR)) {
  fs.mkdirSync(LOG_DIR, { recursive: true });
}

function getLogFileName() {
  const date = new Date().toISOString().split('T')[0];
  return path.join(LOG_DIR, `app-${date}.log`);
}

function formatMessage(level, args, meta = {}) {
  const timestamp = new Date().toISOString();
  
  // Extract error stack if an Error object is passed
  const formattedArgs = args.map(arg => {
    if (arg instanceof Error) return arg.stack || arg.message;
    if (typeof arg === 'object') {
      try {
        return JSON.stringify(arg);
      } catch (e) {
        return '[Circular Object]';
      }
    }
    return arg;
  });

  const message = formattedArgs.join(' ');

  const logEntry = {
    timestamp,
    level,
    ...meta,
    message
  };

  return JSON.stringify(logEntry);
}

function writeLog(level, args, meta) {
  const logString = formatMessage(level, args, meta);
  
  // Output structured JSON to stdout
  if (level === 'error') {
    console.error(logString);
  } else if (level === 'warn') {
    console.warn(logString);
  } else {
    console.log(logString);
  }

  // Rolling file write (date-based)
  try {
    fs.appendFileSync(getLogFileName(), logString + '\n', 'utf8');
  } catch (err) {
    console.error(JSON.stringify({ timestamp: new Date().toISOString(), level: 'error', message: 'Failed to write to log file: ' + err.message }));
  }
}

export const logger = {
  info: (meta, ...args) => {
    if (typeof meta === 'string') {
      writeLog('info', [meta, ...args], {});
    } else {
      writeLog('info', args, meta);
    }
  },
  warn: (meta, ...args) => {
    if (typeof meta === 'string') {
      writeLog('warn', [meta, ...args], {});
    } else {
      writeLog('warn', args, meta);
    }
  },
  error: (meta, ...args) => {
    if (typeof meta === 'string') {
      writeLog('error', [meta, ...args], {});
    } else {
      writeLog('error', args, meta);
    }
  }
};
