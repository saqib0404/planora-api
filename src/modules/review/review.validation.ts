import { z } from 'zod';

import { ReviewStatus } from '../../generated/prisma/client.js';

export const reviewEventParamSchema = z.object({
  eventId: z.string().uuid('The event ID must be a valid UUID'),
});

export const reviewIdParamSchema = z.object({
  reviewId: z.string().uuid('The review ID must be a valid UUID'),
});

export const createReviewSchema = z.object({
  rating: z.number().int().min(1).max(5),

  title: z
    .string()
    .trim()
    .min(3)
    .max(120)
    .nullable()
    .optional()
    .transform((value) => value || null),

  body: z.string().trim().min(20, 'Review feedback must contain at least 20 characters').max(2000),
});

export const updateReviewSchema = z
  .object({
    rating: z.number().int().min(1).max(5).optional(),

    title: z
      .string()
      .trim()
      .min(3)
      .max(120)
      .nullable()
      .optional()
      .transform((value) => value || null),

    body: z
      .string()
      .trim()
      .min(20, 'Review feedback must contain at least 20 characters')
      .max(2000)
      .optional(),
  })
  .refine(
    (input) => input.rating !== undefined || input.title !== undefined || input.body !== undefined,
    {
      message: 'At least one review field must be provided',
    },
  );

export const publicReviewQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),

  limit: z.coerce.number().int().min(1).max(100).default(20),

  rating: z.coerce.number().int().min(1).max(5).optional(),

  sortBy: z.enum(['newest', 'oldest', 'highest', 'lowest']).default('newest'),
});

export const myReviewQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),

  limit: z.coerce.number().int().min(1).max(100).default(20),

  status: z.nativeEnum(ReviewStatus).optional(),

  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

export const moderationReviewQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),

  limit: z.coerce.number().int().min(1).max(100).default(20),

  q: z.string().trim().max(100).optional(),

  status: z.nativeEnum(ReviewStatus).optional(),

  rating: z.coerce.number().int().min(1).max(5).optional(),

  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

export const moderateReviewSchema = z.object({
  reason: z.string().trim().min(5).max(500),
});

export type CreateReviewInput = z.infer<typeof createReviewSchema>;

export type UpdateReviewInput = z.infer<typeof updateReviewSchema>;

export type PublicReviewQuery = z.infer<typeof publicReviewQuerySchema>;

export type MyReviewQuery = z.infer<typeof myReviewQuerySchema>;

export type ModerationReviewQuery = z.infer<typeof moderationReviewQuerySchema>;
