import { processDetectBubbles } from '../routes/ocrRoutes.js';
import { processTranslation } from '../routes/translateRoutes.js';

export async function ocrHandler(payload, updateProgress, context) {
  // Payload: { image: "data:image/jpeg;base64,...", provider: "..." }
  
  if (!payload.image) throw new Error("Missing image payload");
  
  const result = await processDetectBubbles(payload.image, payload.provider, updateProgress);
  
  return result; // { regions: [...] }
}

export async function translateHandler(payload, updateProgress, context) {
  // Payload: { prompt, engine, ollamaModel, taskType, systemPrompt }
  
  const result = await processTranslation(payload, updateProgress);
  
  updateProgress(95, 'Updating project...');
  return result; // a string (translated text)
}
