import express from 'express';
import http from 'http';
import cors from 'cors';
import { validateEnvironment } from './backend/utils/envValidator.js';
validateEnvironment(); // Validate env before importing other modules
import { logger } from './backend/utils/logger.js';
import { initDatabase, closeDatabase, getDb } from './backend/database.js';
import { requireApproved } from './backend/middleware/authMiddleware.js';
import authRoutes from './backend/routes/authRoutes.js';
import adminRoutes from './backend/routes/adminRoutes.js';
import jobRoutes from './backend/routes/jobRoutes.js';
import { adminSettings } from './backend/services/adminSettings.js';
import jobQueue from './backend/services/jobQueue.js';
import { cleanupService } from './backend/services/cleanupService.js';
import { initSocket } from './backend/services/socketServer.js';
import { ocrHandler, translateHandler, exportBatchHandler, sfxTranslateHandler } from './backend/services/jobHandlers.js';
import { readFileSync, readdirSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));

// Env is loaded and validated by envValidator.js at the very top.

const app = express();
app.set('trust proxy', 1);

// CORS: allow credentials (HttpOnly cookies) from Vite dev server
app.use(cors({
  origin: ['http://localhost:5173', 'http://127.0.0.1:5173'],
  credentials: true
}));

// ═══════════════════════════════════════════════════════════════════
//  DATABASE & QUEUE
// ═══════════════════════════════════════════════════════════════════

initDatabase();
adminSettings.init();

jobQueue.registerHandler('ocr', ocrHandler);
jobQueue.registerHandler('translation', translateHandler);
jobQueue.registerHandler('export', exportBatchHandler);
jobQueue.registerHandler('sfx_translate', sfxTranslateHandler);
jobQueue.init();

app.use(express.json({ limit: '200mb' }));
app.use(express.urlencoded({ extended: true, limit: '200mb' }));

const PORT = process.env.PORT || 3002; // Updated to avoid conflict

// ═══════════════════════════════════════════════════════════════════
//  AUTH ROUTES (public — no middleware)
// ═══════════════════════════════════════════════════════════════════

app.use('/api/auth', authRoutes);

// ═══════════════════════════════════════════════════════════════════
//  PUBLIC ROUTES (no auth required)
// ═══════════════════════════════════════════════════════════════════

import statusRoutes from './backend/routes/statusRoutes.js';
import healthRoutes from './backend/routes/healthRoutes.js';

app.use('/api', statusRoutes);
app.use('/api', healthRoutes);

// ═══════════════════════════════════════════════════════════════════
//  PROTECTED ROUTES (require approved user)
// ═══════════════════════════════════════════════════════════════════

import translateRoutes from './backend/routes/translateRoutes.js';
import ocrRoutes from './backend/routes/ocrRoutes.js';
import fontRoutes from './backend/routes/fontRoutes.js';
import projectRoutes from './backend/routes/projectRoutes.js';
import sfxRoutes from './backend/routes/sfxRoutes.js';

// Activity tracking middleware
const trackActivity = (req, res, next) => {
  res.on('finish', () => {
    if (res.statusCode >= 200 && res.statusCode < 300 && req.user) {
      let action = null;
      if (req.method === 'POST' && req.path.includes('/projects') && !req.path.includes('/pages')) action = 'project_created';
      if (req.method === 'DELETE' && req.path.includes('/projects') && !req.path.includes('/pages')) action = 'project_deleted';
      if (req.method === 'POST' && req.path.includes('/translate')) action = 'translation_run';
      if (req.path.includes('/detect-bubbles') || req.path.includes('/torii') || req.path.includes('/grok/ocr')) action = 'ocr_run';

      if (action) {
        try {
          const db = getDb();
          db.prepare(`
            INSERT INTO audit_logs (userId, action, targetType, targetId, details, ipAddress, createdAt)
            VALUES (?, ?, ?, ?, ?, ?, unixepoch())
          `).run(req.user.id, action, 'system', req.path, '{}', req.ip);
        } catch(e) { logger.error('[ActivityTrack]', e); }
      }
    }
  });
  next();
};

app.use('/api', fontRoutes);
app.use('/api', requireApproved, trackActivity, translateRoutes);
app.use('/api', requireApproved, trackActivity, ocrRoutes);
app.use('/api', requireApproved, trackActivity, projectRoutes);
app.use('/api', requireApproved, trackActivity, sfxRoutes);
app.use('/api/v2/jobs', requireApproved, jobRoutes);

// ═══════════════════════════════════════════════════════════════════
//  ADMIN ROUTES (require admin)
// ═══════════════════════════════════════════════════════════════════

import { requireAdmin } from './backend/middleware/authMiddleware.js';

// Feature Flag check
app.use('/api/admin/v1', (req, res, next) => {
  if (process.env.VITE_ENABLE_ADMIN_PANEL !== 'true') {
    return res.status(404).json({ error: 'Not found.' });
  }
  next();
}, requireAdmin, adminRoutes);

// ═══════════════════════════════════════════════════════════════════
//  TEST IMAGES ROUTE
// ═══════════════════════════════════════════════════════════════════

const TEST_IMAGES_DIR = 'C:\\Users\\ELITE\\Downloads\\PineTools.com_2026-05-03_11h28m17s\\PineTools.com_files';
app.use('/test-images', express.static(TEST_IMAGES_DIR));

if (process.env.FONTS_DIR) {
  app.use('/fonts', express.static(process.env.FONTS_DIR));
}

app.get('/api/test-images', (req, res) => {
  try {
    const files = readdirSync(TEST_IMAGES_DIR)
      .filter(f => /\.(jpe?g|png|bmp|webp|tiff?)$/i.test(f))
      .sort();
    res.json({ files });
  } catch (err) {
    res.status(500).json({ error: err.message, files: [] });
  }
});

app.get('/api/projects/:projectId/pages/:pageId', (req, res) => {
  const { projectId, pageId } = req.params;
  const pagePath = path.join(__dirname, 'backend', 'projects', projectId, 'pages', pageId, 'page.json');
  if (fs.existsSync(pagePath)) {
    res.json(JSON.parse(fs.readFileSync(pagePath, 'utf8')));
  } else {
    res.status(404).json({ error: 'Page not found' });
  }
});

import { globalErrorHandler } from './backend/middleware/errorHandler.js';
app.use(globalErrorHandler);

// ═══════════════════════════════════════════════════════════════════
//  START SERVER
// ═══════════════════════════════════════════════════════════════════

import { getXaiKey } from './backend/services/grokService.js';
import { getOpenRouterKey, validateOpenRouterModels } from './backend/services/openRouterService.js';

const visionModel = process.env.GROK_VISION_MODEL || 'x-ai/grok-4.3';
const textModel = process.env.GROK_TEXT_MODEL || 'x-ai/grok-4.3';

validateOpenRouterModels(visionModel, textModel).then((isValid) => {
  if (!isValid) {
    logger.error('Startup aborted due to invalid OpenRouter model configuration.');
    process.exit(1);
  }

  // Production Startup Checklist
  const db = getDb();
  try {
    // 1. Verify DB is initialized
    db.prepare('SELECT 1 FROM sqlite_master').get();
    // 2. Verify admin exists
    const adminExists = db.prepare("SELECT 1 FROM users WHERE role COLLATE NOCASE = 'admin'").get();
    if (!adminExists) throw new Error('No Admin user found in database');
    // 3. Settings loaded
    if (!adminSettings.getSettings()) throw new Error('Admin settings failed to load');
    // 4. Cleanup scheduler
    cleanupService.start();
  } catch (err) {
    logger.error('Production Startup Checklist Failed:', err.message);
    process.exit(1);
  }

  const server = http.createServer(app);

  // SFX auto-translation holds one request open for as long as Riverflow takes
  // to answer — several minutes for a full template. Node 18+ defaults
  // requestTimeout to 300000ms, which killed those requests at exactly 5
  // minutes regardless of what the outbound axios timeout allowed. Keep this at
  // or above SFX_RIVERFLOW_TIMEOUT_MS or the browser's request dies first and
  // the upstream work is wasted.
  // 0 disables the cap entirely; we set a generous bound instead so a genuinely
  // stuck socket still gets reclaimed.
  server.requestTimeout = parseInt(process.env.SERVER_REQUEST_TIMEOUT_MS || '1200000', 10); // 20 min
  server.headersTimeout = 66000;   // Node default; headers still arrive promptly
  server.keepAliveTimeout = 65000;

  server.listen(PORT, () => {
    logger.info(`Backend running on http://localhost:${PORT}`);
    logger.info(`Validated OpenRouter models: ${visionModel} (Vision) / ${textModel} (Text)`);
    logger.info(`Grok API key: ${getXaiKey() ? '✓ configured' : '✗ not set'}`);
    logger.info(`OpenRouter API key: ${getOpenRouterKey() ? '✓ configured' : '✗ not set'}`);
    logger.info(`Torii API key: ${process.env.TORII_API_KEY ? '✓ configured' : '✗ not set'}`);
    logger.info(`SFX Image Model: ${process.env.SFX_IMAGE_MODEL || 'google/gemini-2.0-flash-exp:image (default)'}`);
    logger.info(`Authentication: ✓ enabled (SQLite)`);
    // Printed so a timeout failure can be diagnosed from the log without
    // guessing which of the two limits fired.
    logger.info(
      `Timeouts: server.requestTimeout=${server.requestTimeout}ms, ` +
      `Riverflow=${process.env.SFX_RIVERFLOW_TIMEOUT_MS || '900000'}ms`
    );
  });

  // Initialize Socket.IO
  initSocket(server);
});

// Graceful shutdown
process.on('SIGINT', () => { closeDatabase(); process.exit(0); });
process.on('SIGTERM', () => { closeDatabase(); process.exit(0); });
