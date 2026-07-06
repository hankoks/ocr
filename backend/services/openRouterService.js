import * as fs from 'fs';
export function getOpenRouterKey() {
  return process.env.OPENROUTER_API_KEY || '';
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

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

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

  if (opts.reasoningEffort && opts.reasoningEffort !== 'none') {
    payload.reasoning = { effort: opts.reasoningEffort };
  }

  try {
    fs.writeFileSync('openrouter_payload.json', JSON.stringify(payload, null, 2));
    const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`,
        'HTTP-Referer': 'http://localhost:3001',
        'X-Title': 'LensOCR'
      },
      body: JSON.stringify(payload),
      signal: controller.signal
    });

    clearTimeout(timeout);

    if (!response.ok) {
      const errBody = await response.text().catch(() => '');
      if (response.status === 401) {
        throw new Error('Invalid OPENROUTER_API_KEY. Check your key at openrouter.ai');
      }
      if (response.status === 429) {
        throw new Error('Rate limit exceeded (HTTP 429). The provider is currently overloaded. Please retry shortly.');
      }
      throw new Error(`OpenRouter API HTTP ${response.status}: ${errBody.substring(0, 200)}`);
    }

    const data = await response.json();
    const finishReason = data.choices?.[0]?.finish_reason || 'unknown';
    const content = data.choices?.[0]?.message?.content || '';
    
    if (finishReason === 'length') {
      console.warn(`[OpenRouter] WARNING: Response was TRUNCATED (finish_reason=length). Model: ${model}, output length: ${content.length} chars`);
    }
    
    if (!content.trim()) {
      throw new Error('OpenRouter returned an empty response.');
    }
    return content.trim();
  } catch (err) {
    clearTimeout(timeout);
    if (err.name === 'AbortError') {
      throw new Error(`OpenRouter API timed out after ${timeoutMs / 1000}s`);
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
