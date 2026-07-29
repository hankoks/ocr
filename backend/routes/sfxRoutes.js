import { Router } from 'express';
import {
  buildTemplate,
  sliceTemplate,
  planCrops,
  measureTemplate,
} from '../services/templateEngine.js';
import { callRiverflowImage } from '../services/openRouterService.js';

const router = Router();

// ─── Chunk planning ───────────────────────────────────────────────────────────

/** Spec cap: never put more than this many SFX in one template. */
const MAX_REGIONS_PER_BATCH = 15;
/** Templates taller than this get split, regardless of region count. */
const MAX_TEMPLATE_HEIGHT = 2500;

/**
 * Split regions into batches that each produce one template.
 *
 * Measures the REAL template via planCrops + measureTemplate rather than
 * estimating from region heights. The old estimate summed every region's height
 * as if slots were stacked in one column, so it was blind to grid packing (which
 * spreads slots across up to 4 columns) and to the bucket padding. It routinely
 * split batches that would have fit comfortably.
 *
 * @param {Jimp}  pageImg
 * @param {Array} sfxRegions
 * @returns {Array<Array>} regions grouped per template
 */
function planChunks(pageImg, sfxRegions) {
  const plans  = planCrops(pageImg, sfxRegions);
  const chunks = [];

  let current      = [];
  let currentPlans = [];

  for (let i = 0; i < sfxRegions.length; i++) {
    const candidate = [...currentPlans, plans[i]];
    const tooTall   = measureTemplate(candidate).templateH > MAX_TEMPLATE_HEIGHT;
    const tooMany   = candidate.length > MAX_REGIONS_PER_BATCH;

    // A single region that busts either limit still goes in a batch of its own —
    // splitting further is impossible.
    if (current.length > 0 && (tooTall || tooMany)) {
      chunks.push(current);
      current      = [];
      currentPlans = [];
    }

    current.push(sfxRegions[i]);
    currentPlans.push(plans[i]);
  }

  if (current.length > 0) chunks.push(current);
  return chunks;
}

// ─── Riverflow SFX Translation Prompt ─────────────────────────────────────────

function buildSfxPrompt() {
  return `You are given a template containing multiple comic Sound Effect (SFX) regions.

Each region contains exactly one SFX.

The empty areas between the regions are fully transparent and MUST remain transparent.

Your task is to translate every SFX into English while preserving its original artistic appearance.

Requirements

1.
Read every SFX correctly.

2.
Translate every SFX into natural English.

3.
Completely remove the original lettering.

4.
Recreate the translated lettering while preserving:

- font style
- font weight
- stroke thickness
- perspective
- distortion
- outline
- gradients
- shadows
- highlights
- texture
- comic effects
- hand-drawn appearance

5.
Preserve the visual impact of every sound effect.

6.
Keep every translated SFX centered inside its own slot.

7.
Do not merge neighboring slots.

8.
Do not resize the canvas.

9.
Do not crop the canvas.

10.
Do not rotate the canvas.

11.
Do not move any SFX outside its own region.

12.
Do not create additional artwork.

13.
Do not modify transparent pixels.

Output requirements

Return ONE PNG image.

The PNG MUST contain:

• fully transparent background
• only the translated SFX artwork
• identical canvas size
• identical slot positions
• transparent spacing preserved

No white background.

No black background.

No green background.

No colored background.

No additional margins.

No padding.

Only the translated SFX artwork.`;
}

// ─── processSfxTranslation (exported for job queue) ───────────────────────────

/**
 * @param {Object} payload
 *   pageImage   {string}  - data URL of the full page (used to build template)
 *   sfxRegions  {Array}   - [{ id, x, y, width, height, padding? }]
 *   targetLang  {string}  - kept for future use (prompt currently targets English)
 *   model       {string?} - ignored (always uses Riverflow V2.5 Pro)
 * @param {Function} onProgress - (percent, message) => void
 * @returns {{ success, width, height, sfx: [{ id, x, y, width, height, png }] }}
 */
export async function processSfxTranslation(payload, onProgress = () => {}) {
  const {
    pageImage,
    sfxRegions,
    targetLang = 'English',
  } = payload;

  if (!pageImage)   throw new Error('Missing pageImage in SFX payload.');
  if (!sfxRegions || sfxRegions.length === 0) throw new Error('No SFX regions provided.');

  const { dataUrlToJimp, jimpToDataUrl } = await import('../services/templateEngine.js');
  const pageImg = await dataUrlToJimp(pageImage);

  const pageWidth  = pageImg.bitmap.width;
  const pageHeight = pageImg.bitmap.height;

  // ── Split into batches (≤15 regions, ≤2500 px measured template) ────────────
  const chunks = planChunks(pageImg, sfxRegions);

  console.log(`[SFXRoutes] Processing ${sfxRegions.length} regions in ${chunks.length} chunk(s).`);

  // ── Collect all SFX assets across chunks ──────────────────────────────────
  const allSfxAssets = [];
  const allLayoutMetadata = [];
  let chunkIndex = 0;

  const prompt = buildSfxPrompt();

  for (const chunk of chunks) {
    chunkIndex++;
    console.log(`\n[SFXRoutes] --- CHUNK ${chunkIndex}/${chunks.length} (${chunk.length} region(s)) ---`);

    const baseProgress      = ((chunkIndex - 1) / chunks.length) * 100;
    const progressPerChunk  = 100 / chunks.length;
    const reportProgress = (subPct, msg) => {
      onProgress(baseProgress + (subPct / 100) * progressPerChunk, `[Batch ${chunkIndex}/${chunks.length}] ${msg}`);
    };

    // ── Step 1: Build transparent template ───────────────────────────────────
    reportProgress(10, `Building template for ${chunk.length} SFX region(s)...`);
    const { templateImg, layoutMetadata, templateInfo } = await buildTemplate(pageImg, chunk);

    console.log(`[SFXRoutes] Chunk ${chunkIndex} template: ${templateInfo.templateW}x${templateInfo.templateH}px`);

    // ── Step 2: Encode template as PNG data URL ──────────────────────────────
    reportProgress(25, 'Encoding template...');
    const templateDataUrl = await jimpToDataUrl(templateImg, 'image/png');

    if (process.env.DEBUG_SFX === 'true') {
      const fs = await import('fs');
      await fs.promises.writeFile(`debug-template-c${chunkIndex}.png`, await templateImg.getBuffer('image/png'));
      console.log(`[SFXRoutes Debug] Input template saved: debug-template-c${chunkIndex}.png`);
    }

    // ── Step 3: Send to Riverflow V2.5 Pro ───────────────────────────────────
    reportProgress(30, 'Sending template to Riverflow V2.5 Pro...');
    const { resultImageDataUrl } = await callRiverflowImage(templateDataUrl, prompt, {
      // No timeoutMs here on purpose — this used to hard-code 300000, which
      // overrode the service default and capped every call at 5 minutes.
      // callRiverflowImage now reads SFX_RIVERFLOW_TIMEOUT_MS instead.
      quality:   'high',
      // Pin the output geometry to the template's real ratio. Without these the
      // call falls back to aspect_ratio "auto" and the model reshapes the canvas,
      // which is what invalidates the stored slot coordinates.
      templateW: templateInfo.templateW,
      templateH: templateInfo.templateH,
    });

    if (process.env.DEBUG_SFX === 'true') {
      const fs = await import('fs');
      await fs.promises.writeFile(
        `debug-riverflow-output-c${chunkIndex}.png`,
        Buffer.from(resultImageDataUrl.split(',')[1], 'base64')
      );
      const { dataUrlToJimp: dtj } = await import('../services/templateEngine.js');
      const outputImg = await dtj(resultImageDataUrl);
      console.log(`[SFXRoutes Debug] Riverflow output: ${outputImg.bitmap.width}x${outputImg.bitmap.height}px`);
      if (
        outputImg.bitmap.width  !== templateInfo.templateW ||
        outputImg.bitmap.height !== templateInfo.templateH
      ) {
        console.warn(`  ⚠️ WARNING: Riverflow altered canvas dimensions for Chunk ${chunkIndex}!`);
      } else {
        console.log(`  ✅ Canvas dimensions preserved exactly.`);
      }
    }

    // ── Step 4: Slice edited template ────────────────────────────────────────
    reportProgress(80, 'Slicing translated SFX assets...');
    const { dataUrlToJimp: readImg } = await import('../services/templateEngine.js');
    const editedTemplateImg = await readImg(resultImageDataUrl);
    const editedCrops = await sliceTemplate(editedTemplateImg, layoutMetadata, templateInfo);

    // ── Step 5: Build SFX asset list (transparent PNG per region) ────────────
    reportProgress(90, 'Encoding transparent SFX assets...');
    for (const crop of editedCrops) {
      const meta = layoutMetadata.find(m => m.id === crop.id);
      if (!meta) {
        console.warn(`[SFXRoutes] No layoutMetadata for crop id=${crop.id}, skipping`);
        continue;
      }

      const pngBuffer = await crop.jimg.getBuffer('image/png');
      const pngBase64 = pngBuffer.toString('base64');

      const sfxAsset = {
        id:     meta.id,
        // Position where this asset should be placed on the original page.
        // trimX/trimY shift the origin to where the model's ink actually starts
        // inside the slot (transparent border removed by trimTransparent in
        // sliceTemplate). Without this, the overlay would be shifted left/up by
        // however many transparent pixels the model left around its lettering.
        x:      meta.origX - meta.padLeft + (crop.trimX || 0),
        y:      meta.origY - meta.padTop  + (crop.trimY || 0),
        width:  crop.jimg.bitmap.width,
        height: crop.jimg.bitmap.height,
        // Transparent PNG
        png:    `data:image/png;base64,${pngBase64}`,
      };

      allSfxAssets.push(sfxAsset);

      if (process.env.DEBUG_SFX === 'true') {
        const fs = await import('fs');
        await fs.promises.writeFile(`debug-sfx-asset-${meta.id}.png`, pngBuffer);
        console.log(`[SFXRoutes Debug] Saved asset: debug-sfx-asset-${meta.id}.png (${crop.jimg.bitmap.width}x${crop.jimg.bitmap.height})`);
      }
    }

    allLayoutMetadata.push(...layoutMetadata);
  }

  onProgress(99, 'Done.');

  console.log(`[SFXRoutes] Pipeline complete — ${allSfxAssets.length} transparent SFX assets generated.`);

  return {
    success: true,
    pageWidth,
    pageHeight,
    // Deprecated aliases. Nothing in the frontend reads these, but persisted job
    // records in the DB carry the old shape, so keep emitting them.
    width:   pageWidth,
    height:  pageHeight,
    sfx:     allSfxAssets,
  };
}

// ─── Phase 1: Build templates (manual workflow) ────────────────────────────────

/**
 * Build one transparent template image per chunk from the given SFX regions.
 * No external API call is made — this is pure local image processing.
 *
 * @param {Object} payload
 *   pageImage   {string} - data URL of the full page
 *   sfxRegions  {Array}  - [{ id, x, y, width, height, padding? }]
 * @returns {{
 *   chunks:     Array,   // [{ index, templatePng, layoutMetadata, templateInfo }]
 *   pageWidth:  number,
 *   pageHeight: number
 * }}
 */
export async function buildSfxTemplates(payload) {
  const { pageImage, sfxRegions } = payload;

  if (!pageImage)   throw new Error('Missing pageImage in SFX payload.');
  if (!sfxRegions || sfxRegions.length === 0) throw new Error('No SFX regions provided.');

  const { dataUrlToJimp, jimpToDataUrl } = await import('../services/templateEngine.js');
  const pageImg = await dataUrlToJimp(pageImage);

  const pageWidth  = pageImg.bitmap.width;
  const pageHeight = pageImg.bitmap.height;

  const chunks = planChunks(pageImg, sfxRegions);

  console.log(`[SFXRoutes/build] ${sfxRegions.length} region(s) → ${chunks.length} chunk(s).`);

  // Scale factor applied to the template before sending to the user.
  // A 2× upscale makes each SFX cell significantly larger and more readable
  // for chat-based vision models that struggle with small images.
  const UI_SCALE = 2;

  const result = [];

  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    const { templateImg, layoutMetadata, templateInfo } = await buildTemplate(pageImg, chunk);

    // Record original dimensions so processSfxTemplates can normalize the
    // uploaded image back to these exact dimensions before slicing.
    const originalW = templateInfo.templateW;
    const originalH = templateInfo.templateH;

    // Upscale for the user-facing PNG only.  layoutMetadata coordinates
    // remain in original-pixel space and are round-tripped as-is.
    const displayImg = templateImg.clone();
    displayImg.resize({ w: originalW * UI_SCALE, h: originalH * UI_SCALE });
    const templatePng = await jimpToDataUrl(displayImg, 'image/png');

    result.push({
      index: i,
      templatePng,
      layoutMetadata,
      templateInfo: { ...templateInfo, originalW, originalH, uiScale: UI_SCALE },
    });
    console.log(
      `[SFXRoutes/build] Chunk ${i + 1}/${chunks.length}: ` +
      `${originalW}×${originalH}px (→ ${originalW * UI_SCALE}×${originalH * UI_SCALE}px at ${UI_SCALE}×), ` +
      `${chunk.length} region(s).`
    );
  }

  return { chunks: result, pageWidth, pageHeight };
}

// ─── Phase 2: Process uploaded translated templates (manual workflow) ──────────

/**
 * Slice each uploaded translated template and return transparent SFX assets,
 * exactly as processSfxTranslation does after the Riverflow call.
 *
 * No external API call is made — this is pure local image processing.
 *
 * @param {Object} payload
 *   chunks     {Array}  - [{
 *                           index,
 *                           translatedPng,   // data URL of the translated template
 *                           layoutMetadata,  // from buildSfxTemplates
 *                           templateInfo     // from buildSfxTemplates
 *                         }]
 *   pageWidth  {number}
 *   pageHeight {number}
 * @returns {{ success, width, height, sfx: [{ id, x, y, width, height, png }] }}
 */
export async function processSfxTemplates(payload) {
  const { chunks, pageWidth, pageHeight } = payload;

  if (!chunks || chunks.length === 0) throw new Error('No translated template chunks provided.');

  const allSfxAssets = [];

  for (const chunk of chunks) {
    const { index, translatedPng, layoutMetadata, templateInfo } = chunk;

    if (!translatedPng)    throw new Error(`Missing translatedPng for chunk ${index}.`);
    if (!layoutMetadata)   throw new Error(`Missing layoutMetadata for chunk ${index}.`);

    const { dataUrlToJimp } = await import('../services/templateEngine.js');
    const editedTemplateImg = await dataUrlToJimp(translatedPng);

    // Normalize the uploaded image to the original template dimensions.
    // Chat/image models often return a slightly different canvas size;
    // resizing to the exact original dimensions ensures slice coordinates
    // stored in layoutMetadata remain accurate.
    const { originalW, originalH } = templateInfo;
    if (originalW && originalH) {
      const uploadedW = editedTemplateImg.bitmap.width;
      const uploadedH = editedTemplateImg.bitmap.height;
      if (uploadedW !== originalW || uploadedH !== originalH) {
        console.log(
          `[SFXRoutes/process] Chunk ${index}: resizing uploaded image ` +
          `${uploadedW}×${uploadedH} → ${originalW}×${originalH} (original template dims).`
        );
        editedTemplateImg.resize({ w: originalW, h: originalH });
      }
    }

    const editedCrops = await sliceTemplate(editedTemplateImg, layoutMetadata, templateInfo);

    for (const crop of editedCrops) {
      const meta = layoutMetadata.find(m => m.id === crop.id);
      if (!meta) {
        console.warn(`[SFXRoutes/process] No layoutMetadata for crop id=${crop.id}, skipping`);
        continue;
      }

      const pngBuffer = await crop.jimg.getBuffer('image/png');
      const pngBase64 = pngBuffer.toString('base64');

      allSfxAssets.push({
        id:     meta.id,
        // Same position formula as processSfxTranslation — trimX/trimY correct
        // for transparent padding the model left around its lettering.
        x:      meta.origX - meta.padLeft + (crop.trimX || 0),
        y:      meta.origY - meta.padTop  + (crop.trimY || 0),
        width:  crop.jimg.bitmap.width,
        height: crop.jimg.bitmap.height,
        png:    `data:image/png;base64,${pngBase64}`,
      });
    }

    console.log(
      `[SFXRoutes/process] Chunk ${index}: sliced ${editedCrops.length} asset(s).`
    );
  }

  console.log(`[SFXRoutes/process] Done — ${allSfxAssets.length} transparent SFX asset(s) produced.`);

  return {
    success:    true,
    pageWidth:  pageWidth  || 0,
    pageHeight: pageHeight || 0,
    // Deprecated aliases — see processSfxTranslation.
    width:      pageWidth  || 0,
    height:     pageHeight || 0,
    sfx:        allSfxAssets,
  };
}

// ─── REST endpoints ────────────────────────────────────────────────────────────

/**
 * POST /api/sfx/translate
 *
 * Body:     { pageImage, sfxRegions, targetLang?, model? }
 * Response: { success, pageWidth, pageHeight, sfx: [{ id, x, y, width, height, png }] }
 *
 * Also mounted at the older /api/sfx/translate-page. Queued jobs persisted in
 * the DB reference that path, so it stays live rather than 404ing on replay.
 */
router.post(['/sfx/translate', '/sfx/translate-page'], async (req, res) => {
  const { pageImage, sfxRegions, targetLang, model } = req.body;

  if (!pageImage)
    return res.status(400).json({ error: 'pageImage is required.' });
  if (!sfxRegions || sfxRegions.length === 0)
    return res.status(400).json({ error: 'sfxRegions array is required and must not be empty.' });

  console.log(`\n[SFXRoutes] ${req.path} — ${sfxRegions.length} region(s), lang: ${targetLang || 'English'}`);

  try {
    const result = await processSfxTranslation(
      { pageImage, sfxRegions, targetLang, model },
      (pct, msg) => console.log(`[SFXRoutes] ${pct.toFixed(0)}% — ${msg}`)
    );
    return res.json(result);
  } catch (err) {
    console.error('[SFXRoutes] Error:', err.message);
    // Prefer the status the thrower attached. Matching on message text was
    // fragile: rewording the 402 copy once silently turned it back into a 502.
    // The string checks below remain only for errors raised elsewhere that
    // carry no status.
    const m = err.message;
    const status = err.status
                || (m.includes('timed out')                   ? 504
                 :  m.includes('not configured')              ? 500
                 :  m.includes('too large')                   ? 413
                 :  m.includes('Unsupported image format')    ? 415
                 :  502);
    return res.status(status).json({ error: err.message });
  }
});

/**
 * POST /api/sfx/build-template
 *
 * Body: { pageImage: string, sfxRegions: Array }
 *
 * Response: {
 *   chunks:     [{ index, templatePng, layoutMetadata, templateInfo }],
 *   pageWidth:  number,
 *   pageHeight: number
 * }
 */
router.post('/sfx/build-template', async (req, res) => {
  const { pageImage, sfxRegions } = req.body;

  if (!pageImage)
    return res.status(400).json({ error: 'pageImage is required.' });
  if (!sfxRegions || sfxRegions.length === 0)
    return res.status(400).json({ error: 'sfxRegions array is required and must not be empty.' });

  console.log(`\n[SFXRoutes] build-template — ${sfxRegions.length} region(s)`);

  try {
    const result = await buildSfxTemplates({ pageImage, sfxRegions });
    return res.json(result);
  } catch (err) {
    console.error('[SFXRoutes/build] Error:', err.message);
    const status = err.message.includes('Unsupported image format') ? 415 : 500;
    return res.status(status).json({ error: err.message });
  }
});

/**
 * POST /api/sfx/process-template
 *
 * Body: {
 *   chunks:     [{ index, translatedPng, layoutMetadata, templateInfo }],
 *   pageWidth:  number,
 *   pageHeight: number
 * }
 *
 * Response: { success, width, height, sfx: [{ id, x, y, width, height, png }] }
 */
router.post('/sfx/process-template', async (req, res) => {
  const { chunks, pageWidth, pageHeight } = req.body;

  if (!chunks || chunks.length === 0)
    return res.status(400).json({ error: 'chunks array is required and must not be empty.' });

  console.log(`\n[SFXRoutes] process-template — ${chunks.length} chunk(s)`);

  try {
    const result = await processSfxTemplates({ chunks, pageWidth, pageHeight });
    return res.json(result);
  } catch (err) {
    console.error('[SFXRoutes/process] Error:', err.message);
    const status = err.message.includes('Unsupported image format') ? 415 : 502;
    return res.status(status).json({ error: err.message });
  }
});

export default router;
