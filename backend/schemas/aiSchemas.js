import { z } from 'zod';

export const BubbleRegionSchema = z.object({
  x: z.coerce.number(),
  y: z.coerce.number(),
  width: z.coerce.number(),
  height: z.coerce.number(),
  type: z.string().optional(),
  preview: z.string().optional(),
  text: z.string().optional(),
  text_bbox: z.object({
    x: z.coerce.number(),
    y: z.coerce.number(),
    width: z.coerce.number(),
    height: z.coerce.number()
  }).optional(),
  text_lines: z.array(z.string()).optional(),
  text_alignment: z.enum(['left', 'center', 'right', 'justify']).optional(),
  reading_direction: z.enum(['horizontal', 'vertical']).optional()
});

export const BubbleDetectionSchema = z.array(BubbleRegionSchema);
