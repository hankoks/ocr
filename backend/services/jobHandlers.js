import { processDetectBubbles } from '../routes/ocrRoutes.js';
import { processTranslation } from '../routes/translateRoutes.js';
import { processSfxTranslation } from '../routes/sfxRoutes.js';
import { runBatchExport } from './exportEngine.js';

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

export async function exportBatchHandler(payload, updateProgress, context) {
  // Payload: { projectId }
  if (!payload.projectId) throw new Error("Missing projectId in export payload");
  
  const result = await runBatchExport(payload.projectId, updateProgress, payload.pageId);
  return result; // { url, total, hasErrors }
}

export async function sfxTranslateHandler(payload, updateProgress, context) {
  // Payload: { pageImage, sfxRegions, targetLang, model }
  if (!payload.pageImage)  throw new Error("Missing pageImage in SFX payload");
  if (!payload.sfxRegions) throw new Error("Missing sfxRegions in SFX payload");

  const result = await processSfxTranslation(payload, updateProgress);
  return result; // { success, width, height, sfx: [{ id, x, y, width, height, png }] }
}
