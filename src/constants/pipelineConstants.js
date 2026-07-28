/**
 * Pipeline Manager Constants
 * 
 * Central definitions for all pipeline job types, statuses, and events.
 * Import these constants everywhere instead of using raw strings to prevent
 * typos and keep the system extensible.
 */

export const PIPELINE_TYPES = Object.freeze({
  OCR:          'ocr',
  TRANSLATION:  'translation',
  EXPORT:       'export',
  AI_REDRAW:    'ai_redraw',
  AI_INPAINT:   'ai_inpaint',
  FONT_DETECT:  'font_detect',
  BATCH:        'batch',
  SFX_TRANSLATE: 'sfx_translate',
});

export const PIPELINE_STATUS = Object.freeze({
  QUEUED:    'queued',
  RUNNING:   'running',
  COMPLETED: 'completed',
  FAILED:    'failed',
  CANCELLED: 'cancelled',
});

export const PIPELINE_EVENTS = Object.freeze({
  QUEUED:    'pipeline:queued',
  STARTED:   'pipeline:started',
  PROGRESS:  'pipeline:progress',
  COMPLETED: 'pipeline:completed',
  FAILED:    'pipeline:failed',
  CANCELLED: 'pipeline:cancelled',
});

/** Maximum number of jobs retained in history. Oldest terminal jobs are pruned. */
export const PIPELINE_HISTORY_LIMIT = 100;

/** Human-readable labels for each pipeline type (used by PipelineStatusBar). */
export const PIPELINE_TYPE_LABELS = Object.freeze({
  [PIPELINE_TYPES.OCR]:          'OCR',
  [PIPELINE_TYPES.TRANSLATION]:  'Translation',
  [PIPELINE_TYPES.EXPORT]:       'Export',
  [PIPELINE_TYPES.AI_REDRAW]:    'AI Redraw',
  [PIPELINE_TYPES.AI_INPAINT]:   'AI Inpaint',
  [PIPELINE_TYPES.FONT_DETECT]:  'Font Detection',
  [PIPELINE_TYPES.BATCH]:        'Batch Processing',
  [PIPELINE_TYPES.SFX_TRANSLATE]: 'SFX Translation',
});

/** Icons for each pipeline type (emoji, can be replaced with SVG later). */
export const PIPELINE_TYPE_ICONS = Object.freeze({
  [PIPELINE_TYPES.OCR]:          '👁',
  [PIPELINE_TYPES.TRANSLATION]:  '🌐',
  [PIPELINE_TYPES.EXPORT]:       '💾',
  [PIPELINE_TYPES.AI_REDRAW]:    '🎨',
  [PIPELINE_TYPES.AI_INPAINT]:   '✨',
  [PIPELINE_TYPES.FONT_DETECT]:  '🔤',
  [PIPELINE_TYPES.BATCH]:        '📦',
  [PIPELINE_TYPES.SFX_TRANSLATE]: '🔊',
});

