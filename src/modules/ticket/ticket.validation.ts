import { z } from 'zod';

import { TicketStatus } from '../../generated/prisma/client.js';

export const ticketIdParamSchema = z.object({
  ticketId: z.string().uuid('The ticket ID must be a valid UUID'),
});

export const ticketListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),

  limit: z.coerce.number().int().min(1).max(100).default(20),

  status: z.nativeEnum(TicketStatus).optional(),

  upcoming: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .optional(),

  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

export type TicketListQuery = z.infer<typeof ticketListQuerySchema>;
