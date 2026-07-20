import { z } from 'zod';

export const checkInEventParamSchema = z.object({
  eventId: z.string().uuid('The event ID must be a valid UUID'),
});

export const scanTicketSchema = z.object({
  payload: z.string().trim().min(20).max(500),
});

export const checkInListQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),

    limit: z.coerce.number().int().min(1).max(100).default(20),

    q: z.string().trim().max(100).optional(),

    from: z.coerce.date().optional(),

    to: z.coerce.date().optional(),

    sortOrder: z.enum(['asc', 'desc']).default('desc'),
  })
  .refine((input) => !input.from || !input.to || input.from.getTime() <= input.to.getTime(), {
    path: ['to'],

    message: 'The ending date must be after the starting date',
  });

export type CheckInListQuery = z.infer<typeof checkInListQuerySchema>;
