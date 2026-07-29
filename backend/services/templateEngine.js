/**
 * templateEngine.js
 *
 * Handles the 2-phase image processing for the SFX translation pipeline:
 *   1. buildTemplate  — crops individual SFX regions and packs them into ONE template image
 *   2. sliceTemplate  — cuts each slot from the edited template using stored layoutMetadata
 *
 * Nothing here composites onto the page: the pipeline returns transparent PNG
 * assets and the frontend places them as independent layers.
 *
 * Template layout (columns chosen to keep the canvas near-square):
 *   ┌──────────────────┬──────────────────┐
 *   │ ╔══════════════╗ │ ╔══════════════╗ │  ← TEMPLATE_MARGIN around each crop
 *   │ ║    Crop 1    ║ │ ║    Crop 3    ║ │
 *   │ ╚══════════════╝ │ ╚══════════════╝ │
 *   │ ░ transparent  ░ │ ░ transparent  ░ │  ← SEPARATOR_H transparent gap
 *   │ ╔══════════════╗ │ ╔══════════════╗ │
 *   │ ║    Crop 2    ║ │ ║    Crop 4    ║ │
 *   │ ╚══════════════╝ │ ╚══════════════╝ │
 *   └──────────────────┴──────────────────┘
 *      column 0            column 1
 *
 * Slots are packed into a near-square grid (see planGrid) because Riverflow only
 * returns canvases in a fixed set of named aspect ratios; a tall single column
 * would be reshaped and the stored slot coordinates invalidated. The packed grid
 * is then padded with transparent pixels onto the EXACT nearest bucket
 * (fitToBucket), so the shape we ask for is the shape we get back and slicing
 * needs no rescale. See aspectRatios.js for the measurements behind this.
 *
 * The template is a fully transparent PNG. Slot positions are recorded in
 * layoutMetadata and consumed by sliceTemplate(), which rescales them if the
 * returned canvas does not match the template exactly.
 *
 * Preserving the original page
 * ────────────────────────────
 * A placed asset overwrites whatever it covers, and everything inside a slot is
 * model-regenerated. sliceTemplate() therefore trims each returned slot to its
 * non-transparent bounds (trimTransparent) and reports the offset so callers can
 * correct the paste position. Artwork outside those bounds is never touched.
 *
 * The input crop is deliberately NOT tightened — the user's drawn box is trusted
 * exactly, because shaving it can cut real SFX artwork the model needs to see.
 */

import { Jimp } from 'jimp';
import { fitToBucket, exactAspectRatio, bucketDrift } from './aspectRatios.js';

// ─── Constants ────────────────────────────────────────────────────────────────

// Exported so chunk planning in sfxRoutes budgets with the SAME numbers the
// layout actually uses. These used to be duplicated there with a different
// SEPARATOR_H (10 vs 40), so every chunk-size estimate was wrong.
export const SEPARATOR_H     = 40;           // px between slots
export const TEMPLATE_MARGIN = process.env.SFX_TEMPLATE_MARGIN
  ? parseInt(process.env.SFX_TEMPLATE_MARGIN, 10)
  : 40;
const BG_COLOR_HEX      = 0x00000000;   // fully transparent RGBA (alpha = 0)
export const MIN_TEMPLATE_W = 200;      // ensure template is at least this wide

// Grid packing — a single tall column produces extreme aspect ratios (a 6-slot
// strip measured 457x2591, i.e. 1:5.7). Riverflow only emits canvases in named
// aspect buckets, and the nearest bucket to that strip is 9:16 — a 219% reshape
// that would invalidate every stored slot coordinate. Packing slots toward 1:1
// (itself a bucket) keeps the request to ONE call and the geometry intact.
export const MAX_COLUMNS = 4;
const TARGET_ASPECT     = 1.0;          // width / height we aim for

/** Alpha at or below this counts as transparent when trimming the output. */
const TRIM_ALPHA_THRESHOLD = 8;

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Mime types Jimp v1 can decode. WebP/AVIF/HEIC are encode-or-nothing. */
const DECODABLE_MIMES = new Set([
  'image/png', 'image/jpeg', 'image/jpg', 'image/bmp', 'image/gif', 'image/tiff',
]);

export async function dataUrlToJimp(dataUrl) {
  const mime = /^data:([^;,]+)/.exec(dataUrl)?.[1]?.toLowerCase();
  if (mime && !DECODABLE_MIMES.has(mime)) {
    throw new Error(
      `Unsupported image format "${mime}" — the image pipeline can only decode ` +
      `PNG, JPEG, BMP, GIF or TIFF. Convert the page image before uploading.`
    );
  }
  const base64 = dataUrl.split(',')[1];
  const buffer = Buffer.from(base64, 'base64');
  return Jimp.read(buffer);
}

export async function jimpToDataUrl(jimpImg, mime = 'image/png') {
  const buffer = await jimpImg.getBuffer(mime);
  const base64 = buffer.toString('base64');
  return `data:${mime};base64,${base64}`;
}

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

/**
 * Choose a column count that brings the template's aspect ratio closest to
 * TARGET_ASPECT, and assign each crop to a column.
 *
 * Columns share one fixed width (the widest crop + margins) so slot centring
 * stays trivial. Crops are placed greedily into whichever column is currently
 * shortest, which keeps the columns balanced and the canvas compact.
 *
 * @param {Array} crops - [{ cropW, cropH }]
 * @returns {{ columns: number, colW: number, assign: number[], templateW: number, templateH: number }}
 */
function planGrid(crops) {
  const colW = Math.max(MIN_TEMPLATE_W, ...crops.map(c => c.cropW)) + (TEMPLATE_MARGIN * 2);
  const slotH = c => c.cropH + (TEMPLATE_MARGIN * 2);

  let best = null;

  for (let columns = 1; columns <= Math.min(MAX_COLUMNS, crops.length); columns++) {
    const colHeights = new Array(columns).fill(0);
    const assign     = new Array(crops.length).fill(0);

    crops.forEach((c, i) => {
      // Shortest column wins; ties go to the leftmost for stable ordering.
      let target = 0;
      for (let j = 1; j < columns; j++) {
        if (colHeights[j] < colHeights[target]) target = j;
      }
      assign[i] = target;
      // Separator only counts between slots, so add it before appending.
      colHeights[target] += (colHeights[target] > 0 ? SEPARATOR_H : 0) + slotH(c);
    });

    const templateW = colW * columns;
    const templateH = Math.max(...colHeights);
    // Compare in log space so 2:1 and 1:2 are scored as equally far off.
    const score = Math.abs(Math.log((templateW / templateH) / TARGET_ASPECT));

    if (!best || score < best.score) {
      best = { columns, colW, assign, templateW, templateH, score };
    }
  }

  return best;
}

/**
 * Crop an RGBA image down to the bounding box of its non-transparent pixels.
 *
 * Riverflow returns each slot as lettering floating on an alpha=0 field. Placing
 * the whole slot means the padding rides along as an overlay; trimming to the
 * ink means every original page pixel outside the letters survives untouched.
 *
 * @param {Jimp} img
 * @returns {{ img: Jimp, offsetX: number, offsetY: number, trimmed: boolean }}
 *          offsets are how far the trimmed box sits inside the original.
 */
export function trimTransparent(img) {
  const w    = img.bitmap.width;
  const h    = img.bitmap.height;
  const data = img.bitmap.data;

  let minX = w, minY = h, maxX = -1, maxY = -1;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] > TRIM_ALPHA_THRESHOLD) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  // Fully transparent slot — the model returned nothing for this region. Hand
  // back the original so the caller still gets a correctly sized (empty) asset
  // instead of a zero-width crop that Jimp would reject.
  if (maxX < 0) return { img, offsetX: 0, offsetY: 0, trimmed: false };

  if (minX === 0 && minY === 0 && maxX === w - 1 && maxY === h - 1) {
    return { img, offsetX: 0, offsetY: 0, trimmed: false };
  }

  const cropped = img.clone().crop({
    x: minX,
    y: minY,
    w: maxX - minX + 1,
    h: maxY - minY + 1,
  });

  return { img: cropped, offsetX: minX, offsetY: minY, trimmed: true };
}

// ─── Phase 0: planCrops ───────────────────────────────────────────────────────

/**
 * Work out the page rectangle each region will be cut from, without doing any
 * pixel copying.
 *
 * Split out from buildTemplate so chunk planning can measure the real template
 * a set of regions would produce — grid packing and all — instead of guessing
 * from region heights. The plans are then handed back to buildTemplate so the
 * (relatively expensive) auto-fit scan runs exactly once per region.
 *
 * @param {Jimp}  pageImg
 * @param {Array} sfxRegions - [{ id, x, y, width, height, padding? }]
 * @returns {Array} [{ id, cropX, cropY, cropW, cropH, origX, origY, padLeft, padTop }]
 */
export function planCrops(pageImg, sfxRegions) {
  const pageW = pageImg.bitmap.width;
  const pageH = pageImg.bitmap.height;

  return sfxRegions.map(rawRegion => {
    // Trust the drawn box exactly — do NOT auto-fit the input crop. Even a
    // slight shave can remove real SFX artwork that the model needs to see
    // and the user expects to be preserved in full.
    const region = rawRegion;
    const pad = region.padding ?? 20;

    const cropX  = clamp(Math.round(region.x - pad), 0, pageW - 1);
    const cropY  = clamp(Math.round(region.y - pad), 0, pageH - 1);
    const cropX2 = clamp(Math.round(region.x + region.width  + pad), cropX + 1, pageW);
    const cropY2 = clamp(Math.round(region.y + region.height + pad), cropY + 1, pageH);

    return {
      id:      region.id,
      cropX,
      cropY,
      cropW:   cropX2 - cropX,
      cropH:   cropY2 - cropY,
      // Where the crop sits on the page. The route rebuilds each asset's page
      // position from these after sliceTemplate returns.
      origX:   Math.round(region.x),
      origY:   Math.round(region.y),
      // Padding offsets (how far the crop extends beyond the fitted bbox)
      padLeft: Math.round(region.x) - cropX,
      padTop:  Math.round(region.y) - cropY,
    };
  });
}

/**
 * Measure the template a set of crop plans would produce.
 * Pure geometry — safe to call repeatedly while searching for chunk boundaries.
 *
 * @param {Array} cropPlans - from planCrops (only cropW/cropH are read)
 * @returns {{ templateW, templateH, columns }}
 */
export function measureTemplate(cropPlans) {
  const grid   = planGrid(cropPlans);
  const bucket = fitToBucket(grid.templateW, grid.templateH);
  // Report the PADDED size — that is the canvas that actually gets encoded and
  // sent, so chunk budgeting has to measure against it, not the bare grid.
  return {
    templateW:   bucket.width,
    templateH:   bucket.height,
    columns:     grid.columns,
    gridW:       grid.templateW,
    gridH:       grid.templateH,
    aspectRatio: bucket.ratio,
  };
}

// ─── Phase 1: buildTemplate ───────────────────────────────────────────────────

/**
 * Crops each SFX region from the page image and packs them into a single
 * transparent template image with fixed-height transparent separators between
 * slots.
 *
 * The resulting template is a fully transparent PNG — slot artwork sits on top
 * of an alpha=0 canvas. Riverflow V2.5 Pro receives this template and returns
 * an edited version with translated SFX on a transparent background.
 *
 * @param {Jimp}  pageImg       - Full page as Jimp instance
 * @param {Array} sfxRegions    - [{ id, x, y, width, height, padding? }]
 * @returns {{ templateImg: Jimp, layoutMetadata: Array, templateInfo: Object }}
 */
export async function buildTemplate(pageImg, sfxRegions) {
  if (!sfxRegions || sfxRegions.length === 0) {
    throw new Error('[TemplateEngine] No SFX regions provided.');
  }

  const pageW = pageImg.bitmap.width;
  const pageH = pageImg.bitmap.height;

  // ── Crop each region (padded and clamped to page bounds) ──────────────────────
  const crops = [];
  for (const rawRegion of sfxRegions) {
    // Trust the drawn box exactly — do NOT auto-fit the input crop. Even a
    // slight shave can remove real SFX artwork that the model needs to see
    // and the user expects to be preserved in full.
    const region = rawRegion;
    const pad = region.padding ?? 20;

    const cropX  = clamp(Math.round(region.x - pad), 0, pageW - 1);
    const cropY  = clamp(Math.round(region.y - pad), 0, pageH - 1);
    const cropX2 = clamp(Math.round(region.x + region.width  + pad), cropX + 1, pageW);
    const cropY2 = clamp(Math.round(region.y + region.height + pad), cropY + 1, pageH);
    const cropW  = cropX2 - cropX;
    const cropH  = cropY2 - cropY;

    const cropped = pageImg.clone().crop({ x: cropX, y: cropY, w: cropW, h: cropH });
    crops.push({
      id:      region.id,
      jimg:    cropped,
      cropW,
      cropH,
      // Where the crop sits on the page. The route uses these to rebuild the
      // asset's page-space position after slicing.
      origX:   Math.round(region.x),
      origY:   Math.round(region.y),
      // How far the padded crop extends beyond the drawn region bbox.
      padLeft: Math.round(region.x) - cropX,
      padTop:  Math.round(region.y) - cropY,
    });
  }

  // ── Determine template dimensions (near-square grid) ─────────────────────────
  const grid = planGrid(crops);

  // ── Pad the canvas onto an exact bucket ratio ────────────────────────────────
  // Riverflow returns only bucket-shaped canvases (see aspectRatios.js). A grid
  // that merely lands NEAR a bucket still comes back reshaped, and every slot is
  // then rescaled — stretching the artwork inside it. Growing the canvas to the
  // exact bucket costs only transparent pixels and makes the returned geometry
  // match the request, so sliceTemplate can cut on the stored coordinates.
  const bucket    = fitToBucket(grid.templateW, grid.templateH);
  const templateW = bucket.width;
  const templateH = bucket.height;

  // Centre the grid in the padded canvas so the added space is split evenly
  // rather than hanging off one edge.
  const padX   = Math.floor(bucket.padX / 2);
  const padY   = Math.floor(bucket.padY / 2);
  const layout = [];

  // Running vertical cursor per column.
  const colY = new Array(grid.columns).fill(0);

  for (let i = 0; i < crops.length; i++) {
    const c   = crops[i];
    const col = grid.assign[i];

    // Separator sits between slots, never above the first one in a column.
    if (colY[col] > 0) colY[col] += SEPARATOR_H;

    const slotStartY  = colY[col];
    const cropOffsetY = padY + slotStartY + TEMPLATE_MARGIN;
    // Centre horizontally within this column
    const cropOffsetX = padX + (col * grid.colW) + Math.round((grid.colW - c.cropW) / 2);
    const slotEndY    = slotStartY + TEMPLATE_MARGIN + c.cropH + TEMPLATE_MARGIN;

    // Only fields that are actually read downstream. slotStartY/slotEndY/column
    // stay loop-local — they were being written into the metadata and never
    // looked at again.
    layout.push({
      id:         c.id,
      cropOffsetX,
      cropOffsetY,
      cropW:      c.cropW,
      cropH:      c.cropH,
      // reconstruction info
      origX:      c.origX,
      origY:      c.origY,
      padLeft:    c.padLeft,
      padTop:     c.padTop,
    });

    colY[col] = slotEndY;
  }

  // ── Build template canvas (fully transparent) ────────────────────────────────
  // Alpha = 0 everywhere — the SFX crops are composited on top as islands of
  // artwork surrounded by transparent space.
  const template = new Jimp({ width: templateW, height: templateH, color: BG_COLOR_HEX });

  for (let i = 0; i < crops.length; i++) {
    const c = crops[i];
    const m = layout[i];
    template.composite(c.jimg, m.cropOffsetX, m.cropOffsetY);
  }

  const templateInfo = {
    templateW,
    templateH,
    columns: grid.columns,
    // The bucket the padded canvas sits on. openRouterService sends this as
    // aspect_ratio; because the canvas IS this ratio, nothing gets quantized.
    aspectRatio: bucket.ratio,
  };

  console.log(
    `[TemplateEngine] Built transparent template ${templateW}x${templateH}px — ` +
    `${crops.length} slot(s) in ${grid.columns} column(s). ` +
    `Grid ${grid.templateW}x${grid.templateH} (${exactAspectRatio(grid.templateW, grid.templateH)}, ` +
    `${(bucketDrift(grid.templateW, grid.templateH) * 100).toFixed(1)}% off bucket) ` +
    `padded +${bucket.padX}x+${bucket.padY} onto ${bucket.ratio}.`
  );

  return { templateImg: template, layoutMetadata: layout, templateInfo };
}

// ─── Phase 2: sliceTemplate ───────────────────────────────────────────────────

/**
 * Cuts each crop slot from the edited template returned by Riverflow V2.5 Pro.
 *
 * Slot positions come straight from layoutMetadata — no marker detection is
 * needed. Riverflow usually preserves canvas geometry, but it rescales extreme
 * aspect ratios, so the coordinates are scaled into the returned canvas when
 * the dimensions differ.
 *
 * Each extracted PNG is already transparent (alpha channel preserved).
 *
 * @param {Jimp}   editedImg      - The image returned by Riverflow (Jimp instance)
 * @param {Array}  layoutMetadata - Array produced by buildTemplate
 * @param {Object} [templateInfo] - { templateW, templateH } from buildTemplate (for logging)
 * @returns {Array} [{ id, jimg }]
 */
export async function sliceTemplate(editedImg, layoutMetadata, templateInfo) {
  const imgW = editedImg.bitmap.width;
  const imgH = editedImg.bitmap.height;

  if (process.env.DEBUG_SFX === 'true') {
    const fs = await import('fs');
    await fs.promises.writeFile('debug-01-riverflow-output.png', await editedImg.getBuffer('image/png'));
    console.log(`\n[DEBUG-STAGE-1] Riverflow response: ${imgW}x${imgH}px`);
  }

  // ── Reconcile canvas geometry ───────────────────────────────────────────────
  // Riverflow is *supposed* to preserve the canvas, but it normalises extreme
  // aspect ratios (a 457x2591 template came back as 1024x1024). Cropping with
  // the original coordinates in that case yields silently misaligned slices, so
  // scale the stored coordinates into the returned canvas instead.
  const scaleX = templateInfo?.templateW ? imgW / templateInfo.templateW : 1;
  const scaleY = templateInfo?.templateH ? imgH / templateInfo.templateH : 1;
  const rescaled = Math.abs(scaleX - 1) > 0.001 || Math.abs(scaleY - 1) > 0.001;

  if (templateInfo) {
    if (rescaled) {
      console.warn(
        `[TemplateEngine] ⚠️ Canvas size changed: expected ` +
        `${templateInfo.templateW}x${templateInfo.templateH}, got ${imgW}x${imgH} — ` +
        `rescaling slot coordinates by ${scaleX.toFixed(3)}x/${scaleY.toFixed(3)}y.`
      );

      // A uniform rescale is a benign resolution change. A changed aspect ratio
      // means the model did not honour the template geometry — usually because
      // the input image never reached it and the output was free-generated at
      // the model's default size. Slices will be wrong in that case.
      const aspectDrift = Math.abs(scaleX / scaleY - 1);
      if (aspectDrift > 0.05) {
        console.warn(
          `[TemplateEngine] ⚠️ Aspect ratio changed by ${(aspectDrift * 100).toFixed(0)}% ` +
          `(template ${(templateInfo.templateW / templateInfo.templateH).toFixed(2)}:1 → ` +
          `output ${(imgW / imgH).toFixed(2)}:1). The model may have ignored the template — ` +
          `verify the input image is attached via "input_references".`
        );
      }
    } else {
      console.log('[TemplateEngine] ✅ Canvas dimensions preserved exactly.');
    }
  }

  // ── Slice each crop using stored layoutMetadata coordinates ──────────────────
  const result = [];

  // buildTemplate surrounds every crop with TEMPLATE_MARGIN of transparent space
  // so the model has somewhere to put lettering that does not fit the original
  // box — a translated sound effect is routinely wider or taller than the source.
  // Cutting exactly cropW x cropH threw that margin away and clipped the artwork.
  //
  // Slicing the margin back in cannot collide with a neighbouring slot: vertically
  // two crops are separated by TEMPLATE_MARGIN + SEPARATOR_H + TEMPLATE_MARGIN, and
  // horizontally a column is the widest crop + 2 * TEMPLATE_MARGIN. A full-margin
  // expansion therefore fills exactly the slot's own space and no more.
  const marginX = Math.round(TEMPLATE_MARGIN * scaleX);
  const marginY = Math.round(TEMPLATE_MARGIN * scaleY);

  for (const meta of layoutMetadata) {
    const cx = Math.round(meta.cropOffsetX * scaleX);
    const cy = Math.round(meta.cropOffsetY * scaleY);
    const cw = Math.round(meta.cropW * scaleX);
    const ch = Math.round(meta.cropH * scaleY);

    const x  = clamp(cx - marginX, 0, imgW - 1);
    const y  = clamp(cy - marginY, 0, imgH - 1);
    const x2 = clamp(cx + cw + marginX, x + 1, imgW);
    const y2 = clamp(cy + ch + marginY, y + 1, imgH);
    const w  = x2 - x;
    const h  = y2 - y;

    // Margin actually obtained on the top-left — smaller than marginX/Y for a
    // slot sitting against the canvas edge. Needed to report the trim offset
    // relative to the ORIGINAL crop origin, which is the anchor callers add to.
    const grewLeft = cx - x;
    const grewTop  = cy - y;

    const sliced = editedImg.clone().crop({ x, y, w, h });

    // Normalise back to page-pixel scale so callers get assets measured in the
    // same space as the region they were cut from.
    const pageW = Math.max(1, Math.round(w / scaleX));
    const pageH = Math.max(1, Math.round(h / scaleY));
    if (rescaled && (w !== pageW || h !== pageH)) {
      sliced.resize({ w: pageW, h: pageH });
    }

    // Shrink the asset onto the lettering the model drew. Everything we drop
    // here is transparent padding that would otherwise be laid over — and so
    // put at risk — original page artwork.
    const { img: trimmed, offsetX, offsetY, trimmed: didTrim } = trimTransparent(sliced);

    if (didTrim) {
      console.log(
        `[TemplateEngine] Trimmed ${meta.id} to ink: ${sliced.bitmap.width}x${sliced.bitmap.height} → ` +
        `${trimmed.bitmap.width}x${trimmed.bitmap.height} (+${offsetX},+${offsetY})`
      );
    } else if (trimmed.bitmap.width === pageW && trimmed.bitmap.height === pageH) {
      // Either the slot is fully opaque (the model ignored the transparent
      // background) or fully empty. Both mean the asset still covers the whole
      // crop, so the caller is pasting a full rectangle over the page.
      console.warn(
        `[TemplateEngine] ⚠️ Slot ${meta.id} has no transparent border to trim — ` +
        `the placed asset will cover the entire crop, overwriting original artwork.`
      );
    }

    if (process.env.DEBUG_SFX === 'true') {
      console.log(`\n[DEBUG-STAGE-2] Slice (Region ${meta.id}): x=${x} y=${y} w=${w} h=${h}`);
      const fs = await import('fs');
      await fs.promises.writeFile(
        `debug-slice-${meta.id}.png`,
        await trimmed.getBuffer('image/png')
      );
    }

    // trimX/trimY are page-pixel offsets from the ORIGINAL crop origin, so
    // callers add them straight onto the paste position. offsetX/offsetY are
    // measured from the expanded slice, so subtract the margin we actually took.
    // A negative result is the whole point of this change: it means the model
    // drew outside the box the user dragged, and the asset now starts there
    // instead of being clipped to the box.
    const trimX = offsetX - Math.round(grewLeft / scaleX);
    const trimY = offsetY - Math.round(grewTop  / scaleY);

    if (trimX < 0 || trimY < 0) {
      console.log(
        `[TemplateEngine] ${meta.id} overflows its box by ${Math.max(0, -trimX)}px left / ` +
        `${Math.max(0, -trimY)}px top — kept (previously clipped).`
      );
    }

    result.push({ id: meta.id, jimg: trimmed, trimX, trimY });
  }

  console.log(`[TemplateEngine] Sliced ${result.length} crops from edited template`);
  return result;
}
