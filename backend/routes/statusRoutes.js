import { Router } from 'express';
import { getXaiKey } from '../services/grokService.js';
import { getOpenRouterKey } from '../services/openRouterService.js';

const router = Router();
const XAI_BASE = 'https://api.x.ai/v1';

// GROK API STATUS CHECK
router.get('/grok/status', async (req, res) => {
  const apiKey = getXaiKey();
  const isDummyKey = !apiKey || apiKey === 'your_grok_api_key_here' || apiKey.startsWith('xai-bIND');
  const openRouterKey = getOpenRouterKey();

  if (isDummyKey && openRouterKey) {
    return res.json({
      configured: true,
      valid: true,
      models: ['x-ai/grok-4.20 (via OpenRouter)'],
      error: null
    });
  }

  if (isDummyKey) {
    return res.json({
      configured: false,
      error: 'XAI_API_KEY not set. Add it to .env file.'
    });
  }

  try {
    const response = await fetch(`${XAI_BASE}/models`, {
      headers: { 'Authorization': `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(10000)
    });

    if (!response.ok) {
      return res.json({
        configured: true,
        valid: false,
        error: `API returned HTTP ${response.status}. Key may be invalid.`
      });
    }

    const data = await response.json();
    const models = (data.data || []).map(m => m.id);

    return res.json({
      configured: true,
      valid: true,
      models,
      error: null
    });
  } catch (err) {
    console.error('[StatusRoutes] Grok Status Error:', err.message);
    return res.json({
      configured: true,
      valid: false,
      error: err.message
    });
  }
});

// OPENROUTER API STATUS CHECK
router.get('/openrouter/status', async (req, res) => {
  const apiKey = getOpenRouterKey();
  if (!apiKey || apiKey === 'your_openrouter_api_key_here') {
    return res.json({
      configured: false,
      error: 'OPENROUTER_API_KEY not set. Add it to .env file.'
    });
  }

  try {
    const response = await fetch('https://openrouter.ai/api/v1/auth/key', {
      headers: { 'Authorization': `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(10000)
    });

    if (!response.ok) {
      return res.json({
        configured: true,
        valid: false,
        error: `API returned HTTP ${response.status}. Key may be invalid.`
      });
    }

    return res.json({
      configured: true,
      valid: true,
      error: null
    });
  } catch (err) {
    console.error('[StatusRoutes] OpenRouter Status Error:', err.message);
    return res.json({
      configured: true,
      valid: false,
      error: err.message
    });
  }
});

// OLLAMA STATUS CHECK
router.get('/ollama/status', async (req, res) => {
  try {
    const response = await fetch('http://127.0.0.1:11434/api/tags', {
      method: 'GET',
      signal: AbortSignal.timeout(5000)
    });

    if (!response.ok) {
      throw new Error(`Ollama returned HTTP ${response.status}`);
    }

    const data = await response.json();
    const models = (data.models || []).map(m => m.name.split(':')[0]);

    return res.json({
      running: true,
      models: models,
      error: null
    });
  } catch (err) {
    console.error("[StatusRoutes] Ollama status check failed:", err.message);
    return res.json({
      running: false,
      models: [],
      error: "Ollama is not running. Start it with: ollama serve"
    });
  }
});

export default router;
