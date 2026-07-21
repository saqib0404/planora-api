import { z } from 'zod';

import {
  ModerationActionType,
  ReportReasonCategory,
  ReportStatus,
  ReportTargetType,
} from '../../generated/prisma/client.js';

export const createReportSchema = z.object({
  targetType: z.nativeEnum(ReportTargetType),

  targetId: z.string().uuid('The target ID must be a valid UUID'),

  reasonCategory: z.nativeEnum(ReportReasonCategory),

  description: z.string().trim().min(20).max(2000),
});

export const reportIdParamSchema = z.object({
  reportId: z.string().uuid('The report ID must be a valid UUID'),
});

export const moderationEventParamSchema = z.object({
  eventId: z.string().uuid(),
});

export const moderationUserParamSchema = z.object({
  userId: z.string().uuid(),
});

export const claimReportSchema = z.object({
  note: z.string().trim().min(5).max(500).optional(),
});

export const resolveReportSchema = z
  .object({
    status: z.enum([ReportStatus.RESOLVED, ReportStatus.DISMISSED]),

    action: z.nativeEnum(ModerationActionType),

    note: z.string().trim().min(10).max(2000),
  })
  .superRefine((input, context) => {
    if (
      input.status === ReportStatus.DISMISSED &&
      input.action !== ModerationActionType.NO_ACTION
    ) {
      context.addIssue({
        code: z.ZodIssueCode.custom,

        path: ['action'],

        message: 'A dismissed report must use NO_ACTION',
      });
    }

    if (input.status === ReportStatus.RESOLVED && input.action === ModerationActionType.NO_ACTION) {
      context.addIssue({
        code: z.ZodIssueCode.custom,

        path: ['action'],

        message: 'A resolved report must apply a moderation action',
      });
    }
  });

export const moderationActionSchema = z.object({
  reason: z.string().trim().min(10).max(2000),
});

export const reportListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),

  limit: z.coerce.number().int().min(1).max(100).default(20),

  status: z.nativeEnum(ReportStatus).optional(),

  targetType: z.nativeEnum(ReportTargetType).optional(),

  reasonCategory: z.nativeEnum(ReportReasonCategory).optional(),

  assignedToMe: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .optional(),

  q: z.string().trim().max(100).optional(),

  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

export const moderationActionListQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),

    limit: z.coerce.number().int().min(1).max(100).default(20),

    actionType: z.nativeEnum(ModerationActionType).optional(),

    moderatorId: z.string().uuid().optional(),

    from: z.coerce.date().optional(),

    to: z.coerce.date().optional(),

    sortOrder: z.enum(['asc', 'desc']).default('desc'),
  })
  .refine((input) => !input.from || !input.to || input.from.getTime() <= input.to.getTime(), {
    path: ['to'],

    message: 'The ending date must be after the starting date',
  });

export type CreateReportInput = z.infer<typeof createReportSchema>;

export type ResolveReportInput = z.infer<typeof resolveReportSchema>;

export type ReportListQuery = z.infer<typeof reportListQuerySchema>;

export type ModerationActionListQuery = z.infer<typeof moderationActionListQuerySchema>;
