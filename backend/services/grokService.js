import { callOpenRouter, getOpenRouterKey } from './openRouterService.js';

const XAI_BASE = 'https://api.x.ai/v1';

export function getXaiKey() {
  return process.env.XAI_API_KEY || '';
}

export async function callGrok(messages, opts = {}) {
  const apiKey = getXaiKey();
  const isDummyKey = !apiKey || apiKey === 'your_grok_api_key_here' || apiKey.startsWith('xai-bIND');
  const openRouterKey = getOpenRouterKey();

  if (isDummyKey && openRouterKey) {
    let fallbackModel = opts.model || process.env.GROK_VISION_MODEL || 'x-ai/grok-4.3';
    if (fallbackModel && !fallbackModel.includes('/')) {
      fallbackModel = process.env.GROK_TEXT_MODEL || 'x-ai/grok-4.3';
    }
    return callOpenRouter(messages, {
      ...opts,
      model: fallbackModel
    });
  }

  if (isDummyKey) {
    throw new Error('XAI_API_KEY not configured. Add your Grok API key to the .env file. Get one at https://console.x.ai');
  }

  const model = opts.model || 'grok-3-mini-fast';
  const temperature = opts.temperature ?? 0.3;
  const maxTokens = opts.maxTokens || 4096;
  const timeoutMs = opts.timeoutMs || 120000;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(`${XAI_BASE}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model,
        messages,
        temperature,
        max_tokens: maxTokens,
        stream: false
      }),
      signal: controller.signal
    });

    clearTimeout(timeout);

    if (!response.ok) {
      const errBody = await response.text().catch(() => '');
      if (response.status === 401) {
        throw new Error('Invalid XAI_API_KEY. Check your key at https://console.x.ai');
      }
      if (response.status === 429) {
        throw new Error('Grok API rate limit exceeded. Wait a moment and retry.');
      }
      throw new Error(`Grok API HTTP ${response.status}: ${errBody.substring(0, 200)}`);
    }

    const data = await response.json();
    const content = data.choices?.[0]?.message?.content || '';
    if (!content.trim()) {
      throw new Error('Grok returned an empty response.');
    }
    return content.trim();
  } catch (err) {
    clearTimeout(timeout);
    if (err.name === 'AbortError') {
      throw new Error(`Grok API timed out after ${timeoutMs / 1000}s`);
    }
    throw err;
  }
}

export function buildVisionUserMessage(textPrompt, imageDataUrl) {
  return {
    role: 'user',
    content: [
      { type: 'text', text: textPrompt },
      {
        type: 'image_url',
        image_url: { url: imageDataUrl }
      }
    ]
  };
}
