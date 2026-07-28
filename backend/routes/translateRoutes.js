import { Router } from 'express';
import { callGrok } from '../services/grokService.js';
import { callOpenRouter } from '../services/openRouterService.js';
import { callOllama } from '../services/ollamaService.js';
import { jsonrepair } from 'jsonrepair';

const router = Router();

router.post('/translate', async (req, res) => {
  const { prompt, engine, ollamaModel, taskType, systemPrompt } = req.body;
  if (!prompt) return res.status(400).json({ error: 'Prompt is required' });

  try {
    const result = await processTranslation(req.body);
    return res.json({ translatedText: result });
  } catch (err) {
    console.error('[TranslateRoutes] Error:', err.message);
    const status = err.message.includes('Unknown engine') ? 400 : 502;
    return res.status(status).json({ error: err.message, taskType });
  }
});

// Extracted logic for reuse in Job Queue
export async function processTranslation(payload, onProgress = () => {}) {
  const { prompt, engine, ollamaModel, taskType, systemPrompt } = payload;
  if (!prompt) throw new Error('Prompt is required');

  onProgress(20, 'Preparing translation context...');

  if (engine === 'grok') {
    const messages = [];
    if (systemPrompt) messages.push({ role: 'system', content: systemPrompt });
    messages.push({ role: 'user', content: prompt });

    const model = 'grok-3-mini-fast';
    const isLarge = taskType === 'page_polish' || taskType === 'batch_translate' || taskType === 'chapter_translate';
    onProgress(50, 'AI request: Waiting for Grok inference...');
    
    return await callGrok(messages, {
      model,
      temperature: isLarge ? 0.2 : 0.3,
      maxTokens: isLarge ? 8192 : 2048
    });
  }

  if (engine === 'openrouter') {
    const messages = [];
    if (systemPrompt) messages.push({ role: 'system', content: systemPrompt });
    messages.push({ role: 'user', content: prompt });

    const model = payload.openrouterModel || process.env.GROK_TEXT_MODEL || 'x-ai/grok-4.3';
    const isLarge = taskType === 'page_polish' || taskType === 'batch_translate' || taskType === 'chapter_translate';
    onProgress(50, `AI request: Waiting for OpenRouter inference (${model})...`);
    
    return await callOpenRouter(messages, {
      model,
      reasoningEffort: payload.openrouterReasoning,
      temperature: isLarge ? 0.2 : 0.3,
      maxTokens: isLarge ? 8192 : 2048
    });
  }

  if (engine === 'ollama') {
    onProgress(50, `AI request: Waiting for Ollama inference (${ollamaModel})...`);
    return await callOllama(prompt, {
      model: ollamaModel,
      taskType,
      options: payload.options
    });
  }

  throw new Error(`Unknown engine: ${engine}. Use 'grok', 'openrouter', or 'ollama'.`);
}

router.post('/translate/batch', async (req, res) => {
  const { prompt, engine, ollamaModel, systemPrompt } = req.body;
  if (!prompt) return res.status(400).json({ error: 'Prompt is required' });

  if (engine === 'grok') {
    try {
      const messages = [];
      if (systemPrompt) messages.push({ role: 'system', content: systemPrompt });
      messages.push({ role: 'user', content: prompt });

      const result = await callGrok(messages, {
        model: 'grok-3-mini-fast',
        temperature: 0.2,
        maxTokens: 8192
      });

      return res.json({ translatedText: result });
    } catch (err) {
      console.error('[TranslateRoutes] Grok Error:', err.message);
      return res.status(502).json({ error: err.message, taskType: 'batch_translate' });
    }
  }

  if (engine === 'openrouter') {
    try {
      const messages = [];
      if (systemPrompt) messages.push({ role: 'system', content: systemPrompt });
      messages.push({ role: 'user', content: prompt });

      const model = req.body.openrouterModel || process.env.GROK_TEXT_MODEL || 'x-ai/grok-4.3';
      const result = await callOpenRouter(messages, {
        model,
        reasoningEffort: req.body.openrouterReasoning,
        temperature: 0.2,
        maxTokens: 8192
      });

      return res.json({ translatedText: result });
    } catch (err) {
      console.error('[TranslateRoutes] OpenRouter Error:', err.message);
      return res.status(502).json({ error: err.message, taskType: 'batch_translate' });
    }
  }

  if (engine === 'ollama') {
    try {
      const result = await callOllama(prompt, {
        model: ollamaModel,
        taskType: 'batch_translate',
        options: req.body.options
      });
      return res.json({ translatedText: result });
    } catch (error) {
      console.error('[TranslateRoutes] Ollama Error:', error.message);
      return res.status(500).json({ error: error.message, taskType: 'batch_translate' });
    }
  }

  return res.status(400).json({ error: `Unknown engine: ${engine}. Use 'grok', 'openrouter', or 'ollama'.` });
});

router.post('/context/summarize', async (req, res) => {
  const { previousTranslations, existingContext } = req.body;
  if (!previousTranslations || previousTranslations.length === 0) {
    return res.json({ context: existingContext || '' });
  }

  try {
    const systemPrompt = `You are a manga/manhwa context tracker.
Given the translated dialogue from previous pages, produce a CONCISE context summary.

Your summary must include:
1. CHARACTER REGISTRY: List each character mentioned with their key traits, speech patterns, and relationships
2. CURRENT SITUATION: What is happening in the story right now (2-3 sentences max)
3. IMPORTANT TERMS: Any proper nouns, locations, or special terms used
4. TONE: The overall mood/genre (e.g., action, romance, comedy, drama)

Keep the TOTAL summary under 300 words. Be factual, not interpretive.
If a previous context exists, UPDATE it rather than replacing it entirely.`;

    const dialogueText = previousTranslations
      .map((page, i) => `--- Page ${i + 1} ---\n${page}`)
      .join('\n\n');

    let userPrompt = `Here is the translated dialogue from previous pages:\n\n${dialogueText}`;
    if (existingContext) {
      userPrompt += `\n\nPrevious context summary to update:\n${existingContext}`;
    }
    userPrompt += '\n\nProduce an updated context summary.';

    const result = await callGrok(
      [{ role: 'system', content: systemPrompt }, { role: 'user', content: userPrompt }],
      { model: 'grok-3-mini-fast', temperature: 0.2, maxTokens: 1024 }
    );

    return res.json({ context: result });
  } catch (err) {
    console.error('[TranslateRoutes] Context Error:', err.message);
    return res.json({ context: existingContext || '', error: err.message });
  }
});

router.post('/translate/chapter', async (req, res) => {
  const { chapterData, engine, systemPrompt } = req.body;
  if (!chapterData || !chapterData.pages) return res.status(400).json({ error: 'Chapter data is required' });

  const CHUNK_SIZE = 3; // Translate 3 pages at a time to stay under token limits
  let combinedPages = [];

  try {
    for (let i = 0; i < chapterData.pages.length; i += CHUNK_SIZE) {
      const chunkPages = chapterData.pages.slice(i, i + CHUNK_SIZE);
      const chunkPayload = { projectId: chapterData.projectId, pages: chunkPages };

      const prompt = `Please translate the following manga chapter. Maintain strict character consistency, terminology, and stylistic tone across all pages.
You must return the exact same JSON structure, modifying ONLY the "translatedText" fields. Do not alter any IDs or add markdown formatting outside of the JSON block.

Chapter JSON:
${JSON.stringify(chunkPayload, null, 2)}`;

      const messages = [];
      if (systemPrompt) messages.push({ role: 'system', content: systemPrompt });
      messages.push({ role: 'user', content: prompt });

      let resultStr = '';
      if (engine === 'grok') {
        resultStr = await callGrok(messages, {
          model: 'grok-3-mini-fast',
          temperature: 0.2,
          maxTokens: 8192
        });
      } else if (engine === 'openrouter') {
        const model = req.body.openrouterModel || process.env.GROK_TEXT_MODEL || 'x-ai/grok-4.3';
        resultStr = await callOpenRouter(messages, {
          model,
          reasoningEffort: req.body.openrouterReasoning,
          temperature: 0.2,
          maxTokens: 8192
        });
      } else {
        return res.status(400).json({ error: `Unknown engine: ${engine} for chapter translation.` });
      }

      let cleanStr = resultStr.trim();
      if (cleanStr.startsWith('```')) {
        cleanStr = cleanStr.replace(/^```(?:json)?\n?/i, '').replace(/\n?```$/i, '');
      }

      try {
        const parsed = JSON.parse(cleanStr);
        combinedPages.push(...(parsed.pages || []));
      } catch (jsonErr) {
        console.log(`[TranslateRoutes] Chunk ${i} JSON parse failed, attempting jsonrepair...`);
        try {
          const repaired = jsonrepair(cleanStr);
          const parsed = JSON.parse(repaired);
          combinedPages.push(...(parsed.pages || []));
        } catch (repairErr) {
          console.error(`[TranslateRoutes] jsonrepair failed on chunk ${i}:`, repairErr.message);
          throw new Error(`LLM output was truncated heavily on pages ${i}-${i + CHUNK_SIZE} and could not be recovered.`);
        }
      }
    }

    const finalResult = { projectId: chapterData.projectId, pages: combinedPages };
    return res.json({ translatedText: JSON.stringify(finalResult, null, 2) });
  } catch (err) {
    console.error('[TranslateRoutes] Chapter Translate Error:', err.message);
    return res.status(502).json({ error: err.message, taskType: 'chapter_translate' });
  }
});

export default router;
