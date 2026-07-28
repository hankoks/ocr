import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { ZipArchive } from 'archiver';
import puppeteer from 'puppeteer';

import { createCanvas, loadImage } from 'canvas';
import crypto from 'crypto';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECTS_DIR = path.join(__dirname, '..', 'projects');

/**
 * Executes a batch export for a project using a point-in-time snapshot of the state.
 */
export async function runBatchExport(projectId, updateProgress, targetPageId = null) {
  console.log(`[Export] Handler started for project ${projectId}`);
  
  let browser = null;

  try {
    const projectPath = path.join(PROJECTS_DIR, projectId);
    
    console.log(`[Export] Verifying project path: ${projectPath}`);
    if (!fs.existsSync(projectPath)) {
      throw new Error('Project not found');
    }

    updateProgress(5, 'Creating snapshot of project state...');
    console.log("[Export] Loading project metadata...");

    // 1. Snapshot State
    const projJsonPath = path.join(projectPath, 'project.json');
    const projectMeta = JSON.parse(fs.readFileSync(projJsonPath, 'utf8'));
    let pageIds = projectMeta.pages || [];
    if (targetPageId && pageIds.includes(targetPageId)) {
      pageIds = [targetPageId];
    }


    if (pageIds.length === 0) {
      throw new Error('No pages to export');
    }

    const pagesSnapshot = [];
    console.log(`[Export] Reading ${pageIds.length} page(s) into memory snapshot...`);
    for (const pageId of pageIds) {
      const pageJsonPath = path.join(projectPath, 'pages', pageId, 'page.json');
      console.log(`[Export] Reading page.json for ${pageId}...`);
      if (fs.existsSync(pageJsonPath)) {
        pagesSnapshot.push({
          id: pageId,
          data: JSON.parse(fs.readFileSync(pageJsonPath, 'utf8')),
          dir: path.join(projectPath, 'pages', pageId)
        });
      } else {
        console.warn(`[Export] Page ${pageId} not found, skipping in snapshot.`);
      }
    }

    // Launch Puppeteer browser instance (one per batch)
    updateProgress(8, 'Launching render engine...');
    
    // Add multiple fallback paths for Chrome on Windows
    const executablePaths = [
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
    ];
    let executablePath = executablePaths.find(p => fs.existsSync(p)) || undefined;

    browser = await puppeteer.launch({
      headless: 'new',
      executablePath,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-web-security',
        '--disable-gpu',
        '--disable-software-rasterizer',
        '--disable-dev-shm-usage',
      ]
    });

    // 2. Prepare Output
    console.log("[Export] Preparing output directory and ZIP stream...");
    const exportsDir = path.join(projectPath, 'exports');
    if (!fs.existsSync(exportsDir)) {
      fs.mkdirSync(exportsDir, { recursive: true });
    }

    const outputFilename = `export_${Date.now()}.zip`;
    const outputPath = path.join(exportsDir, outputFilename);
    const outputStream = fs.createWriteStream(outputPath);
    
    console.log(`[Export] Output path: ${outputPath}`);
    
    const archive = new ZipArchive({
      zlib: { level: 9 }
    });

    archive.pipe(outputStream);
    
    let hasErrors = false;

    archive.on('error', (err) => {
      console.error("[Export] Archive emitted an error:", err);
      throw err;
    });

    // Determine the frontend URL to hit for the overlay
    const frontendUrl = process.env.VITE_FRONTEND_URL || 'http://localhost:5173';
    const scale = 1; // Default scale for now, can be passed in from the export request

    // 3. Process each page sequentially
    console.log("[Export] Starting sequential page processing...");
    for (let i = 0; i < pagesSnapshot.length; i++) {
      const page = pagesSnapshot[i];
      const pageProgress = 10 + Math.round((i / pagesSnapshot.length) * 80);
      updateProgress(pageProgress, `Exporting page ${i + 1} of ${pagesSnapshot.length} (${page.id})...`, page.id);

      console.log(`[Export] Loading background image for ${page.id}...`);
      let imageName = page.data.cleanImage || page.data.originalImage || 'original.png';
      let imagePath = path.join(page.dir, imageName);

      if (!fs.existsSync(imagePath) && page.data.cleanImage) {
        // Fallback to original if clean doesn't exist
        imageName = page.data.originalImage || 'original.png';
        imagePath = path.join(page.dir, imageName);
      }

      if (!fs.existsSync(imagePath)) {
        console.warn(`[Export] Image not found for ${page.id}. Skipping.`);
        continue;
      }

      try {
        const img = await loadImage(imagePath);
        
        console.log(`[Export] Capturing vector overlay for ${page.id} via Puppeteer...`);
        const pPage = await browser.newPage();
        
        pPage.on('console', msg => console.log(`[Puppeteer ${page.id}]`, msg.text()));
        pPage.on('pageerror', err => console.log(`[Puppeteer ${page.id} ERROR]`, err));
        pPage.on('requestfailed', request => console.log(`[Puppeteer ${page.id} FAILED]`, request.url(), request.failure()?.errorText, request.response()?.status()));

        // Size viewport exactly to the scaled image
        const viewWidth = Math.round(img.width * scale);
        const viewHeight = Math.round(img.height * scale);
        
        await pPage.setViewport({ width: viewWidth, height: viewHeight, deviceScaleFactor: 1 });
        
        // Pass the actual page object so the frontend doesn't need to fetch it
        await pPage.evaluateOnNewDocument((pageDataStr) => {
          window.__EXPORT_PAGE_DATA__ = JSON.parse(pageDataStr);
        }, JSON.stringify(page));

        const overlayUrl = `${frontendUrl}/?export-overlay=true&projectId=${projectId}&pageId=${page.id}&scale=${scale}&w=${img.width}&h=${img.height}`;
        
        // Go to the overlay page
        await pPage.goto(overlayUrl, { waitUntil: 'networkidle0', timeout: 60000 });
        
        // Wait for fonts and components to finish rendering
        await pPage.waitForFunction('window.__EXPORT_READY__ === true', { timeout: 30000 });
        
        const domInfo = await pPage.evaluate(() => {
          const bubbles = document.querySelectorAll('.react-bubble-overlay');
          const results = [];
          bubbles.forEach(bubble => {
            const debugWrapper = bubble.closest('.bubble-wrapper-debug');
            const id = debugWrapper ? debugWrapper.getAttribute('data-id') : 'unknown';
            const type = debugWrapper ? debugWrapper.getAttribute('data-type') : 'unknown';
            
            const rect = bubble.getBoundingClientRect();
            const computedStyle = window.getComputedStyle(bubble);
            
            if (type === 'sfx') {
              console.log(`[DOM DUMP SFX ${id}] ${bubble.outerHTML}`);
            }

            results.push({
              type,
              rect: { x: rect.x, y: rect.y, w: rect.width, h: rect.height },
              display: computedStyle.display,
              opacity: computedStyle.opacity,
              visibility: computedStyle.visibility,
              html: bubble.outerHTML
            });
          });
          return results;
        });
        console.log(`[Puppeteer ${page.id}] Full Bubble Inspector:`, JSON.stringify(domInfo, null, 2));

        // Capture transparent PNG screenshot
        const overlayBuffer = await pPage.screenshot({ type: 'png', omitBackground: true });
        
        await pPage.close();

        console.log(`[Export] Compositing ${page.id}...`);
        
        // Create canvas at the scaled size
        const canvas = createCanvas(viewWidth, viewHeight);
        const ctx = canvas.getContext('2d');

        // Draw scaled base image
        ctx.drawImage(img, 0, 0, viewWidth, viewHeight);

        // Draw the transparent vector overlay on top
        const overlayImg = await loadImage(overlayBuffer);
        ctx.drawImage(overlayImg, 0, 0, viewWidth, viewHeight);



        // Append to zip
        const pngStream = canvas.createPNGStream();
        archive.append(pngStream, { name: `${page.id}.png` });
        
        await new Promise((resolve, reject) => {
          pngStream.on('end', resolve);
          pngStream.on('error', reject);
        });
        
        // Release native buffer
        canvas.width = 0;
        canvas.height = 0;
        console.log(`[Export] Finished processing ${page.id}.`);

      } catch (err) {
        console.error(`[Export] Failed to render page ${page.id}:`, err);
        hasErrors = true;
      }
    }

    console.log(`[Export] Finalizing ZIP archive... Archive pointer size: ${archive.pointer()} bytes`);
    updateProgress(95, 'Finalizing ZIP archive...');
    
    // Set up the listener before finalizing to avoid race conditions
    const streamClosedPromise = new Promise((resolve, reject) => {
      outputStream.on('close', resolve);
      outputStream.on('error', reject);
    });

    await archive.finalize();
    
    console.log("[Export] Waiting for zip stream to completely flush...");
    await streamClosedPromise;

    const finalSize = fs.statSync(outputPath).size;
    console.log(`[Export] Stream closed successfully. Final ZIP file size: ${finalSize} bytes`);

    console.log("[Export] Completed successfully. Emitting export:completed...");
    
    if (browser) await browser.close();
    
    // 4. Return Output
    return {
      url: `/api/projects/${projectId}/exports/${outputFilename}`,
      total: pagesSnapshot.length,
      hasErrors
    };
  } catch (err) {
    if (browser) await browser.close();
    console.error("[Export] FAILED:", err);
    console.error(err.stack);
    throw err;
  }
}
