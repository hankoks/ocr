import axios from 'axios';
import * as fs from 'fs';
export function getOpenRouterKey() {
  return process.env.OPENROUTER_API_KEY || '';
}

/**
 * callOpenRouterImage
 *
 * Sends an image + text prompt to an image-generating model on OpenRouter
 * (e.g. google/gemini-2.0-flash-exp:image).
 *
 * The model is expected to return the edited/generated image as an image_url
 * content block in the chat completion response.
 *
 * @param {string} imageDataUrl  - data:image/…;base64,… of the input image
 * @param {string} textPrompt    - instruction for the model
 * @param {string} model         - OpenRouter model ID
 * @param {Object} opts          - { timeoutMs }
 * @returns {{ resultImageDataUrl: string, usedModel: string }}
 */
export async function callOpenRouterImage(imageDataUrl, textPrompt, model, opts = {}) {
  const apiKey = getOpenRouterKey();
  if (!apiKey || apiKey === 'your_openrouter_api_key_here') {
    throw new Error('OPENROUTER_API_KEY not configured.');
  }

  const usedModel  = model || process.env.SFX_IMAGE_MODEL || 'google/gemini-3.1-flash-lite-image';
  const timeoutMs  = opts.timeoutMs || 180000; // image edits can take up to 3 min

  const payload = {
    model: usedModel,
    messages: [
      {
        role: 'user',
        content: [
          { type: 'text',      text: textPrompt },
          { type: 'image_url', image_url: { url: imageDataUrl } }
        ]
      }
    ],
    stream: false,
    // OpenRouter docs: text must come before image in modalities array
    modalities: ['text', 'image'],
  };

  console.log(`[OpenRouterImage] Sending image-edit request — model: ${usedModel}`);

  const response = await axios.post('https://openrouter.ai/api/v1/chat/completions', payload, {
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`,
      'HTTP-Referer': 'http://localhost:3001',
      'X-Title': 'LensOCR-SFX'
    },
    timeout: timeoutMs,
    maxBodyLength: Infinity,
    maxContentLength: Infinity
  });

  const data         = response.data;
  const finishReason = data.choices?.[0]?.finish_reason;
  const message      = data.choices?.[0]?.message;
  const content      = message?.content;  // Standard OpenRouter field (may be null for Gemini)
  const parts        = message?.parts;    // Gemini native field (array of {text?, inlineData?})
  const images       = message?.images;   // ← OpenRouter extension: image array for Gemini image models

  // ── Write FULL response to debug file for complete inspection ─────────────────
  try {
    fs.writeFileSync(
      'debug_openrouter_image_response.json',
      JSON.stringify(data, null, 2)
    );
  } catch (_) { /* non-fatal */ }

  console.log('[OpenRouterImage] RAW response summary:', JSON.stringify({
    id:            data.id,
    model:         data.model,
    finish_reason: finishReason,
    image_tokens:  data.usage?.completion_tokens_details?.image_tokens,
    content_type:  Array.isArray(content) ? `array[${content.length}]` : typeof content,
    has_images:    Array.isArray(images),
    images_count:  Array.isArray(images) ? images.length : 0,
    has_parts:     Array.isArray(parts),
    parts_count:   Array.isArray(parts) ? parts.length : 0,
    error:         data.error,
  }, null, 2));

  // Surface OpenRouter-level errors
  if (data.error) {
    throw new Error(`[OpenRouterImage] API error (${data.error.code || 'unknown'}): ${data.error.message}`);
  }

  // ── Extract image from response ───────────────────────────────────────────────
  // For google/gemini-3.1-flash-lite-image via OpenRouter, the image is returned in
  // message.images[] (OpenRouter-specific extension), NOT in message.content or message.parts.
  // We check all known locations in priority order.
  let resultImageDataUrl = null;

  // Helper: scan a list of blocks for an image
  function extractImage(blocks) {
    if (!Array.isArray(blocks)) return null;
    for (const block of blocks) {
      // Standard OpenRouter image_url block
      if (block.type === 'image_url' && block.image_url?.url) {
        return block.image_url.url;
      }
      // Gemini native inlineData part  ← THIS is where Gemini puts images
      if (block.inlineData?.data) {
        const mime = block.inlineData.mimeType || 'image/png';
        return `data:${mime};base64,${block.inlineData.data}`;
      }
      // Gemini inlineData via type='image'
      if (block.type === 'image' && block.inlineData?.data) {
        const mime = block.inlineData.mimeType || 'image/png';
        return `data:${mime};base64,${block.inlineData.data}`;
      }
      // Anthropic-style inline data block
      if (block.type === 'image' && block.source?.data) {
        const mime = block.source.media_type || 'image/png';
        return `data:${mime};base64,${block.source.data}`;
      }
      // Direct image data object
      if (block.image?.data) {
        const mime = block.image.mimeType || 'image/png';
        return `data:${mime};base64,${block.image.data}`;
      }
    }
    return null;
  }

  // 1) ✅ message.images[] — OpenRouter extension for Gemini image models (CONFIRMED location)
  if (!resultImageDataUrl && Array.isArray(images)) {
    resultImageDataUrl = extractImage(images);
    if (resultImageDataUrl) console.log('[OpenRouterImage] ✅ Image found in message.images[]');
  }

  // 2) message.parts — Gemini native format (fallback)
  if (!resultImageDataUrl && Array.isArray(parts)) {
    resultImageDataUrl = extractImage(parts);
    if (resultImageDataUrl) console.log('[OpenRouterImage] Image found in message.parts');
  }

  // 3) message.content array — standard OpenRouter normalized format (fallback)
  if (!resultImageDataUrl && Array.isArray(content)) {
    resultImageDataUrl = extractImage(content);
    if (resultImageDataUrl) console.log('[OpenRouterImage] Image found in message.content (array)');
  }

  // 4) content as plain URL string (unlikely but handle it)
  if (!resultImageDataUrl && typeof content === 'string' && content.startsWith('http')) {
    resultImageDataUrl = content.trim();
    console.log('[OpenRouterImage] Image found as plain URL string in content');
  }

  if (!resultImageDataUrl) {
    throw new Error(
      `[OpenRouterImage] Model did not return an image. ` +
      `finish_reason="${finishReason}", image_tokens=${data.usage?.completion_tokens_details?.image_tokens ?? 0}. ` +
      `Full response saved to debug_openrouter_image_response.json`
    );
  }

  // If the returned value is a remote HTTP URL, fetch and convert to data URL
  if (resultImageDataUrl.startsWith('http')) {
    console.log('[OpenRouterImage] Fetching remote image URL...');
    const fetchRes = await axios.get(resultImageDataUrl, { responseType: 'arraybuffer', timeout: 60000 });
    const base64   = Buffer.from(fetchRes.data).toString('base64');
    const mime     = fetchRes.headers['content-type'] || 'image/png';
    resultImageDataUrl = `data:${mime};base64,${base64}`;
  }

  console.log(`[OpenRouterImage] Success — image ready (${resultImageDataUrl.length} chars)`);
  return { resultImageDataUrl, usedModel };
}

// ─── Riverflow V2.5 Pro Image Generation ──────────────────────────────────────

/**
 * callRiverflowImage
 *
 * Sends a template image + prompt to Sourceful: Riverflow V2.5 Pro via
 * OpenRouter's dedicated /api/v1/images endpoint.
 *
 * Riverflow uses a separate images endpoint (not chat completions) and returns
 * an OpenAI-style image generation response: { data: [{ b64_json, url }] }.
 *
 * The template is sent as a base64 data URL. Sourceful imposes a 4.5 MB
 * request-size limit — a size guard rejects templates that would exceed it.
 *
 * Parameters via image_config:
 *   resolution       = "1k"          — 1K output resolution
 *   aspect_ratio     = "auto"        — preserve input aspect ratio
 *   background_mode  = "transparent" — fully transparent PNG background
 *   output_format    = "png"         — PNG with alpha channel
 *
 * @param {string} imageDataUrl   - data:image/png;base64,… of the template
 * @param {string} textPrompt     - SFX translation instruction
 * @param {Object} opts           - { timeoutMs, quality }
 * @returns {{ resultImageDataUrl: string }}
 */
/**
 * Identify an image format from its magic bytes.
 * Providers routinely mislabel (or omit) the mime type, so the bytes are the
 * only trustworthy source.
 *
 * @param {Buffer} buf
 * @returns {string|null} mime type, or null if unrecognised
 */
function sniffImageMime(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf[0] === 0x89 && buf.toString('latin1', 1, 4) === 'PNG')            return 'image/png';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff)               return 'image/jpeg';
  if (buf.toString('latin1', 0, 4) === 'RIFF' &&
      buf.toString('latin1', 8, 12) === 'WEBP')                            return 'image/webp';
  if (buf.toString('latin1', 0, 3) === 'GIF')                              return 'image/gif';
  if (buf[0] === 0x42 && buf[1] === 0x4d)                                  return 'image/bmp';
  if ((buf[0] === 0x49 && buf[1] === 0x49) ||
      (buf[0] === 0x4d && buf[1] === 0x4d))                                return 'image/tiff';
  if (buf.toString('latin1', 4, 8) === 'ftyp' &&
      buf.toString('latin1', 8, 12).startsWith('avif'))                    return 'image/avif';
  return null;
}

export async function callRiverflowImage(imageDataUrl, textPrompt, opts = {}) {
  const apiKey = getOpenRouterKey();
  if (!apiKey || apiKey === 'your_openrouter_api_key_here') {
    throw new Error('OPENROUTER_API_KEY not configured.');
  }

  const timeoutMs = opts.timeoutMs || 300000; // Riverflow can take up to 5 min
  const quality   = opts.quality   || 'high';

  // ── Size guard (Sourceful 4.5 MB request limit) ───────────────────────────
  // The base64 payload grows roughly 4/3×. We check the raw data URL length.
  const MAX_PAYLOAD_BYTES = 4 * 1024 * 1024; // 4 MB — leave 0.5 MB margin
  const base64Part = imageDataUrl.split(',')[1] || '';
  const estimatedBytes = Math.ceil(base64Part.length * 0.75);
  if (estimatedBytes > MAX_PAYLOAD_BYTES) {
    throw new Error(
      `[Riverflow] Template image is too large for Riverflow (${(estimatedBytes / 1024 / 1024).toFixed(1)} MB > 4 MB limit). ` +
      `Reduce the number of SFX regions per batch or lower the padding.`
    );
  }

  const payload = {
    model: 'sourceful/riverflow-v2.5-pro',
    prompt: textPrompt,
    // NOTE: image-to-image input goes in `input_references`. A bare `image`
    // field is NOT recognised by OpenRouter's /images endpoint — it is dropped
    // silently, turning the request into plain text-to-image (the model then
    // invents a generic SFX sheet instead of editing the template).
    input_references: [
      { type: 'image_url', image_url: { url: imageDataUrl } },
    ],
    // NOTE: `output_format` and `background` are TOP-LEVEL OpenRouter fields.
    // Nesting them inside image_config makes them silently ignored, and the
    // provider then falls back to its default — lossy WebP, which Jimp cannot
    // decode AND which has no alpha channel (destroying the transparency).
    output_format: 'png',
    background:    'transparent',
    image_config: {
      resolution:      '1k',
      aspect_ratio:    'auto',
      background_mode: 'transparent',
    },
    quality,
  };

  console.log(`[Riverflow] Sending image-edit request (template ~${(estimatedBytes / 1024).toFixed(0)} KB)`);

  const response = await axios.post('https://openrouter.ai/api/v1/images', payload, {
    headers: {
      'Content-Type':  'application/json',
      'Authorization': `Bearer ${apiKey}`,
      'HTTP-Referer':  'http://localhost:3001',
      'X-Title':       'LensOCR-SFX',
    },
    timeout: timeoutMs,
    maxBodyLength:    Infinity,
    maxContentLength: Infinity,
  });

  const data = response.data;

  // ── Write debug response ──────────────────────────────────────────────────
  try {
    fs.writeFileSync(
      'debug_riverflow_image_response.json',
      JSON.stringify(data, null, 2)
    );
  } catch (_) { /* non-fatal */ }

  // Surface API-level errors
  if (data.error) {
    throw new Error(
      `[Riverflow] API error (${data.error.code || 'unknown'}): ${data.error.message}`
    );
  }

  // NOTE: do NOT gate on usage.prompt_tokens — Sourceful reports 0 even when the
  // input image was read and edited correctly. Whether the template actually
  // reached the model shows up in the returned geometry instead: a genuine edit
  // preserves the template's aspect ratio, while a free-generated image falls
  // back to the model's default square. sliceTemplate() warns on that mismatch.

  // ── Extract image from OpenAI-style response ─────────────────────────────
  // { data: [{ b64_json: "...", url: "..." }] }
  const imageItem = data?.data?.[0];
  if (!imageItem) {
    throw new Error(
      `[Riverflow] No image returned. Full response saved to debug_riverflow_image_response.json`
    );
  }

  let base64 = null;
  let mime   = null;

  if (imageItem.b64_json) {
    // Preferred path — inline base64
    base64 = imageItem.b64_json;
    mime   = imageItem.media_type || null;
    console.log('[Riverflow] ✅ Image found in data[0].b64_json');
  } else if (imageItem.url) {
    // Fallback — fetch from remote URL
    console.log('[Riverflow] Fetching remote image URL...');
    const fetchRes = await axios.get(imageItem.url, { responseType: 'arraybuffer', timeout: 60000 });
    base64 = Buffer.from(fetchRes.data).toString('base64');
    mime   = fetchRes.headers['content-type'] || null;
    console.log('[Riverflow] ✅ Image fetched from remote URL');
  } else {
    throw new Error(
      `[Riverflow] data[0] contains neither b64_json nor url. ` +
      `Full response saved to debug_riverflow_image_response.json`
    );
  }

  // ── Trust the bytes, not the label ────────────────────────────────────────
  // The provider may ignore output_format and return WebP regardless. Sniffing
  // the magic bytes keeps the data URL honest so downstream decoders get a
  // truthful mime type instead of a mislabeled buffer.
  const buffer     = Buffer.from(base64, 'base64');
  const actualMime = sniffImageMime(buffer) || mime;

  if (mime && actualMime && mime !== actualMime) {
    console.warn(`[Riverflow] ⚠️ media_type says "${mime}" but bytes are "${actualMime}" — trusting bytes.`);
  }

  if (actualMime && actualMime !== 'image/png') {
    throw new Error(
      `[Riverflow] Expected a PNG but the provider returned "${actualMime}". ` +
      `The SFX pipeline needs PNG with an alpha channel — WebP/JPEG output loses ` +
      `the transparent background. Check that "output_format" is sent as a ` +
      `top-level request field (not inside image_config).`
    );
  }

  const resultImageDataUrl = `data:${actualMime || 'image/png'};base64,${base64}`;
  console.log(`[Riverflow] Success — transparent PNG ready (${buffer.length} bytes)`);
  return { resultImageDataUrl };
}

export async function callOpenRouter(messages, opts = {}) {
  const apiKey = getOpenRouterKey();
  if (!apiKey || apiKey === 'your_openrouter_api_key_here') {
    throw new Error('OPENROUTER_API_KEY not configured. Add your OpenRouter API key to the .env file.');
  }

  const model = opts.model || process.env.GROK_TEXT_MODEL || 'x-ai/grok-4.3';
  const temperature = opts.temperature ?? 0.3;
  const maxTokens = opts.maxTokens || 4096;
  const timeoutMs = opts.timeoutMs || 120000;

  const payload = {
    model,
    messages,
    temperature,
    max_tokens: maxTokens,
    stream: false
  };

  if (opts.responseFormat) {
    payload.response_format = opts.responseFormat;
  }

  if (opts.repetition_penalty) {
    payload.repetition_penalty = opts.repetition_penalty;
  }

  if (opts.frequency_penalty !== undefined) {
    payload.frequency_penalty = opts.frequency_penalty;
  }

  if (opts.presence_penalty !== undefined) {
    payload.presence_penalty = opts.presence_penalty;
  }

  if (opts.reasoningEffort && opts.reasoningEffort !== 'none') {
    payload.reasoning = { effort: opts.reasoningEffort };
  }

  try {
    fs.writeFileSync('openrouter_payload.json', JSON.stringify(payload, null, 2));
    
    const response = await axios.post('https://openrouter.ai/api/v1/chat/completions', payload, {
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`,
        'HTTP-Referer': 'http://localhost:3001',
        'X-Title': 'LensOCR'
      },
      timeout: timeoutMs,
      maxBodyLength: Infinity,
      maxContentLength: Infinity
    });

    const data = response.data;
    const finishReason = data.choices?.[0]?.finish_reason || 'unknown';
    const content = data.choices?.[0]?.message?.content || '';
    const usage = data.usage || { prompt_tokens: 0, completion_tokens: 0 };
    
    if (finishReason === 'length') {
      console.warn(`[OpenRouter] WARNING: Response was TRUNCATED (finish_reason=length). Model: ${model}, output length: ${content.length} chars`);
    }
    
    if (!content.trim()) {
      throw new Error('OpenRouter returned an empty response.');
    }
    
    if (opts.returnFullResponse) {
      return {
        content: content.trim(),
        finishReason,
        usage,
        rawPayload: { ...payload, messages: '<messages omitted for logs>' }
      };
    }
    
    return content.trim();
  } catch (err) {
    if (axios.isAxiosError(err)) {
      if (err.code === 'ECONNABORTED') {
        throw new Error(`OpenRouter API timed out after ${timeoutMs / 1000}s`);
      }
      if (err.response) {
        if (err.response.status === 401) {
          throw new Error('Invalid OPENROUTER_API_KEY. Check your key at openrouter.ai');
        }
        if (err.response.status === 429) {
          throw new Error('Rate limit exceeded (HTTP 429). The provider is currently overloaded. Please retry shortly.');
        }
        throw new Error(`OpenRouter API HTTP ${err.response.status}: ${JSON.stringify(err.response.data).substring(0, 200)}`);
      }
    }
    throw err;
  }
}

export async function validateOpenRouterModels(visionModel, textModel) {
  const apiKey = getOpenRouterKey();
  if (!apiKey || apiKey === 'your_openrouter_api_key_here') return true;

  try {
    const res = await fetch('https://openrouter.ai/api/v1/models', {
      headers: { 'Authorization': `Bearer ${apiKey}` }
    });
    if (!res.ok) return true; // skip validation if API is down
    const data = await res.json();
    const availableModels = data.data.map(m => m.id);

    const checkModel = (model) => {
      if (!availableModels.includes(model)) {
        console.error(`\x1b[31m[Fatal Error] Configured OpenRouter model '${model}' is NOT available on your account or has been deprecated.\x1b[0m`);
        console.error(`\x1b[33mAvailable x-ai models:\x1b[0m`);
        availableModels.filter(m => m.includes('x-ai')).forEach(m => console.error(`  - ${m}`));
        return false;
      }
      return true;
    };

    const isVisionOk = checkModel(visionModel);
    const isTextOk = checkModel(textModel);

    return isVisionOk && isTextOk;
  } catch (err) {
    return true; // network error, let it pass
  }
}
