export async function callOllama(prompt, opts = {}) {
  const model = opts.model || 'llama3';
  const taskType = opts.taskType || 'translate';
  const timeoutMs = opts.timeoutMs || 120000;


  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  let response;
  try {
    const payload = {
      model: model,
      prompt: prompt,
      stream: false
    };
    if (opts.options) payload.options = opts.options;

    response = await fetch('http://127.0.0.1:11434/api/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal
    });
    clearTimeout(timeoutId);
  } catch (err) {
    clearTimeout(timeoutId);
    if (err.name === 'AbortError') {
      const timeoutMsg = taskType === 'page_polish'
        ? 'Page Polish timed out after 120 seconds.'
        : 'Ollama translation timed out after 120 seconds';
      throw new Error(`Timeout: ${timeoutMsg}`);
    } else if (err.code === 'ECONNREFUSED' || err.message.includes('fetch failed')) {
      throw new Error('Ollama is not running. Start it with: ollama serve');
    }
    throw err;
  }

  if (!response.ok) {
    console.error(`[OllamaService] API error: ${response.status}`);
    if (response.status === 404) {
      throw new Error(`Model ${model} is not installed. Run: ollama pull ${model}`);
    }
    throw new Error(`Ollama API returned HTTP ${response.status}. Model: ${model}`);
  }

  const data = await response.json();
  if (!data.response || data.response.trim().length === 0) {
    throw new Error('Ollama returned an empty response.');
  }

  return data.response;
}
