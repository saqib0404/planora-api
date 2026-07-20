import {
  PaymentStatus,
  Prisma,
  RefundReasonType,
  RefundStatus,
} from '../../generated/prisma/client.js';

import {
  AppError,
} from '../../common/errors/app-error.js';
import {
  generateRefundTransactionId,
} from './refund-reference.js';

export const RESERVED_REFUND_STATUSES:
readonly RefundStatus[] = [
  RefundStatus.REQUESTED,
  RefundStatus.APPROVED,
  RefundStatus.INITIATING,
  RefundStatus.PROCESSING,
  RefundStatus.FAILED,
  RefundStatus.REFUNDED,
];

const REFUNDABLE_PAYMENT_STATUSES:
readonly PaymentStatus[] = [
  PaymentStatus.VALIDATED,
  PaymentStatus.REFUND_PENDING,
  PaymentStatus.PARTIALLY_REFUNDED,
];

export async function getRemainingRefundableAmount(
  transaction:
    Prisma.TransactionClient,
  paymentId: string,
  excludeRefundId?:
    string,
): Promise<number> {
  const payment =
    await transaction.payment
      .findUnique({
        where: {
          id: paymentId,
        },

        select: {
          amount: true,
        },
      });

  if (!payment) {
    throw new AppError(
      404,
      'The payment was not found',
      'PAYMENT_NOT_FOUND',
    );
  }

  const reserved =
    await transaction
      .refundRequest
      .aggregate({
        where: {
          paymentId,

          status: {
            in: [
              ...RESERVED_REFUND_STATUSES,
            ],
          },

          ...(excludeRefundId
            ? {
                id: {
                  not:
                    excludeRefundId,
                },
              }
            : {}),
        },

        _sum: {
          amount: true,
        },
      });

  return Math.max(
    Number(payment.amount) -
      Number(
        reserved._sum.amount ??
          0,
      ),
    0,
  );
}

export async function refreshPaymentRefundStatus(
  transaction:
    Prisma.TransactionClient,
  paymentId: string,
): Promise<PaymentStatus> {
  const payment =
    await transaction.payment
      .findUniqueOrThrow({
        where: {
          id: paymentId,
        },

        select: {
          amount: true,
        },
      });

  const refunded =
    await transaction
      .refundRequest
      .aggregate({
        where: {
          paymentId,

          status:
            RefundStatus.REFUNDED,
        },

        _sum: {
          amount: true,
        },
      });

  const unresolved =
    await transaction
      .refundRequest
      .count({
        where: {
          paymentId,

          status: {
            in: [
              RefundStatus
                .REQUESTED,

              RefundStatus
                .APPROVED,

              RefundStatus
                .INITIATING,

              RefundStatus
                .PROCESSING,

              RefundStatus
                .FAILED,
            ],
          },
        },
      });

  const paymentAmount =
    Math.round(
      Number(payment.amount) *
        100,
    );

  const refundedAmount =
    Math.round(
      Number(
        refunded._sum.amount ??
          0,
      ) * 100,
    );

  let status:
    PaymentStatus;

  if (
    refundedAmount >=
    paymentAmount
  ) {
    status =
      PaymentStatus.REFUNDED;
  } else if (
    unresolved > 0
  ) {
    status =
      PaymentStatus
        .REFUND_PENDING;
  } else if (
    refundedAmount > 0
  ) {
    status =
      PaymentStatus
        .PARTIALLY_REFUNDED;
  } else {
    status =
      PaymentStatus.VALIDATED;
  }

  await transaction.payment
    .update({
      where: {
        id: paymentId,
      },

      data: {
        status,
      },
    });

  return status;
}

export interface CreateRefundInTransactionInput {
  paymentId: string;
  requestedById:
    | string
    | null;

  reviewedById:
    | string
    | null;

  reasonType:
    RefundReasonType;

  status:
    "REQUESTED" |
    "APPROVED";

  amount?:
    number;

  reason: string;
  decisionNote?:
    string | null;

  idempotencyKey:
    string;

  automatic:
    boolean;
}

export async function createRefundInTransaction(
  transaction:
    Prisma.TransactionClient,
  input:
    CreateRefundInTransactionInput,
) {
  const existing =
    await transaction
      .refundRequest
      .findUnique({
        where: {
          paymentId_idempotencyKey:
            {
              paymentId:
                input.paymentId,

              idempotencyKey:
                input.idempotencyKey,
            },
        },
      });

  if (existing) {
    return existing;
  }

  const payment =
    await transaction.payment
      .findUnique({
        where: {
          id: input.paymentId,
        },

        select: {
          id: true,
          status: true,
          currency: true,
          bankTransactionId:
            true,
        },
      });

  if (!payment) {
    throw new AppError(
      404,
      'The payment was not found',
      'PAYMENT_NOT_FOUND',
    );
  }

  if (
    !REFUNDABLE_PAYMENT_STATUSES
      .includes(payment.status)
  ) {
    throw new AppError(
      409,
      'This payment is not refundable',
      'PAYMENT_NOT_REFUNDABLE',
    );
  }

  if (
    !payment.bankTransactionId
  ) {
    throw new AppError(
      409,
      'The payment does not have a validated bank transaction ID',
      'PAYMENT_BANK_TRANSACTION_MISSING',
    );
  }

  const remainingAmount =
    await getRemainingRefundableAmount(
      transaction,
      input.paymentId,
    );

  if (remainingAmount <= 0) {
    throw new AppError(
      409,
      'The payment has already been fully refunded or reserved for refund',
      'PAYMENT_ALREADY_FULLY_REFUNDED',
    );
  }

  const amount =
    input.amount ??
    remainingAmount;

  if (
    amount > remainingAmount
  ) {
    throw new AppError(
      409,
      `The maximum available refund is ${remainingAmount.toFixed(2)} ${payment.currency}`,
      'REFUND_AMOUNT_EXCEEDS_AVAILABLE',
    );
  }

  const now = new Date();

  const refund =
    await transaction
      .refundRequest
      .create({
        data: {
          paymentId:
            input.paymentId,

          requestedById:
            input.requestedById,

          reviewedById:
            input.reviewedById,

          reasonType:
            input.reasonType,

          status:
            input.status,

          amount,
          currency:
            payment.currency,

          reason:
            input.reason,

          decisionNote:
            input.decisionNote ??
            null,

          idempotencyKey:
            input.idempotencyKey,

          refundTransactionId:
            generateRefundTransactionId(),

          automatic:
            input.automatic,

          ...(input.status ===
          RefundStatus.APPROVED
            ? {
                reviewedAt: now,
              }
            : {}),
        },
      });

  await transaction.payment
    .update({
      where: {
        id: input.paymentId,
      },

      data: {
        status:
          PaymentStatus
            .REFUND_PENDING,
      },
    });

  return refund;
}