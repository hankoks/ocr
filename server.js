import express from 'express';
import cors from 'cors';
import { initDatabase, closeDatabase, getDb } from './backend/database.js';
import { requireApproved } from './backend/middleware/authMiddleware.js';
import authRoutes from './backend/routes/authRoutes.js';
import adminRoutes from './backend/routes/adminRoutes.js';
import { adminSettings } from './backend/services/adminSettings.js';
import { readFileSync, readdirSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));

// Load .env file
try {
  const envContent = readFileSync(join(__dirname, '.env'), 'utf-8');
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

const app = express();

// CORS: allow credentials (HttpOnly cookies) from Vite dev server
app.use(cors({
  origin: ['http://localhost:5173', 'http://127.0.0.1:5173'],
  credentials: true
}));
app.use(express.json({ limit: '50mb' }));

// ═══════════════════════════════════════════════════════════════════
//  DATABASE
// ═══════════════════════════════════════════════════════════════════

initDatabase();
adminSettings.init();

const PORT = 3001;

// ═══════════════════════════════════════════════════════════════════
//  AUTH ROUTES (public — no middleware)
// ═══════════════════════════════════════════════════════════════════

app.use('/api/auth', authRoutes);

// ═══════════════════════════════════════════════════════════════════
//  PUBLIC ROUTES (no auth required)
// ═══════════════════════════════════════════════════════════════════

import statusRoutes from './backend/routes/statusRoutes.js';

app.use('/api', statusRoutes);

// ═══════════════════════════════════════════════════════════════════
//  PROTECTED ROUTES (require approved user)
// ═══════════════════════════════════════════════════════════════════

import translateRoutes from './backend/routes/translateRoutes.js';
import ocrRoutes from './backend/routes/ocrRoutes.js';
import fontRoutes from './backend/routes/fontRoutes.js';
import projectRoutes from './backend/routes/projectRoutes.js';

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
        } catch(e) { console.error('[ActivityTrack]', e); }
      }
    }
  });
  next();
};

app.use('/api', requireApproved, trackActivity, translateRoutes);
app.use('/api', requireApproved, trackActivity, ocrRoutes);
app.use('/api', requireApproved, fontRoutes);
app.use('/api', requireApproved, trackActivity, projectRoutes);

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

// ═══════════════════════════════════════════════════════════════════
//  START SERVER
// ═══════════════════════════════════════════════════════════════════

import { getXaiKey } from './backend/services/grokService.js';
import { getOpenRouterKey, validateOpenRouterModels } from './backend/services/openRouterService.js';

const visionModel = process.env.GROK_VISION_MODEL || 'x-ai/grok-4.3';
const textModel = process.env.GROK_TEXT_MODEL || 'x-ai/grok-4.3';

validateOpenRouterModels(visionModel, textModel).then((isValid) => {
  if (!isValid) {
    console.error('[Server] Startup aborted due to invalid OpenRouter model configuration.');
    process.exit(1);
  }

  app.listen(PORT, () => {
    console.log(`[Server] Backend running on http://localhost:${PORT}`);
    console.log(`[Server] Validated OpenRouter models: ${visionModel} (Vision) / ${textModel} (Text)`);
    console.log(`[Server] Grok API key: ${getXaiKey() ? '✓ configured' : '✗ not set'}`);
    console.log(`[Server] OpenRouter API key: ${getOpenRouterKey() ? '✓ configured' : '✗ not set'}`);
    console.log(`[Server] Torii API key: ${process.env.TORII_API_KEY ? '✓ configured' : '✗ not set'}`);
    console.log(`[Server] Authentication: ✓ enabled (SQLite)`);
  });
});

// Graceful shutdown
process.on('SIGINT', () => { closeDatabase(); process.exit(0); });
process.on('SIGTERM', () => { closeDatabase(); process.exit(0); });
