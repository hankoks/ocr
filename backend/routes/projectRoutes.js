import express from 'express';
import multer from 'multer';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import crypto from 'crypto';
import jobQueue from '../services/jobQueue.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECTS_DIR = path.join(__dirname, '../projects');

// Ensure projects directory exists
if (!fs.existsSync(PROJECTS_DIR)) {
  fs.mkdirSync(PROJECTS_DIR, { recursive: true });
}

const router = express.Router();

// Multer config for file uploads
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    const { id, pageId } = req.params;
    const projectPath = path.join(PROJECTS_DIR, id);
    if (!fs.existsSync(projectPath)) {
      return cb(new Error("Project not found"), null);
    }
    const pageDir = path.join(projectPath, 'pages', pageId);
    if (!fs.existsSync(pageDir)) {
      return cb(new Error("Page not found"), null);
    }
    cb(null, pageDir);
  },
  filename: function (req, file, cb) {
    // Keep original filename or map based on form field
    const fieldName = req.body.type || 'original'; // 'original' or 'cleaned'
    const ext = path.extname(file.originalname) || '.png';
    cb(null, `${fieldName}${ext}`);
  }
});
const upload = multer({ storage: storage });

// GET all projects (Dashboard)
router.get('/projects', (req, res) => {
  try {
    const projects = [];
    const dirs = fs.readdirSync(PROJECTS_DIR);
    
    for (const dir of dirs) {
      const projectPath = path.join(PROJECTS_DIR, dir);
      if (fs.statSync(projectPath).isDirectory()) {
        const jsonPath = path.join(projectPath, 'project.json');
        if (fs.existsSync(jsonPath)) {
          const projectData = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
          projects.push({
            id: projectData.id,
            name: projectData.name,
            updatedAt: projectData.updatedAt,
            createdAt: projectData.createdAt,
            totalPages: projectData.totalPages || 0,
            bubblesCount: projectData.totalBubbles || 0
          });
        }
      }
    }
    
    // Sort by most recently updated
    projects.sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
    res.json({ projects });
  } catch (err) {
    console.error('[ProjectRoutes] GET /projects error:', err);
    res.status(500).json({ error: err.message });
  }
});

// POST new project
router.post('/projects', (req, res) => {
  try {
    const { name } = req.body;
    const projectId = crypto.randomUUID();
    const projectPath = path.join(PROJECTS_DIR, projectId);
    
    fs.mkdirSync(projectPath, { recursive: true });
    
    // Create initial page directory
    const pageId = 'page001';
    const pageDir = path.join(projectPath, 'pages', pageId);
    fs.mkdirSync(pageDir, { recursive: true });

    // Initial project metadata
    const projectData = {
      id: projectId,
      name: name || `Project ${projectId.substring(0, 6)}`,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      pages: [pageId],
      currentPageId: pageId,
      totalPages: 1,
      totalBubbles: 0
    };
    
    // Initial page metadata
    const pageData = {
      id: pageId,
      version: 1,
      originalImage: null,
      cleanImage: null,
      bubbles: [],
      pipeline: {
        ocrCompleted: false,
        translationCompleted: false,
        cleanCompleted: false
      },
      camera: { zoom: 1, panX: 0, panY: 0 },
      uiState: null
    };

    const projectTmp = path.join(projectPath, 'project.json.tmp');
    fs.writeFileSync(projectTmp, JSON.stringify(projectData, null, 2));
    fs.renameSync(projectTmp, path.join(projectPath, 'project.json'));
    
    const pageTmp = path.join(pageDir, 'page.json.tmp');
    fs.writeFileSync(pageTmp, JSON.stringify(pageData, null, 2));
    fs.renameSync(pageTmp, path.join(pageDir, 'page.json'));
    
    res.json(projectData);
  } catch (err) {
    console.error('[ProjectRoutes] POST /projects error:', err);
    res.status(500).json({ error: err.message });
  }
});

// GET single project state
router.get('/projects/:id', (req, res) => {
  try {
    const { id } = req.params;
    const jsonPath = path.join(PROJECTS_DIR, id, 'project.json');
    
    if (!fs.existsSync(jsonPath)) {
      return res.status(404).json({ error: 'Project not found' });
    }
    
    const projectData = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
    res.json(projectData);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST export batch job
router.post('/projects/:id/export-batch', async (req, res) => {
  try {
    const { id } = req.params;
    const jsonPath = path.join(PROJECTS_DIR, id, 'project.json');
    
    if (!fs.existsSync(jsonPath)) {
      return res.status(404).json({ error: 'Project not found' });
    }
    
    const { pageId } = req.body || {};
    const payload = { projectId: id };
    if (pageId) payload.pageId = pageId;

    const jobId = await jobQueue.enqueue({
      userId: req.user ? req.user.id : 1, // Fallback if auth is permissive
      projectId: id,
      type: 'export',
      payload
    });

    res.json({ jobId, status: 'queued' });
  } catch (err) {
    console.error('[ProjectRoutes] POST /projects/:id/export-batch error:', err);
    res.status(500).json({ error: err.message });
  }
});

// GET export zip file
router.get('/projects/:id/exports/:filename', (req, res) => {
  try {
    const { id, filename } = req.params;
    const filePath = path.join(PROJECTS_DIR, id, 'exports', filename);
    
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: 'Export file not found' });
    }
    
    res.download(filePath, filename);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT (Auto-save) project state
router.put('/projects/:id', (req, res) => {
  try {
    const { id } = req.params;
    const jsonPath = path.join(PROJECTS_DIR, id, 'project.json');
    
    if (!fs.existsSync(jsonPath)) {
      return res.status(404).json({ error: 'Project not found' });
    }
    
    const currentData = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
    const updatedData = {
      ...currentData,
      ...req.body,
      updatedAt: new Date().toISOString()
    };
    
    const tmpPath = jsonPath + '.tmp';
    fs.writeFileSync(tmpPath, JSON.stringify(updatedData, null, 2));
    fs.renameSync(tmpPath, jsonPath);
    
    res.json({ success: true, updatedAt: updatedData.updatedAt });
  } catch (err) {
    console.error('[ProjectRoutes] PUT /projects/:id error:', err);
    res.status(500).json({ error: err.message });
  }
});

// GET single page state
router.get('/projects/:id/pages/:pageId', (req, res) => {
  try {
    const { id, pageId } = req.params;
    const jsonPath = path.join(PROJECTS_DIR, id, 'pages', pageId, 'page.json');
    
    if (!fs.existsSync(jsonPath)) {
      return res.status(404).json({ error: 'Page not found' });
    }
    
    const pageData = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
    res.json(pageData);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT (Auto-save) page state
router.put('/projects/:id/pages/:pageId', (req, res) => {
  try {
    const { id, pageId } = req.params;
    const jsonPath = path.join(PROJECTS_DIR, id, 'pages', pageId, 'page.json');
    
    if (!fs.existsSync(jsonPath)) {
      return res.status(404).json({ error: 'Page not found' });
    }
    
    const currentData = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
    const clientVersion = req.body.version;
    const currentVersion = currentData.version || 1;

    // Check version conflict
    if (clientVersion !== undefined && clientVersion < currentVersion) {
      return res.status(409).json({ error: 'Conflict: The page has been updated by another process. Save rejected to prevent stale data overwrite.' });
    }

    const updatedData = {
      ...currentData,
      ...req.body,
      version: currentVersion + 1
    };
    
    const tmpPath = jsonPath + '.tmp';
    fs.writeFileSync(tmpPath, JSON.stringify(updatedData, null, 2));
    fs.renameSync(tmpPath, jsonPath);
    
    // Also update project.json aggregate totalBubbles
    const projJsonPath = path.join(PROJECTS_DIR, id, 'project.json');
    if (fs.existsSync(projJsonPath)) {
      const projectData = JSON.parse(fs.readFileSync(projJsonPath, 'utf8'));
      projectData.updatedAt = new Date().toISOString();
      
      // We don't recalculate totalBubbles across all pages here because reading all pages is slow.
      // The frontend should pass an explicit totalBubbles update to `PUT /projects/:id` if a bubble is added/removed.
      // Wait, let's keep totalBubbles update to frontend sending a PUT to /projects/:id when it changes.
      
      const tmpProjPath = projJsonPath + '.tmp';
      fs.writeFileSync(tmpProjPath, JSON.stringify(projectData, null, 2));
      fs.renameSync(tmpProjPath, projJsonPath);
    }
    
    res.json({ success: true, version: updatedData.version });
  } catch (err) {
    console.error('[ProjectRoutes] PUT /projects/:id/pages/:pageId error:', err);
    res.status(500).json({ error: err.message });
  }
});

// POST new page to project
router.post('/projects/:id/pages', (req, res) => {
  try {
    const { id } = req.params;
    const projJsonPath = path.join(PROJECTS_DIR, id, 'project.json');
    
    if (!fs.existsSync(projJsonPath)) {
      return res.status(404).json({ error: 'Project not found' });
    }
    
    const projectData = JSON.parse(fs.readFileSync(projJsonPath, 'utf8'));
    
    // Generate a collision-free pageId like page002.
    //
    // This used to be `pages.length + 1`, which reused an id whenever a page had
    // been deleted — the new page was then written straight into the existing
    // page's directory, overwriting its page.json and destroying that page's
    // bubbles and image references. Derive the next index from every id that
    // exists (in project.json AND on disk) instead.
    const pagesDir = path.join(PROJECTS_DIR, id, 'pages');
    const existingIds = new Set([
      ...(projectData.pages || []),
      ...(fs.existsSync(pagesDir) ? fs.readdirSync(pagesDir) : []),
    ]);

    let nextIndex = 1;
    for (const name of existingIds) {
      const match = /^page(\d+)$/.exec(name);
      if (match) nextIndex = Math.max(nextIndex, parseInt(match[1], 10) + 1);
    }

    let pageId = `page${String(nextIndex).padStart(3, '0')}`;
    while (existingIds.has(pageId)) {
      nextIndex++;
      pageId = `page${String(nextIndex).padStart(3, '0')}`;
    }

    const pageDir = path.join(PROJECTS_DIR, id, 'pages', pageId);

    // Never write into an existing page directory — fail loudly instead of
    // silently clobbering a page.
    if (fs.existsSync(pageDir)) {
      return res.status(500).json({ error: `Refusing to overwrite existing page "${pageId}".` });
    }
    fs.mkdirSync(pageDir, { recursive: true });
    
    const pageData = {
      id: pageId,
      version: 1,
      originalImage: null,
      cleanImage: null,
      bubbles: [],
      pipeline: {
        ocrCompleted: false,
        translationCompleted: false,
        cleanCompleted: false
      },
      camera: { zoom: 1, panX: 0, panY: 0 },
      uiState: null
    };
    
    const tmpPagePath = path.join(pageDir, 'page.json.tmp');
    fs.writeFileSync(tmpPagePath, JSON.stringify(pageData, null, 2));
    fs.renameSync(tmpPagePath, path.join(pageDir, 'page.json'));

    // Dedupe defensively — older builds could push an id that was already listed.
    projectData.pages = [...new Set([...(projectData.pages || []), pageId])];
    projectData.totalPages = projectData.pages.length;
    projectData.updatedAt = new Date().toISOString();
    
    const tmpProjPath = projJsonPath + '.tmp';
    fs.writeFileSync(tmpProjPath, JSON.stringify(projectData, null, 2));
    fs.renameSync(tmpProjPath, projJsonPath);
    
    res.json({ success: true, pageId, projectData });
  } catch (err) {
    console.error('[ProjectRoutes] POST /projects/:id/pages error:', err);
    res.status(500).json({ error: err.message });
  }
});

// POST upload file to project page (original or cleaned)
router.post('/projects/:id/pages/:pageId/upload', upload.single('file'), (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }
    
    const { id, pageId } = req.params;
    const jsonPath = path.join(PROJECTS_DIR, id, 'pages', pageId, 'page.json');
    const fieldName = req.body.type || 'original';
    
    if (fs.existsSync(jsonPath)) {
      const pageData = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
      if (fieldName === 'original') {
        pageData.originalImage = req.file.filename;
      } else if (fieldName === 'cleaned') {
        pageData.cleanImage = req.file.filename;
      }
      fs.writeFileSync(jsonPath, JSON.stringify(pageData, null, 2));
    }
    
    // Also update project.json timestamp
    const projJsonPath = path.join(PROJECTS_DIR, id, 'project.json');
    if (fs.existsSync(projJsonPath)) {
      const projectData = JSON.parse(fs.readFileSync(projJsonPath, 'utf8'));
      projectData.updatedAt = new Date().toISOString();
      fs.writeFileSync(projJsonPath, JSON.stringify(projectData, null, 2));
    }
    
    res.json({ success: true, filename: req.file.filename });
  } catch (err) {
    console.error('[ProjectRoutes] POST /projects/:id/pages/:pageId/upload error:', err);
    res.status(500).json({ error: err.message });
  }
});

// GET serve project file
router.get('/projects/:id/pages/:pageId/file/:filename', (req, res) => {
  try {
    const { id, pageId, filename } = req.params;
    // Prevent directory traversal
    const safeFilename = path.basename(filename);
    const filePath = path.join(PROJECTS_DIR, id, 'pages', pageId, safeFilename);
    
    if (!fs.existsSync(filePath)) {
      return res.status(404).send('File not found');
    }
    
    res.sendFile(filePath);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});
// DELETE page from project
router.delete('/projects/:id/pages/:pageId', (req, res) => {
  try {
    const { id, pageId } = req.params;
    const projJsonPath = path.join(PROJECTS_DIR, id, 'project.json');
    const pageDir = path.join(PROJECTS_DIR, id, 'pages', pageId);
    
    if (!fs.existsSync(projJsonPath)) {
      return res.status(404).json({ error: 'Project not found' });
    }
    
    // 1. Delete page directory
    if (fs.existsSync(pageDir)) {
      fs.rmSync(pageDir, { recursive: true, force: true });
    }
    
    // 2. Remove from project.json
    const projectData = JSON.parse(fs.readFileSync(projJsonPath, 'utf8'));
    projectData.pages = [...new Set((projectData.pages || []).filter(p => p !== pageId))];
    projectData.totalPages = projectData.pages.length;

    // Never leave currentPageId pointing at a page that no longer exists —
    // the client then requests a missing page, gets a 404, and renders an empty
    // project ("No pages to display").
    if (projectData.currentPageId === pageId) {
      projectData.currentPageId = projectData.pages[0] || null;
    }

    projectData.updatedAt = new Date().toISOString();
    
    const tmpProjPath = projJsonPath + '.tmp';
    fs.writeFileSync(tmpProjPath, JSON.stringify(projectData, null, 2));
    fs.renameSync(tmpProjPath, projJsonPath);
    
    res.json({ success: true, projectData });
  } catch (err) {
    console.error('[ProjectRoutes] DELETE /projects/:id/pages/:pageId error:', err);
    res.status(500).json({ error: err.message });
  }
});

// DELETE project
router.delete('/projects/:id', (req, res) => {
  try {
    const { id } = req.params;
    const projectPath = path.join(PROJECTS_DIR, id);
    
    if (fs.existsSync(projectPath)) {
      fs.rmSync(projectPath, { recursive: true, force: true });
    }
    
    res.json({ success: true });
  } catch (err) {
    console.error('[ProjectRoutes] DELETE /projects/:id error:', err);
    res.status(500).json({ error: err.message });
  }
});

// POST duplicate project
router.post('/projects/:id/duplicate', (req, res) => {
  try {
    const { id } = req.params;
    const srcPath = path.join(PROJECTS_DIR, id);
    
    if (!fs.existsSync(srcPath)) {
      return res.status(404).json({ error: 'Source project not found' });
    }
    
    const newId = crypto.randomUUID();
    const destPath = path.join(PROJECTS_DIR, newId);
    
    fs.cpSync(srcPath, destPath, { recursive: true });
    
    // Update the ID and name inside project.json
    const jsonPath = path.join(destPath, 'project.json');
    if (fs.existsSync(jsonPath)) {
      const projectData = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
      projectData.id = newId;
      projectData.name = projectData.name + ' (Copy)';
      projectData.createdAt = new Date().toISOString();
      projectData.updatedAt = new Date().toISOString();
      fs.writeFileSync(jsonPath, JSON.stringify(projectData, null, 2));
    }
    
    res.json({ success: true, id: newId });
  } catch (err) {
    console.error('[ProjectRoutes] POST /projects/:id/duplicate error:', err);
    res.status(500).json({ error: err.message });
  }
});

export default router;
