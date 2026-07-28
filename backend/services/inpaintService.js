/**
 * Inpaint Service — Proxies inpainting requests to a local IOPaint server.
 * IOPaint runs LaMa (or other models) and exposes a REST API.
 * 
 * Expected IOPaint endpoint: POST http://127.0.0.1:8080/api/v1/inpaint
 * Payload: { image: base64, mask: base64 } + model parameters
 * Response: raw image bytes (image/png)
 */

const getIopaintBase = () => process.env.IOPAINT_URL || 'http://207.180.236.59:8080';

/**
 * Check if IOPaint server is running and responsive.
 * @returns {Promise<{available: boolean, model?: string, error?: string}>}
 */
export async function checkIOPaintStatus() {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000);

    const response = await fetch(`${getIopaintBase()}/api/v1/server-config`, {
      signal: controller.signal
    });
    clearTimeout(timeout);

    if (!response.ok) {
      return { available: false, error: `IOPaint returned HTTP ${response.status}` };
    }

    const config = await response.json();
    const currentModelInfo = config.modelInfos?.find(m => m.name === 'lama') || config.modelInfos?.[0];

    return {
      available: true,
      model: currentModelInfo?.name || 'unknown',
      plugins: config.plugins?.map(p => p.name) || []
    };
  } catch (err) {
    return {
      available: false,
      error: err.name === 'AbortError'
        ? 'IOPaint server not responding (timeout)'
        : `IOPaint server not reachable: ${err.message}`
    };
  }
}

/**
 * Send an image + mask to IOPaint for inpainting.
 * 
 * @param {string} imageBase64 - Full base64 data URL of the image (e.g., "data:image/png;base64,...")
 * @param {string} maskBase64  - Full base64 data URL of the mask (white = area to inpaint)
 * @returns {Promise<string>} - base64 data URL of the inpainted result
 */
export async function applyInpaint(imageBase64, maskBase64) {
  // Preserve the original data URL format, or normalize if raw base64
  const normalizeDataUrl = (b64, fallbackType = 'image/png') => {
    if (b64.startsWith('data:image/')) return b64; // Already a proper data URL
    return `data:${fallbackType};base64,${b64}`;
  };

  const payload = {
    image: normalizeDataUrl(imageBase64, 'image/jpeg'),
    mask: normalizeDataUrl(maskBase64, 'image/png'),

    // LaMa-specific settings (no prompt needed)
    // Crop strategy: only processes the masked region + margin, much faster than 'Original'
    hd_strategy: 'Crop',
    hd_strategy_crop_trigger_size: 256,
    hd_strategy_crop_margin: 64,
    hd_strategy_resize_limit: 512,

    // These are ignored by LaMa but required by the schema
    prompt: '',
    negative_prompt: '',
    sd_steps: 1,
    sd_guidance_scale: 1,
    sd_seed: 42
  };

  const http = await import('http');
  const url = new URL(`${getIopaintBase()}/api/v1/inpaint`);
  console.log('[InpaintService Debug] Connecting to IOPaint URL:', url.href, 'process.env.IOPAINT_URL =', process.env.IOPAINT_URL);
  const bodyData = Buffer.from(JSON.stringify(payload), 'utf8');

  return new Promise((resolve, reject) => {
    const req = http.request({
      hostname: url.hostname,
      port: url.port,
      path: url.pathname,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': bodyData.length
      },
      timeout: 180000 // 180s timeout
    }, (res) => {
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => {
        const buffer = Buffer.concat(chunks);
        if (res.statusCode < 200 || res.statusCode >= 300) {
          return reject(new Error(`IOPaint inpaint failed (HTTP ${res.statusCode}): ${buffer.toString('utf8')}`));
        }
        const contentType = res.headers['content-type'] || 'image/png';
        const base64 = buffer.toString('base64');
        resolve(`data:${contentType};base64,${base64}`);
      });
    });

    req.on('timeout', () => {
      req.destroy();
      reject(new Error('IOPaint inpaint request timed out (180s). The image may be too large for CPU processing.'));
    });

    req.on('error', (err) => {
      reject(new Error(`IOPaint inpaint request failed: ${err.message}`));
    });

    req.write(bodyData);
    req.end();
  });
}
