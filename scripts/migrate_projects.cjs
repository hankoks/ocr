const fs = require('fs');
const path = require('path');

const PROJECTS_DIR = path.join(__dirname, '../backend/projects');

function migrateProjects() {
  if (!fs.existsSync(PROJECTS_DIR)) {
    console.log('No projects directory found.');
    return;
  }

  const dirs = fs.readdirSync(PROJECTS_DIR);
  let migratedCount = 0;
  let skippedCount = 0;

  for (const dir of dirs) {
    const projectPath = path.join(PROJECTS_DIR, dir);
    if (!fs.statSync(projectPath).isDirectory()) continue;

    const jsonPath = path.join(projectPath, 'project.json');
    if (!fs.existsSync(jsonPath)) continue;

    let projectData;
    try {
      projectData = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
    } catch (err) {
      console.error(`Failed to parse ${jsonPath}`, err);
      continue;
    }

    // Check if already migrated
    if (Array.isArray(projectData.pages)) {
      console.log(`[Skipped] Project "${projectData.name}" already migrated.`);
      skippedCount++;
      continue;
    }

    console.log(`[Migrating] Project "${projectData.name}"...`);

    // Create pages directory
    const pagesDir = path.join(projectPath, 'pages');
    if (!fs.existsSync(pagesDir)) {
      fs.mkdirSync(pagesDir, { recursive: true });
    }

    // Create page001 directory
    const page001Dir = path.join(pagesDir, 'page001');
    if (!fs.existsSync(page001Dir)) {
      fs.mkdirSync(page001Dir, { recursive: true });
    }

    // Move originalImage if exists
    let originalImageName = projectData.originalImage;
    if (originalImageName && fs.existsSync(path.join(projectPath, originalImageName))) {
      fs.renameSync(
        path.join(projectPath, originalImageName),
        path.join(page001Dir, originalImageName)
      );
    } else {
      originalImageName = null;
    }

    // Move cleanImage if exists
    let cleanImageName = projectData.cleanImage;
    if (cleanImageName && fs.existsSync(path.join(projectPath, cleanImageName))) {
      fs.renameSync(
        path.join(projectPath, cleanImageName),
        path.join(page001Dir, cleanImageName)
      );
    } else {
      cleanImageName = null;
    }

    // Create page.json
    const pageData = {
      id: 'page001',
      originalImage: originalImageName,
      cleanImage: cleanImageName,
      bubbles: projectData.bubbles || [],
      pipeline: projectData.pipeline || {
        ocrCompleted: false,
        translationCompleted: false,
        cleanCompleted: false
      },
      camera: projectData.camera || { zoom: 1, panX: 0, panY: 0 },
      uiState: projectData.uiState || null
    };

    fs.writeFileSync(path.join(page001Dir, 'page.json'), JSON.stringify(pageData, null, 2));

    // Update project.json
    const newProjectData = {
      id: projectData.id,
      name: projectData.name,
      pages: ['page001'],
      currentPageId: 'page001',
      totalPages: 1,
      totalBubbles: (projectData.bubbles || []).length,
      createdAt: projectData.createdAt,
      updatedAt: projectData.updatedAt
    };

    fs.writeFileSync(jsonPath, JSON.stringify(newProjectData, null, 2));
    
    console.log(`  -> Successfully migrated "${projectData.name}"`);
    migratedCount++;
  }

  console.log(`\nMigration complete. Migrated: ${migratedCount}, Skipped: ${skippedCount}`);
}

migrateProjects();
