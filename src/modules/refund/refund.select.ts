import {
  Prisma,
} from '../../generated/prisma/client.js';

export const refundResponseSelect = {
  id: true,
  paymentId: true,
  requestedById: true,
  reviewedById: true,
  reasonType: true,
  status: true,
  amount: true,
  currency: true,
  reason: true,
  decisionNote: true,
  refundTransactionId: true,
  providerRefundId: true,
  providerStatus: true,
  automatic: true,
  attemptCount: true,
  lastAttemptAt: true,
  requestedAt: true,
  reviewedAt: true,
  initiatedAt: true,
  refundedAt: true,
  rejectedAt: true,
  failedAt: true,
  cancelledAt: true,
  createdAt: true,
  updatedAt: true,

  requestedBy: {
    select: {
      id: true,
      email: true,

      profile: {
        select: {
          displayName: true,
          avatarUrl: true,
        },
      },
    },
  },

  reviewedBy: {
    select: {
      id: true,
      email: true,

      profile: {
        select: {
          displayName: true,
        },
      },
    },
  },

  payment: {
    select: {
      id: true,
      transactionId: true,
      amount: true,
      currency: true,
      status: true,
      validatedAt: true,

      registration: {
        select: {
          id: true,
          registrationCode: true,
          status: true,
          userId: true,

          user: {
            select: {
              email: true,

              profile: {
                select: {
                  displayName: true,
                },
              },
            },
          },

          event: {
            select: {
              id: true,
              title: true,
              slug: true,
              status: true,
              startAt: true,
              organizerId: true,
            },
          },
        },
      },
    },
  },
} satisfies Prisma.RefundRequestSelect;