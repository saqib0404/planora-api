import { z } from 'zod';

export const bookmarkEventParamSchema = z.object({
  eventId: z.string().uuid(),
});

export const bookmarkListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),

  limit: z.coerce.number().int().min(1).max(50).default(12),
});
