import { authFetch } from '../auth/authApi.js';

/**
 * SfxTranslationService
 *
 * Calls the backend SFX translation pipeline and receives transparent PNG
 * assets instead of a composited page image.
 *
 * The pipeline now uses Sourceful: Riverflow V2.5 Pro via OpenRouter's
 * /api/v1/images endpoint. Each returned SFX asset is a transparent PNG
 * that the compositor (SFXAssetOverlay) places and allows the user to drag.
 */
/**
 * Image formats the backend (Jimp v1) can decode. Anything else — most
 * notably WebP — must be re-encoded client-side before upload, or the
 * pipeline fails with "Mime type image/xxx does not support decoding".
 */
const BACKEND_DECODABLE = /^data:image\/(jpeg|jpg|png|bmp|gif|tiff)\b/i;

export const SfxTranslationService = {

  /**
   * Run the full automatic SFX template pipeline (legacy — uses Riverflow API).
   *
   * @param {Object} params
   *   pageImageDataUrl {string}   - Full page image as data URL
   *   sfxRegions       {Array}    - [{ id, x, y, width, height, padding }]
   *   targetLang       {string}   - e.g. 'English' (kept for future language support)
   *   model            {string?}  - ignored; always uses Riverflow V2.5 Pro
   *   onProgress       {Function} - (percent, message) => void
   * @returns {{ success, pageWidth, pageHeight, sfx: [{ id, x, y, width, height, png }], sfxCount }}
   */
  async run({ pageImageDataUrl, sfxRegions, targetLang = 'English', model, onProgress = () => {} }) {
    if (!pageImageDataUrl) throw new Error('No page image provided.');
    if (!sfxRegions || sfxRegions.length === 0) throw new Error('No SFX regions selected.');

    onProgress(10, 'Sending request to server...');

    // ── Compress page image to JPEG before sending ───────────────────────────
    // Reduces upload payload while keeping enough quality for SFX extraction.
    // Falls back to original data URL on failure.
    const compressedPageImage = await SfxTranslationService._compressToJpeg(pageImageDataUrl);

    onProgress(10, 'Sending request to server...');

    const body = {
      pageImage:  compressedPageImage,
      sfxRegions,
      targetLang,
    };
    if (model) body.model = model;

    const response = await authFetch('/api/sfx/translate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const errData = await response.json().catch(() => ({}));
      throw new Error(errData.error || `Server error: HTTP ${response.status}`);
    }

    onProgress(99, 'Processing complete.');
    const result = await response.json();

    // Normalise the result — add sfxCount for store compatibility
    return {
      ...result,
      sfxCount: result.sfx?.length ?? 0,
    };
  },

  // ─── Manual two-step workflow ──────────────────────────────────────────────

  /**
   * Phase 1 — Build template(s) from SFX regions, with no API call.
   *
   * The server crops each region, packs them into transparent grid PNG(s) and
   * returns them alongside the layout metadata needed for Phase 2.
   *
   * @param {Object} params
   *   pageImageDataUrl {string}  - Full page image as data URL
   *   sfxRegions       {Array}   - [{ id, x, y, width, height, padding }]
   * @returns {{
   *   chunks:    [{ index, templatePng, layoutMetadata, templateInfo }],
   *   pageWidth:  number,
   *   pageHeight: number
   * }}
   */
  async buildTemplate({ pageImageDataUrl, sfxRegions }) {
    if (!pageImageDataUrl) throw new Error('No page image provided.');
    if (!sfxRegions || sfxRegions.length === 0) throw new Error('No SFX regions selected.');

    // Do NOT compress to JPEG here — this call only hits our own backend
    // (no external API quota) and the crops are tiny, so source quality
    // matters far more than upload size.  Sending at original quality ensures
    // the 2× upscaled template PNG stays sharp for chat-model vision.
    //
    // Exception: if the source is WebP (Jimp cannot decode it), convert to
    // high-quality JPEG (0.95) as a fallback so the backend doesn't reject it.
    const BACKEND_DECODABLE = /^data:image\/(jpeg|jpg|png|bmp|gif|tiff)\b/i;
    const pageImage = BACKEND_DECODABLE.test(pageImageDataUrl)
      ? pageImageDataUrl
      : await SfxTranslationService._compressToJpeg(pageImageDataUrl, 0.95);

    const response = await authFetch('/api/sfx/build-template', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pageImage, sfxRegions }),
    });

    if (!response.ok) {
      const errData = await response.json().catch(() => ({}));
      throw new Error(errData.error || `Server error: HTTP ${response.status}`);
    }

    return response.json(); // { chunks, pageWidth, pageHeight }
  },

  /**
   * Phase 2 — Slice the user-uploaded translated template(s) into individual
   * transparent SFX assets, with no API call.
   *
   * The layoutMetadata and templateInfo returned by buildTemplate() must be
   * round-tripped back here so the server can reconstruct slice coordinates.
   *
   * @param {Object} params
   *   chunks     {Array}  - [{
   *                           index,
   *                           translatedPng,   // data URL of the translated PNG
   *                           layoutMetadata,  // from buildTemplate() response
   *                           templateInfo     // from buildTemplate() response
   *                         }]
   *   pageWidth  {number} - from buildTemplate() response
   *   pageHeight {number} - from buildTemplate() response
   * @returns {{ success, width, height, sfx: [...], sfxCount }}
   */
  async processTemplate({ chunks, pageWidth, pageHeight }) {
    if (!chunks || chunks.length === 0) throw new Error('No translated chunks to process.');

    const response = await authFetch('/api/sfx/process-template', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chunks, pageWidth, pageHeight }),
    });

    if (!response.ok) {
      const errData = await response.json().catch(() => ({}));
      throw new Error(errData.error || `Server error: HTTP ${response.status}`);
    }

    const result = await response.json();
    return { ...result, sfxCount: result.sfx?.length ?? 0 };
  },

  /**
   * Compress a data URL to JPEG at 0.88 quality using a canvas element.
   *
   * NOTE: We use JPEG (not WebP) because the backend Jimp library does not
   * support WebP decoding. When the source format is one the backend cannot
   * read, the re-encoded JPEG is used unconditionally — even if it is larger
   * than the original — because sending the original would fail the pipeline.
   * For formats the backend already understands we keep whichever is smaller.
   *
   * @param {string} dataUrl
   * @param {number} [quality=0.88]  - JPEG quality (0-1)
   * @returns {Promise<string>}
   */
  async _compressToJpeg(dataUrl, quality = 0.88) {
    const decodable = BACKEND_DECODABLE.test(dataUrl);

    // Skip if already a small JPEG — no point re-encoding
    if (dataUrl.startsWith('data:image/jpeg') && dataUrl.length < 500_000) return dataUrl;

    const jpegUrl = await SfxTranslationService._reencodeToJpeg(dataUrl, quality);

    if (!jpegUrl) {
      if (decodable) return dataUrl;
      const mime = dataUrl.slice(5, dataUrl.indexOf(';')) || 'unknown';
      throw new Error(
        `Could not convert the page image (${mime}) to a supported format. ` +
        `Re-upload the page as PNG or JPEG.`
      );
    }

    // Undecodable source (e.g. WebP): must send the JPEG regardless of size.
    if (!decodable) return jpegUrl;
    return jpegUrl.length < dataUrl.length ? jpegUrl : dataUrl;
  },

  /**
   * Draw a data URL onto a canvas and export it as JPEG.
   *
   * @param {string} dataUrl
   * @param {number} [quality=0.88]
   * @returns {Promise<string|null>} JPEG data URL, or null if re-encoding failed
   */
  async _reencodeToJpeg(dataUrl, quality = 0.88) {
    try {
      if (typeof document === 'undefined') return null;

      return await new Promise((resolve) => {
        const img = new Image();
        img.onload = () => {
          try {
            const canvas = document.createElement('canvas');
            canvas.width  = img.naturalWidth;
            canvas.height = img.naturalHeight;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0);
            resolve(canvas.toDataURL('image/jpeg', quality));
          } catch (e) {
            console.warn('[SfxTranslationService] JPEG re-encode failed:', e);
            resolve(null);
          }
        };
        img.onerror = () => resolve(null);
        img.src = dataUrl;
      });
    } catch {
      return null;
    }
  },

  /**
   * Extract the page image from the DOM <img> element or pagesCache as a data URL.
   *
   * @param {string} pageId
   * @returns {Promise<string|null>} data URL or null
   */
  async extractPageImage(pageId) {
    // 1. Try to grab from the DOM <img> element (most reliable, zero IDB risk)
    const imgElement = document.querySelector(`img[alt="Page ${pageId}"]`);
    if (imgElement && imgElement.complete && imgElement.naturalWidth > 0) {
      try {
        const canvas = document.createElement('canvas');
        canvas.width  = imgElement.naturalWidth;
        canvas.height = imgElement.naturalHeight;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(imgElement, 0, 0);
        return canvas.toDataURL('image/jpeg', 0.95);
      } catch (e) {
        console.warn('[SfxTranslationService] Canvas extraction failed:', e);
      }
    }

    // 2. Fallback: read from IndexedDB
    try {
      const { getImage, blobToDataUrl } = await import('../db.js');
      const blob = await getImage(pageId, 'original');
      if (blob) return blobToDataUrl(blob);
    } catch (e) {
      console.warn('[SfxTranslationService] IDB read failed:', e);
    }

    return null;
  },
};
