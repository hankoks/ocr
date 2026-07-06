import { z } from 'zod';

export const BubbleDetectionSchema = z.array(
  z.object({
    x: z.number(),
    y: z.number(),
    width: z.number(),
    height: z.number(),
    type: z.string().optional(),
    preview: z.string().optional(),
    text: z.string().optional(),
    text_bbox: z.object({
      x: z.number(),
      y: z.number(),
      width: z.number(),
      height: z.number()
    }).optional(),
    text_lines: z.array(z.string()).optional(),
    text_alignment: z.enum(['left', 'center', 'right', 'justify']).optional(),
    reading_direction: z.enum(['horizontal', 'vertical']).optional()
  })
);
