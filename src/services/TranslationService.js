import { authFetch } from '../auth/authApi.js';
import { getSocket } from '../auth/socketClient.js';

export const TranslationService = {

  /**
   * Translates a batch of bubbles.
   * @param {Array} bubbles - Array of bubble objects.
   * @param {Object} config - { engine, targetLang, ollamaModel, openrouterModel, openrouterReasoning }
   * @returns {Object} JSON response mapping bubble IDs to translations.
   */
  async translateBatch(bubbles, config) {
    const systemPrompt = this.buildBatchSystemPrompt(config.targetLang);
    const userPrompt = this.buildBatchUserPrompt(bubbles);

    const payload = { 
      prompt: userPrompt, 
      engine: config.engine, 
      systemPrompt,
      taskType: 'batch_translate'
    };

    if (config.engine === 'ollama') payload.ollamaModel = config.ollamaModel;
    if (config.engine === 'openrouter') {
      payload.openrouterModel = config.openrouterModel;
      payload.openrouterReasoning = config.openrouterReasoning;
    }

    // Step 1: Dispatch Job
    const dispatchRes = await authFetch('/api/v2/jobs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'translation',
        projectId: config.projectId || null,
        payload
      })
    });

    if (!dispatchRes.ok) {
      const errData = await dispatchRes.json().catch(() => ({}));
      throw new Error(errData?.error || `Failed to dispatch translation job`);
    }

    const { data: { jobId } } = await dispatchRes.json();

    // Step 2: Listen for completion via Socket.IO with REST fallback
    let rawText = '';
    
    await new Promise((resolve, reject) => {
      const socket = getSocket();
      let fallbackInterval;

      const cleanup = () => {
        clearInterval(fallbackInterval);
        if (socket) {
          socket.off('job:completed', onJobCompleted);
          socket.off('job:failed', onJobFailed);
          socket.off('job:cancelled', onJobCancelled);
        }
      };

      const onJobCompleted = (data) => {
        const id = data.jobId || data.id;
        if (id === jobId) {
          rawText = data.result || "";
          cleanup();
          resolve();
        }
      };

      const onJobFailed = (data) => {
        const id = data.jobId || data.id;
        if (id === jobId && data.status === 'failed') {
          cleanup();
          reject(new Error(data.error || 'Translation job failed'));
        }
      };

      const onJobCancelled = (data) => {
        const id = data.jobId || data.id;
        if (id === jobId) {
          cleanup();
          reject(new Error('Translation job was cancelled'));
        }
      };

      if (socket) {
        socket.on('job:completed', onJobCompleted);
        socket.on('job:failed', onJobFailed);
        socket.on('job:cancelled', onJobCancelled);
      }

      // Low-frequency REST fallback
      const checkRest = async () => {
        try {
          const pollRes = await authFetch(`/api/v2/jobs/${jobId}`);
          if (!pollRes.ok) return;
          const { data: job } = await pollRes.json();
          
          if (job.status === 'failed') {
            cleanup();
            reject(new Error(job.error || 'Translation job failed'));
          } else if (job.status === 'cancelled') {
            cleanup();
            reject(new Error('Translation job was cancelled'));
          } else if (job.status === 'completed') {
            rawText = job.result || "";
            cleanup();
            resolve();
          }
        } catch (err) {
          console.error('Translation fallback poll failed:', err);
        }
      };

      fallbackInterval = setInterval(checkRest, 10000); // 10s fallback
    });
    
    // If it's already an object (JSON parsed by the route), return directly
    if (typeof rawText === 'object') {
      return rawText;
    }

    // Clean potential markdown blocks
    rawText = rawText.replace(/^```(json)?/mi, '').replace(/```$/m, '').trim();

    try {
      return JSON.parse(rawText);
    } catch (parseErr) {
      throw new Error("Failed to parse JSON from model response: " + rawText.substring(0, 50));
    }
  },

  buildBatchSystemPrompt(targetLang) {
    return `You are a professional comic and manga translator. Translate the following text into ${targetLang}. 
Maintain the tone, style, and formatting of the original text. Keep it concise as it must fit in speech bubbles.
The user will provide a JSON array of objects, each containing an 'id' and 'text'.
Respond ONLY with a valid JSON array of objects containing 'id' and 'translatedText'. 
Do not wrap your response in markdown blocks.`;
  },

  buildBatchUserPrompt(bubbles) {
    const requestData = bubbles.map(b => ({
      id: b.id,
      text: b.originalText || b.text
    }));
    return JSON.stringify(requestData, null, 2);
  }
};
