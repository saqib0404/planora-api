import {
  NotificationType,
  PaymentStatus,
  Prisma,
  RefundReasonType,
  RefundStatus,
  RegistrationStatus,
} from '../../generated/prisma/client.js';

import {
  AppError,
} from '../../common/errors/app-error.js';
import type {
  AuditRequestContext,
} from '../../common/http/request-context.js';
import {
  createPaginationMetadata,
} from '../../common/pagination/pagination.js';
import {
  env,
} from '../../config/env.js';
import {
  prisma,
} from '../../lib/prisma.js';
import {
  createInAppNotification,
} from '../notification/notification.service.js';
import {
  sanitizeProviderPayload,
} from '../payment/payment-payload.js';
import {
  initiateSslCommerzRefund,
  querySslCommerzRefundStatus,
} from '../payment/sslcommerz/sslcommerz-refund.client.js';
import {
  createRefundInTransaction,
  getRemainingRefundableAmount,
  refreshPaymentRefundStatus,
} from './refund-policy.service.js';
import {
  refundResponseSelect,
} from './refund.select.js';
import type {
  ApproveRefundInput,
  CreateRefundRequestInput,
  RefundListQuery,
} from './refund.validation.js';

function createAuditFields(
  context: AuditRequestContext,
) {
  return {
    actorId:
      context.actorId,

    ...(context.requestId
      ? {
          requestId:
            context.requestId,
        }
      : {}),

    ...(context.ipAddress
      ? {
          ipAddress:
            context.ipAddress,
        }
      : {}),

    ...(context.userAgent
      ? {
          userAgent:
            context.userAgent,
        }
      : {}),
  };
}

export async function requestRefund(
  paymentId: string,
  userId: string,
  idempotencyKey: string,
  input:
    CreateRefundRequestInput,
  context:
    AuditRequestContext,
) {
  return prisma.$transaction(
    async (transaction) => {
      const payment =
        await transaction.payment
          .findFirst({
            where: {
              id: paymentId,

              registration: {
                userId,
              },
            },

            select: {
              id: true,
              status: true,

              registration: {
                select: {
                  id: true,
                  status: true,

                  event: {
                    select: {
                      id: true,
                      status: true,
                    },
                  },
                },
              },
            },
          });

      if (!payment) {
        throw new AppError(
          404,
          'The payment was not found',
          'PAYMENT_NOT_FOUND',
        );
      }

      const registrationEligible =
        payment.registration.status ===
          RegistrationStatus.CANCELLED ||
        payment.registration.status ===
          RegistrationStatus.REJECTED;

      const eventCancelled =
        payment.registration
          .event.status ===
        'CANCELLED';

      if (
        !registrationEligible &&
        !eventCancelled
      ) {
        throw new AppError(
          409,
          'Cancel the registration or wait for an event-team decision before requesting a refund',
          'REFUND_REQUEST_NOT_ELIGIBLE',
        );
      }

      const refund =
        await createRefundInTransaction(
          transaction,
          {
            paymentId,
            requestedById:
              userId,

            reviewedById: null,

            reasonType:
              RefundReasonType
                .ATTENDEE_REQUEST,

            status:
              RefundStatus
                .REQUESTED,

            amount:
              input.amount ?? 0,

            reason:
              input.reason,

            idempotencyKey,

            automatic: false,
          },
        );

      await transaction.auditLog
        .create({
          data: {
            ...createAuditFields(
              context,
            ),

            action:
              'REFUND_REQUEST_CREATED',

            entityType:
              'RefundRequest',

            entityId:
              refund.id,

            metadata: {
              paymentId,
              amount:
                refund.amount,

              reasonType:
                refund.reasonType,
            },
          },
        });

      return transaction
        .refundRequest
        .findUniqueOrThrow({
          where: {
            id: refund.id,
          },

          select:
            refundResponseSelect,
        });
    },
  );
}

export async function approveRefundRequest(
  refundId: string,
  administratorId: string,
  input:
    ApproveRefundInput,
  context:
    AuditRequestContext,
) {
  const approved =
    await prisma.$transaction(
      async (transaction) => {
        const refund =
          await transaction
            .refundRequest
            .findUnique({
              where: {
                id: refundId,
              },
            });

        if (!refund) {
          throw new AppError(
            404,
            'The refund request was not found',
            'REFUND_NOT_FOUND',
          );
        }

        if (
          refund.status !==
          RefundStatus.REQUESTED
        ) {
          throw new AppError(
            409,
            'Only a requested refund can be approved',
            'REFUND_NOT_REQUESTED',
          );
        }

        const maximumAmount =
          await getRemainingRefundableAmount(
            transaction,
            refund.paymentId,
            refund.id,
          );

        const approvedAmount =
          input.amount ??
          Number(refund.amount);

        if (
          approvedAmount >
          maximumAmount
        ) {
          throw new AppError(
            409,
            `The maximum approvable refund is ${maximumAmount.toFixed(2)} ${refund.currency}`,
            'REFUND_AMOUNT_EXCEEDS_AVAILABLE',
          );
        }

        const updated =
          await transaction
            .refundRequest
            .update({
              where: {
                id: refund.id,
              },

              data: {
                status:
                  RefundStatus
                    .APPROVED,

                amount:
                  approvedAmount,

                reviewedById:
                  administratorId,

                reviewedAt:
                  new Date(),

                decisionNote:
                  input.note,
              },
            });

        await transaction.auditLog
          .create({
            data: {
              ...createAuditFields(
                context,
              ),

              action:
                'REFUND_REQUEST_APPROVED',

              entityType:
                'RefundRequest',

              entityId:
                refund.id,

              metadata: {
                paymentId:
                  refund.paymentId,

                amount:
                  approvedAmount,
              },
            },
          });

        return updated;
      },
    );

  try {
    const initiated =
      await initiateApprovedRefund(
        approved.id,
      );

    return {
      refund: initiated,
      providerInitiated:
        initiated.status ===
          RefundStatus.PROCESSING,
    };
  } catch (error) {
    const refund =
      await prisma
        .refundRequest
        .findUniqueOrThrow({
          where: {
            id:
              approved.id,
          },

          select:
            refundResponseSelect,
        });

    return {
      refund,
      providerInitiated:
        false,

      providerError:
        error instanceof
        AppError
          ? error.code
          : 'REFUND_PROVIDER_ERROR',
    };
  }
}

export async function rejectRefundRequest(
  refundId: string,
  administratorId: string,
  reason: string,
  context:
    AuditRequestContext,
) {
  return prisma.$transaction(
    async (transaction) => {
      const refund =
        await transaction
          .refundRequest
          .findUnique({
            where: {
              id: refundId,
            },

            include: {
              payment: {
                include: {
                  registration: {
                    select: {
                      userId: true,
                    },
                  },
                },
              },
            },
          });

      if (!refund) {
        throw new AppError(
          404,
          'The refund request was not found',
          'REFUND_NOT_FOUND',
        );
      }

      if (
        refund.status !==
        RefundStatus.REQUESTED
      ) {
        throw new AppError(
          409,
          'Only a requested refund can be rejected',
          'REFUND_NOT_REQUESTED',
        );
      }

      const updated =
        await transaction
          .refundRequest
          .update({
            where: {
              id: refund.id,
            },

            data: {
              status:
                RefundStatus
                  .REJECTED,

              reviewedById:
                administratorId,

              reviewedAt:
                new Date(),

              rejectedAt:
                new Date(),

              decisionNote:
                reason,
            },

            select:
              refundResponseSelect,
          });

      await refreshPaymentRefundStatus(
        transaction,
        refund.paymentId,
      );

      await createInAppNotification(
        transaction,
        {
          userId:
            refund.payment
              .registration
              .userId,

          type:
            NotificationType.SYSTEM,

          title:
            'Refund request not approved',

          body:
            'Your refund request was reviewed but was not approved.',

          data: {
            refundId:
              refund.id,

            paymentId:
              refund.paymentId,
          },
        },
      );

      await transaction.auditLog
        .create({
          data: {
            ...createAuditFields(
              context,
            ),

            action:
              'REFUND_REQUEST_REJECTED',

            entityType:
              'RefundRequest',

            entityId:
              refund.id,

            metadata: {
              paymentId:
                refund.paymentId,

              reason,
            },
          },
        });

      return updated;
    },
  );
}

export async function initiateApprovedRefund(
  refundId: string,
) {
  const staleThreshold =
    new Date(
      Date.now() -
        env
          .REFUND_INITIATION_STALE_MINUTES *
          60 *
          1000,
    );

  const claimed =
    await prisma.$transaction(
      async (transaction) => {
        const claim =
          await transaction
            .refundRequest
            .updateMany({
              where: {
                id: refundId,

                OR: [
                  {
                    status: {
                      in: [
                        RefundStatus
                          .APPROVED,

                        RefundStatus
                          .FAILED,
                      ],
                    },
                  },
                  {
                    status:
                      RefundStatus
                        .INITIATING,

                    lastAttemptAt: {
                      lte:
                        staleThreshold,
                    },
                  },
                ],
              },

              data: {
                status:
                  RefundStatus
                    .INITIATING,

                attemptCount: {
                  increment: 1,
                },

                lastAttemptAt:
                  new Date(),

                failedAt: null,
              },
            });

        if (claim.count !== 1) {
          const existing =
            await transaction
              .refundRequest
              .findUnique({
                where: {
                  id: refundId,
                },

                select:
                  refundResponseSelect,
              });

          if (!existing) {
            throw new AppError(
              404,
              'The refund request was not found',
              'REFUND_NOT_FOUND',
            );
          }

          if (
            [
              RefundStatus
                .PROCESSING,

              RefundStatus
                .REFUNDED,
            ].includes(
              existing.status as any,
            )
          ) {
            return existing;
          }

          throw new AppError(
            409,
            'The refund is not ready for provider initiation',
            'REFUND_NOT_READY_FOR_INITIATION',
          );
        }

        return transaction
          .refundRequest
          .findUniqueOrThrow({
            where: {
              id: refundId,
            },

            select:
              refundResponseSelect,
          });
      },
    );

  if (
    claimed.status ===
      RefundStatus.PROCESSING ||
    claimed.status ===
      RefundStatus.REFUNDED
  ) {
    return claimed;
  }

  const payment =
    claimed.payment;

  if (
    !payment.validatedAt
  ) {
    throw new AppError(
      409,
      'Only a validated payment can be refunded',
      'PAYMENT_NOT_VALIDATED',
    );
  }

  const bankTransactionId =
    await prisma.payment
      .findUnique({
        where: {
          id: payment.id,
        },

        select: {
          bankTransactionId:
            true,
        },
      });

  if (
    !bankTransactionId
      ?.bankTransactionId
  ) {
    throw new AppError(
      409,
      'The payment bank transaction ID is unavailable',
      'PAYMENT_BANK_TRANSACTION_MISSING',
    );
  }

  try {
    const providerResult =
      await initiateSslCommerzRefund({
        bankTransactionId:
          bankTransactionId
            .bankTransactionId,

        refundTransactionId:
          claimed
            .refundTransactionId,

        amount:
          Number(
            claimed.amount,
          ).toFixed(2),

        remarks:
          claimed.reason,

        referenceId:
          claimed.id,
      });

    const acceptedStatus =
      [
        'success',
        'processing',
      ].includes(
        providerResult.status,
      );

    if (
      providerResult
        .apiConnection !==
        'DONE' ||
      !acceptedStatus ||
      !providerResult
        .refundReferenceId
    ) {
      const failed =
        await prisma
          .refundRequest
          .update({
            where: {
              id: claimed.id,
            },

            data: {
              status:
                RefundStatus.FAILED,

              providerStatus:
                providerResult
                  .status,

              providerPayload:
                sanitizeProviderPayload(
                  providerResult.raw,
                ),

              failedAt:
                new Date(),
            },

            select:
              refundResponseSelect,
          });

      throw new AppError(
        502,
        providerResult
          .errorReason ??
          'SSLCOMMERZ did not accept the refund',

        'REFUND_INITIATION_FAILED',
      );
    }

    return prisma.$transaction(
      async (transaction) => {
        const updated =
          await transaction
            .refundRequest
            .update({
              where: {
                id: claimed.id,
              },

              data: {
                status:
                  RefundStatus
                    .PROCESSING,

                providerRefundId:
                  providerResult
                    .refundReferenceId,

                providerStatus:
                  providerResult
                    .status,

                providerPayload:
                  sanitizeProviderPayload(
                    providerResult.raw,
                  ),

                initiatedAt:
                  new Date(),
              },

              select:
                refundResponseSelect,
            });

        await transaction.auditLog
          .create({
            data: {
              actorId:
                claimed.reviewedById,

              action:
                'REFUND_INITIATED_WITH_PROVIDER',

              entityType:
                'RefundRequest',

              entityId:
                claimed.id,

              metadata: {
                paymentId:
                  claimed.paymentId,

                refundTransactionId:
                  claimed
                    .refundTransactionId,

                providerRefundId:
                  providerResult
                    .refundReferenceId,

                amount:
                  claimed.amount,
              },
            },
          });

        return updated;
      },
    );
  } catch (error) {
    await prisma.refundRequest
      .updateMany({
        where: {
          id: claimed.id,

          status:
            RefundStatus
              .INITIATING,
        },

        data: {
          status:
            RefundStatus.FAILED,

          failedAt:
            new Date(),
        },
      });

    throw error;
  }
}

export async function reconcileRefundRequest(
  refundId: string,
) {
  const refund =
    await prisma
      .refundRequest
      .findUnique({
        where: {
          id: refundId,
        },

        select:
          refundResponseSelect,
      });

  if (!refund) {
    throw new AppError(
      404,
      'The refund request was not found',
      'REFUND_NOT_FOUND',
    );
  }

  if (
    refund.status ===
    RefundStatus.REFUNDED
  ) {
    return {
      refund,
      duplicate: true,
    };
  }

  if (
    !refund.providerRefundId
  ) {
    throw new AppError(
      409,
      'The refund has not yet received a provider reference',
      'REFUND_PROVIDER_REFERENCE_MISSING',
    );
  }

  const providerResult =
    await querySslCommerzRefundStatus(
      refund.providerRefundId,
    );

  if (
    providerResult
      .apiConnection !==
    'DONE'
  ) {
    throw new AppError(
      502,
      providerResult
        .errorReason ??
        'SSLCOMMERZ could not query the refund',

      'REFUND_RECONCILIATION_FAILED',
    );
  }

  return prisma.$transaction(
    async (transaction) => {
      const locked =
        await transaction
          .$queryRaw<
            Array<{
              id: string;
            }>
          >`
            SELECT "id"
            FROM "refund_requests"
            WHERE "id" = CAST(${refundId} AS uuid)
            FOR UPDATE
          `;

      if (
        locked.length === 0
      ) {
        throw new AppError(
          404,
          'The refund request was not found',
          'REFUND_NOT_FOUND',
        );
      }

      const current =
        await transaction
          .refundRequest
          .findUniqueOrThrow({
            where: {
              id: refundId,
            },

            include: {
              payment: {
                include: {
                  registration: {
                    include: {
                      event: {
                        select: {
                          title: true,
                        },
                      },
                    },
                  },
                },
              },
            },
          });

      if (
        current.status ===
        RefundStatus.REFUNDED
      ) {
        return {
          refund:
            await transaction
              .refundRequest
              .findUniqueOrThrow({
                where: {
                  id: refundId,
                },

                select:
                  refundResponseSelect,
              }),

          duplicate: true,
        };
      }

      const status =
        providerResult.status;

      if (status === 'refunded') {
        await transaction
          .refundRequest
          .update({
            where: {
              id: current.id,
            },

            data: {
              status:
                RefundStatus
                  .REFUNDED,

              providerStatus:
                status,

              providerPayload:
                sanitizeProviderPayload(
                  providerResult.raw,
                ),

              refundedAt:
                new Date(),

              failedAt: null,
            },
          });

        const paymentStatus =
          await refreshPaymentRefundStatus(
            transaction,
            current.paymentId,
          );

        await createInAppNotification(
          transaction,
          {
            userId:
              current.payment
                .registration
                .userId,

            type:
              NotificationType.SYSTEM,

            title:
              'Refund completed',

            body:
              `Your refund for ${current.payment.registration.event.title} has been completed.`,

            data: {
              refundId:
                current.id,

              paymentId:
                current.paymentId,

              amount:
                current.amount,

              paymentStatus,
            },
          },
        );

        await transaction.auditLog
          .create({
            data: {
              actorId: null,

              action:
                'REFUND_COMPLETED',

              entityType:
                'RefundRequest',

              entityId:
                current.id,

              metadata: {
                paymentId:
                  current.paymentId,

                amount:
                  current.amount,

                paymentStatus,
              },
            },
          });
      } else if (
        status === 'cancelled'
      ) {
        await transaction
          .refundRequest
          .update({
            where: {
              id: current.id,
            },

            data: {
              status:
                RefundStatus
                  .CANCELLED,

              providerStatus:
                status,

              providerPayload:
                sanitizeProviderPayload(
                  providerResult.raw,
                ),

              cancelledAt:
                new Date(),
            },
          });

        await refreshPaymentRefundStatus(
          transaction,
          current.paymentId,
        );
      } else {
        await transaction
          .refundRequest
          .update({
            where: {
              id: current.id,
            },

            data: {
              status:
                RefundStatus
                  .PROCESSING,

              providerStatus:
                status,

              providerPayload:
                sanitizeProviderPayload(
                  providerResult.raw,
                ),
            },
          });
      }

      return {
        refund:
          await transaction
            .refundRequest
            .findUniqueOrThrow({
              where: {
                id: refundId,
              },

              select:
                refundResponseSelect,
            }),

        duplicate: false,
      };
    },
    {
      maxWait: 5000,
      timeout: 15000,
    },
  );
}

export async function getAccessibleRefund(
  refundId: string,
  userId: string,
) {
  const refund =
    await prisma
      .refundRequest
      .findFirst({
        where: {
          id: refundId,

          OR: [
            {
              requestedById:
                userId,
            },
            {
              payment: {
                registration: {
                  userId,
                },
              },
            },
            {
              payment: {
                registration: {
                  event: {
                    organizerId:
                      userId,
                  },
                },
              },
            },
          ],
        },

        select:
          refundResponseSelect,
      });

  if (!refund) {
    throw new AppError(
      404,
      'The refund request was not found',
      'REFUND_NOT_FOUND',
    );
  }

  return refund;
}

export async function listMyRefunds(
  userId: string,
  input: RefundListQuery,
) {
  const where:
    Prisma.RefundRequestWhereInput =
    {
      payment: {
        registration: {
          userId,
        },
      },

      ...(input.status
        ? {
            status:
              input.status,
          }
        : {}),

      ...(input.reasonType
        ? {
            reasonType:
              input.reasonType,
          }
        : {}),
    };

  const skip =
    (input.page - 1) *
    input.limit;

  const [
    refunds,
    totalItems,
  ] = await prisma.$transaction([
    prisma.refundRequest
      .findMany({
        where,
        skip,
        take: input.limit,

        orderBy: {
          requestedAt:
            input.sortOrder,
        },

        select:
          refundResponseSelect,
      }),

    prisma.refundRequest
      .count({
        where,
      }),
  ]);

  return {
    refunds,

    pagination:
      createPaginationMetadata(
        input.page,
        input.limit,
        totalItems,
      ),
  };
}

export async function listAdministrativeRefunds(
  input:
    RefundListQuery,
) {
  const where:
    Prisma.RefundRequestWhereInput =
    {
      ...(input.status
        ? {
            status:
              input.status,
          }
        : {}),

      ...(input.reasonType
        ? {
            reasonType:
              input.reasonType,
          }
        : {}),

      ...(input.q
        ? {
            OR: [
              {
                refundTransactionId: {
                  contains:
                    input.q,

                  mode:
                    'insensitive',
                },
              },
              {
                providerRefundId: {
                  contains:
                    input.q,

                  mode:
                    'insensitive',
                },
              },
              {
                payment: {
                  transactionId: {
                    contains:
                      input.q,

                    mode:
                      'insensitive',
                  },
                },
              },
              {
                payment: {
                  registration: {
                    user: {
                      email: {
                        contains:
                          input.q,

                        mode:
                          'insensitive',
                      },
                    },
                  },
                },
              },
            ],
          }
        : {}),
    };

  const skip =
    (input.page - 1) *
    input.limit;

  const [
    refunds,
    totalItems,
    groupedStatuses,
  ] = await prisma.$transaction([
    prisma.refundRequest
      .findMany({
        where,
        skip,
        take: input.limit,

        orderBy: {
          requestedAt:
            input.sortOrder,
        },

        select:
          refundResponseSelect,
      }),

    prisma.refundRequest
      .count({
        where,
      }),

    prisma.refundRequest
      .groupBy({
        by: ['status'],

        _count: {
          _all: true,
        },
      }),
  ]);

  return {
    refunds,

    statusCounts:
      Object.fromEntries(
        groupedStatuses.map(
          (group) => [
            group.status,
            group._count._all,
          ],
        ),
      ),

    pagination:
      createPaginationMetadata(
        input.page,
        input.limit,
        totalItems,
      ),
  };
}