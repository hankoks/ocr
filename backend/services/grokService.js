import axios from 'axios';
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

  const model = opts.model || 'grok-2-vision-1212';
  const temperature = opts.temperature !== undefined ? opts.temperature : 0.7;
  const maxTokens = opts.maxTokens || 4096;
  const timeoutMs = opts.timeoutMs || 120000;

  const payload = {
    model,
    messages,
    temperature,
    max_tokens: maxTokens,
    stream: false
  };

  if (opts.responseFormat) payload.response_format = opts.responseFormat;
  if (opts.repetition_penalty) payload.repetition_penalty = opts.repetition_penalty;
  if (opts.frequency_penalty !== undefined) payload.frequency_penalty = opts.frequency_penalty;
  if (opts.presence_penalty !== undefined) payload.presence_penalty = opts.presence_penalty;

  try {
    const response = await axios.post(`${XAI_BASE}/chat/completions`, payload, {
      headers: buildOpenAIHeaders(apiKey),
      timeout: timeoutMs,
      maxBodyLength: Infinity,
      maxContentLength: Infinity
    });

    const data = response.data;
    const content = data.choices?.[0]?.message?.content || '';
    const finishReason = data.choices?.[0]?.finish_reason || 'unknown';
    const usage = data.usage || { prompt_tokens: 0, completion_tokens: 0 };

    if (!content.trim()) {
      throw new Error('Grok returned an empty response.');
    }

    if (opts.returnFullResponse) {
      return {
        content: content.trim(),
        finishReason,
        usage,
        rawPayload: { model, temperature, max_tokens: maxTokens, stream: false }
      };
    }

    return content.trim();
  } catch (err) {
    if (axios.isAxiosError(err)) {
      if (err.code === 'ECONNABORTED') {
        throw new Error(`Grok API timed out after ${timeoutMs / 1000}s`);
      }
      if (err.response) {
        if (err.response.status === 401) {
          throw new Error('Invalid XAI_API_KEY. Check your key at https://console.x.ai');
        }
        if (err.response.status === 429) {
          throw new Error('Grok API rate limit exceeded. Wait a moment and retry.');
        }
        throw new Error(`Grok API HTTP ${err.response.status}: ${JSON.stringify(err.response.data).substring(0, 200)}`);
      }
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
