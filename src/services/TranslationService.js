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
      systemPrompt 
    };

    if (config.engine === 'ollama') payload.ollamaModel = config.ollamaModel;
    if (config.engine === 'openrouter') {
      payload.openrouterModel = config.openrouterModel;
      payload.openrouterReasoning = config.openrouterReasoning;
    }

    const response = await authFetch('/api/translate/batch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    if (!response.ok) {
      const errData = await response.json().catch(() => ({}));
      throw new Error(errData?.error || `HTTP ${response.status}`);
    }

    const data = await response.json();
    let rawText = data.translatedText || "";
    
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
