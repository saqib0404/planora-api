import {
  z,
} from 'zod';

import {
  RefundReasonType,
  RefundStatus,
} from '../../generated/prisma/client.js';

const refundAmountSchema =
  z.coerce
    .number()
    .finite()
    .positive()
    .max(1_000_000)
    .refine(
      (value) =>
        Math.abs(
          value * 100 -
            Math.round(
              value * 100,
            ),
        ) < 0.000001,
      {
        message:
          'Refund amount can contain no more than two decimal places',
      },
    );

export const paymentRefundParamSchema =
  z.object({
    paymentId: z
      .string()
      .uuid(),
  });

export const refundIdParamSchema =
  z.object({
    refundId: z
      .string()
      .uuid(),
  });

export const createRefundRequestSchema =
  z.object({
    amount:
      refundAmountSchema
        .optional(),

    reason: z
      .string()
      .trim()
      .min(10)
      .max(500),
  });

export const approveRefundSchema =
  z.object({
    amount:
      refundAmountSchema
        .optional(),

    note: z
      .string()
      .trim()
      .min(5)
      .max(500)
      .nullable()
      .default(null),
  });

export const rejectRefundSchema =
  z.object({
    reason: z
      .string()
      .trim()
      .min(5)
      .max(500),
  });

export const refundListQuerySchema =
  z.object({
    page: z.coerce
      .number()
      .int()
      .min(1)
      .default(1),

    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(100)
      .default(20),

    status: z
      .nativeEnum(
        RefundStatus,
      )
      .optional(),

    reasonType: z
      .nativeEnum(
        RefundReasonType,
      )
      .optional(),

    q: z
      .string()
      .trim()
      .max(100)
      .optional(),

    sortOrder: z
      .enum([
        'asc',
        'desc',
      ])
      .default('desc'),
  });

export type CreateRefundRequestInput =
  z.infer<
    typeof createRefundRequestSchema
  >;

export type ApproveRefundInput =
  z.infer<
    typeof approveRefundSchema
  >;

export type RefundListQuery =
  z.infer<
    typeof refundListQuerySchema
  >;