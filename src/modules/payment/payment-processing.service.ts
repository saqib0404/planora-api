import { createHash } from 'node:crypto';

import {
  EventVisibility,
  NotificationType,
  PaymentEventSource,
  PaymentStatus,
  PaymentWebhookStatus,
  Prisma,
  RegistrationSource,
  RegistrationStatus,
} from '../../generated/prisma/client.js';

import { AppError } from '../../common/errors/app-error.js';
import { env } from '../../config/env.js';
import { prisma } from '../../lib/prisma.js';
import { createInAppNotification } from '../notification/notification.service.js';
import {
  lockEventRow,
  promoteWaitlistInTransaction,
} from '../registration/registration-capacity.service.js';
import { monetaryValuesMatch } from './payment-money.js';
import { sanitizeProviderPayload } from './payment-payload.js';
import { paymentResponseSelect } from './payment.select.js';
import {
  normalizeProviderRecord,
  querySslCommerzTransaction,
  validateSslCommerzPayment,
} from './sslcommerz/sslcommerz.client.js';
import type { SslCommerzProviderRecord } from './sslcommerz/sslcommerz.types.js';
import { issueTicketInTransaction } from '../ticket/ticket-issuance.service.js';

export interface PaymentSignalResult {
  duplicate: boolean;
  accepted: boolean;
  paymentId: string | null;
  paymentStatus: PaymentStatus | null;

  registrationStatus: RegistrationStatus | null;
}

function createEventKey(source: PaymentEventSource, payload: Record<string, unknown>): string {
  const eventParts = [
    source,

    String(payload.tran_id ?? payload.trans_id ?? ''),

    String(payload.val_id ?? ''),

    String(payload.status ?? payload.payment_status ?? ''),

    String(payload.bank_tran_id ?? ''),
  ];

  return createHash('sha256').update(eventParts.join('|')).digest('hex');
}

function verifyProviderRecord(
  payment: {
    id: string;
    transactionId: string;
    registrationId: string;
    amount: Prisma.Decimal;
    currency: string;

    registration: {
      userId: string;
    };
  },

  record: SslCommerzProviderRecord,
): void {
  if (record.apiConnection && record.apiConnection !== 'DONE') {
    throw new AppError(
      422,
      'SSLCOMMERZ did not confirm the transaction',
      'PAYMENT_PROVIDER_VALIDATION_FAILED',
    );
  }

  if (record.transactionId !== payment.transactionId) {
    throw new AppError(
      422,
      'The provider transaction ID does not match',
      'PAYMENT_TRANSACTION_MISMATCH',
    );
  }

  if (record.amount === null || !monetaryValuesMatch(Number(payment.amount), record.amount)) {
    throw new AppError(
      422,
      'The provider amount does not match the expected payment',
      'PAYMENT_AMOUNT_MISMATCH',
    );
  }

  if (record.currency === null || record.currency !== payment.currency) {
    throw new AppError(
      422,
      'The provider currency does not match the expected payment',
      'PAYMENT_CURRENCY_MISMATCH',
    );
  }

  if (record.paymentReference && record.paymentReference !== payment.id) {
    throw new AppError(
      422,
      'The provider payment reference does not match',
      'PAYMENT_REFERENCE_MISMATCH',
    );
  }

  if (record.registrationReference && record.registrationReference !== payment.registrationId) {
    throw new AppError(
      422,
      'The provider registration reference does not match',
      'PAYMENT_REGISTRATION_REFERENCE_MISMATCH',
    );
  }

  if (record.userReference && record.userReference !== payment.registration.userId) {
    throw new AppError(
      422,
      'The provider user reference does not match',
      'PAYMENT_USER_REFERENCE_MISMATCH',
    );
  }
}

function successfulProviderStatus(status: string): boolean {
  return ['VALID', 'VALIDATED'].includes(status);
}

function failedProviderStatus(status: string): boolean {
  return status === 'FAILED';
}

function cancelledProviderStatus(status: string): boolean {
  return status === 'CANCELLED';
}

async function applyValidatedPayment(
  paymentId: string,
  webhookEventId: string,
  record: SslCommerzProviderRecord,
): Promise<PaymentSignalResult> {
  return prisma.$transaction(
    async (transaction) => {
      const lockedPayments = await transaction.$queryRaw<
        Array<{
          id: string;
        }>
      >`
          SELECT "id"
          FROM "payments"
          WHERE "id" = CAST(${paymentId} AS uuid)
          FOR UPDATE
        `;

      if (lockedPayments.length === 0) {
        throw new AppError(404, 'The payment was not found', 'PAYMENT_NOT_FOUND');
      }

      const payment = await transaction.payment.findUniqueOrThrow({
        where: {
          id: paymentId,
        },
        include: {
          registration: {
            include: {
              event: {
                select: {
                  id: true,
                  organizerId: true,
                  title: true,
                  slug: true,
                  status: true,
                  visibility: true,
                  approvalRequired: true,
                  pricingType: true,
                  capacity: true,
                  waitlistEnabled: true,
                  startAt: true,
                },
              },
            },
          },
        },
      });

      if (
        payment.status === PaymentStatus.VALIDATED ||
        payment.status === PaymentStatus.REFUND_PENDING ||
        payment.status === PaymentStatus.PARTIALLY_REFUNDED ||
        payment.status === PaymentStatus.REFUNDED
      ) {
        await transaction.paymentWebhookEvent.update({
          where: {
            id: webhookEventId,
          },
          data: {
            processingStatus: PaymentWebhookStatus.DUPLICATE,
            processedAt: new Date(),
          },
        });

        return {
          duplicate: true,
          accepted: true,
          paymentId: payment.id,
          paymentStatus: payment.status,
          registrationStatus: payment.registration.status,
        };
      }

      verifyProviderRecord(payment, record);

      const riskLevel = record.riskLevel ?? 0;

      if (riskLevel === 1) {
        const riskExpiry = new Date(Date.now() + env.PAYMENT_RISK_HOLD_HOURS * 60 * 60 * 1000);

        await transaction.payment.update({
          where: {
            id: payment.id,
          },
          data: {
            status: PaymentStatus.RISK_REVIEW,
            validationId: record.validationId,
            riskLevel: 1,
            riskTitle: record.riskTitle,
            bankTransactionId: record.bankTransactionId,
            cardType: record.cardType,
            expiresAt: riskExpiry,
            providerPayload: sanitizeProviderPayload(record.raw),
          },
        });

        await transaction.eventRegistration.updateMany({
          where: {
            id: payment.registrationId,
            status: RegistrationStatus.PENDING_PAYMENT,
          },
          data: {
            paymentExpiresAt: riskExpiry,
          },
        });

        await transaction.paymentWebhookEvent.update({
          where: {
            id: webhookEventId,
          },
          data: {
            processingStatus: PaymentWebhookStatus.PROCESSED,
            processedAt: new Date(),
          },
        });

        await transaction.auditLog.create({
          data: {
            actorId: null,
            action: 'PAYMENT_RISK_REVIEW_REQUIRED',
            entityType: 'Payment',
            entityId: payment.id,
            metadata: {
              registrationId: payment.registrationId,
              riskLevel: 1,
              riskTitle: record.riskTitle,
            },
          },
        });

        return {
          duplicate: false,
          accepted: true,
          paymentId: payment.id,
          paymentStatus: PaymentStatus.RISK_REVIEW,
          registrationStatus: payment.registration.status,
        };
      }

      const requiresApprovalAfterPayment =
        payment.registration.source === RegistrationSource.INVITATION &&
        payment.registration.event.visibility === EventVisibility.PRIVATE &&
        payment.registration.event.approvalRequired;

      const nextRegistrationStatus = requiresApprovalAfterPayment
        ? RegistrationStatus.PENDING_APPROVAL
        : RegistrationStatus.APPROVED;

      const now = new Date();

      await transaction.payment.update({
        where: {
          id: payment.id,
        },
        data: {
          status: PaymentStatus.VALIDATED,
          validationId: record.validationId,
          riskLevel: record.riskLevel ?? 0,
          riskTitle: record.riskTitle,
          bankTransactionId: record.bankTransactionId,
          cardType: record.cardType,
          validatedAt: now,
          providerPayload: sanitizeProviderPayload(record.raw),
        },
      });

      await transaction.eventRegistration.updateMany({
        where: {
          id: payment.registrationId,
          status: RegistrationStatus.PENDING_PAYMENT,
        },
        data: {
          status: nextRegistrationStatus,
          paymentExpiresAt: null,
        },
      });

      // --- New Ticket Issuance Update Added Here ---
      if (nextRegistrationStatus === RegistrationStatus.APPROVED) {
        await issueTicketInTransaction(transaction, payment.registrationId, null);
      }
      // --------------------------------------------

      await createInAppNotification(transaction, {
        userId: payment.registration.userId,
        type: NotificationType.SYSTEM,
        title: 'Payment confirmed',
        body: requiresApprovalAfterPayment
          ? `Your payment for ${payment.registration.event.title} was confirmed. The registration is awaiting organizer approval.`
          : `Your payment for ${payment.registration.event.title} was confirmed.`,
        data: {
          paymentId: payment.id,
          registrationId: payment.registrationId,
          eventId: payment.registration.event.id,
          eventSlug: payment.registration.event.slug,
          registrationStatus: nextRegistrationStatus,
        },
      });

      await createInAppNotification(transaction, {
        userId: payment.registration.event.organizerId,
        type: NotificationType.SYSTEM,
        title: 'Participant payment confirmed',
        body: `A payment for ${payment.registration.event.title} was validated.`,
        data: {
          paymentId: payment.id,
          registrationId: payment.registrationId,
          eventId: payment.registration.event.id,
        },
      });

      await transaction.paymentWebhookEvent.update({
        where: {
          id: webhookEventId,
        },
        data: {
          processingStatus: PaymentWebhookStatus.PROCESSED,
          processedAt: now,
        },
      });

      await transaction.auditLog.create({
        data: {
          actorId: null,
          action: 'PAYMENT_VALIDATED',
          entityType: 'Payment',
          entityId: payment.id,
          metadata: {
            registrationId: payment.registrationId,
            transactionId: payment.transactionId,
            registrationStatus: nextRegistrationStatus,
          },
        },
      });

      return {
        duplicate: false,
        accepted: true,
        paymentId: payment.id,
        paymentStatus: 'VALIDATED',
        registrationStatus: nextRegistrationStatus,
      };
    },
    {
      maxWait: 5000,
      timeout: 15000,
    },
  );
}

async function applyUnsuccessfulPayment(
  paymentId: string,
  webhookEventId: string,
  record: SslCommerzProviderRecord,
  status: 'FAILED' | 'CANCELLED',
): Promise<PaymentSignalResult> {
  return prisma.$transaction(
    async (transaction) => {
      const payment = await transaction.payment.findUnique({
        where: {
          id: paymentId,
        },

        include: {
          registration: {
            include: {
              event: {
                select: {
                  id: true,
                  title: true,
                  slug: true,
                  status: true,
                  pricingType: true,
                  capacity: true,
                  waitlistEnabled: true,

                  startAt: true,
                },
              },
            },
          },
        },
      });

      if (!payment) {
        throw new AppError(404, 'The payment was not found', 'PAYMENT_NOT_FOUND');
      }

      await lockEventRow(transaction, payment.registration.event.id);

      if (
        payment.status === PaymentStatus.VALIDATED ||
        payment.status === PaymentStatus.REFUND_PENDING ||
        payment.status === PaymentStatus.PARTIALLY_REFUNDED ||
        payment.status === PaymentStatus.REFUNDED
      ) {
        await transaction.paymentWebhookEvent.update({
          where: {
            id: webhookEventId,
          },

          data: {
            processingStatus: PaymentWebhookStatus.DUPLICATE,

            processedAt: new Date(),
          },
        });

        return {
          duplicate: true,
          accepted: true,
          paymentId: payment.id,

          paymentStatus: payment.status,

          registrationStatus: payment.registration.status,
        };
      }

      const now = new Date();

      await transaction.payment.update({
        where: {
          id: payment.id,
        },

        data: {
          status,

          ...(status === PaymentStatus.FAILED
            ? {
                failedAt: now,
              }
            : {
                cancelledAt: now,
              }),

          providerPayload: sanitizeProviderPayload(record.raw),
        },
      });

      const releasedSeat = payment.registration.status === RegistrationStatus.PENDING_PAYMENT;

      if (releasedSeat) {
        await transaction.eventRegistration.update({
          where: {
            id: payment.registrationId,
          },

          data: {
            status: RegistrationStatus.EXPIRED,

            paymentExpiresAt: null,
          },
        });
      }

      let promotedRegistrations: string[] = [];

      if (releasedSeat && payment.registration.event.waitlistEnabled) {
        promotedRegistrations = await promoteWaitlistInTransaction(
          transaction,
          payment.registration.event,
        );
      }

      await createInAppNotification(transaction, {
        userId: payment.registration.userId,

        type: NotificationType.PAYMENT_FAILED,

        title: status === PaymentStatus.CANCELLED ? 'Payment cancelled' : 'Payment failed',

        body: `The payment for ${payment.registration.event.title} was not completed.`,

        data: {
          paymentId: payment.id,

          registrationId: payment.registrationId,

          eventId: payment.registration.event.id,
        },
      });

      await transaction.paymentWebhookEvent.update({
        where: {
          id: webhookEventId,
        },

        data: {
          processingStatus: PaymentWebhookStatus.PROCESSED,

          processedAt: now,
        },
      });

      await transaction.auditLog.create({
        data: {
          actorId: null,

          action: status === PaymentStatus.CANCELLED ? 'PAYMENT_CANCELLED' : 'PAYMENT_FAILED',

          entityType: 'Payment',

          entityId: payment.id,

          metadata: {
            registrationId: payment.registrationId,

            promotedRegistrations,
          },
        },
      });

      return {
        duplicate: false,
        accepted: true,
        paymentId: payment.id,

        paymentStatus: status,

        registrationStatus: releasedSeat ? RegistrationStatus.EXPIRED : payment.registration.status,
      };
    },
    {
      maxWait: 5000,
      timeout: 15000,
    },
  );
}

export async function processSslCommerzSignal(
  source: PaymentEventSource,
  payload: Record<string, unknown>,
): Promise<PaymentSignalResult> {
  const submittedRecord = normalizeProviderRecord(payload);

  if (!submittedRecord.transactionId) {
    throw new AppError(
      400,
      'The callback did not include a transaction ID',
      'PAYMENT_TRANSACTION_ID_REQUIRED',
    );
  }

  const payment = await prisma.payment.findUnique({
    where: {
      transactionId: submittedRecord.transactionId,
    },

    select: {
      id: true,
      status: true,
    },
  });

  const eventKey = createEventKey(source, payload);

  let webhookEvent;

  try {
    webhookEvent = await prisma.paymentWebhookEvent.create({
      data: {
        paymentId: payment?.id ?? null,

        source,
        eventKey,

        transactionId: submittedRecord.transactionId,

        validationId: submittedRecord.validationId,

        providerStatus: submittedRecord.status,

        payload: sanitizeProviderPayload(payload),
      },
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return {
        duplicate: true,
        accepted: true,

        paymentId: payment?.id ?? null,

        paymentStatus: payment?.status ?? null,

        registrationStatus: null,
      };
    }

    throw error;
  }

  if (!payment) {
    await prisma.paymentWebhookEvent.update({
      where: {
        id: webhookEvent.id,
      },

      data: {
        processingStatus: PaymentWebhookStatus.REJECTED,

        errorCode: 'PAYMENT_NOT_FOUND',

        errorMessage: 'No Planora payment matched the transaction ID',

        processedAt: new Date(),
      },
    });

    return {
      duplicate: false,
      accepted: false,
      paymentId: null,
      paymentStatus: null,
      registrationStatus: null,
    };
  }

  try {
    let verifiedRecord: SslCommerzProviderRecord;

    if (successfulProviderStatus(submittedRecord.status) && submittedRecord.validationId) {
      verifiedRecord = await validateSslCommerzPayment(submittedRecord.validationId);
    } else {
      verifiedRecord = await querySslCommerzTransaction(submittedRecord.transactionId);

      if (successfulProviderStatus(verifiedRecord.status) && verifiedRecord.validationId) {
        verifiedRecord = await validateSslCommerzPayment(verifiedRecord.validationId);
      }
    }

    if (successfulProviderStatus(verifiedRecord.status)) {
      return applyValidatedPayment(payment.id, webhookEvent.id, verifiedRecord);
    }

    if (cancelledProviderStatus(verifiedRecord.status)) {
      return applyUnsuccessfulPayment(
        payment.id,
        webhookEvent.id,
        verifiedRecord,
        PaymentStatus.CANCELLED,
      );
    }

    if (failedProviderStatus(verifiedRecord.status)) {
      return applyUnsuccessfulPayment(
        payment.id,
        webhookEvent.id,
        verifiedRecord,
        PaymentStatus.FAILED,
      );
    }

    await prisma.paymentWebhookEvent.update({
      where: {
        id: webhookEvent.id,
      },

      data: {
        processingStatus: PaymentWebhookStatus.PROCESSED,

        processedAt: new Date(),
      },
    });

    return {
      duplicate: false,
      accepted: true,
      paymentId: payment.id,

      paymentStatus: payment.status,

      registrationStatus: null,
    };
  } catch (error) {
    await prisma.paymentWebhookEvent.update({
      where: {
        id: webhookEvent.id,
      },

      data: {
        processingStatus: PaymentWebhookStatus.FAILED,

        errorCode: error instanceof AppError ? error.code : 'PAYMENT_PROCESSING_FAILED',

        errorMessage: error instanceof Error ? error.message : 'Payment processing failed',

        processedAt: new Date(),
      },
    });

    throw error;
  }
}

export async function reconcilePayment(paymentId: string, userId: string) {
  const payment = await prisma.payment.findFirst({
    where: {
      id: paymentId,

      OR: [
        {
          registration: {
            userId,
          },
        },
        {
          registration: {
            event: {
              organizerId: userId,
            },
          },
        },
        {
          registration: {
            event: {
              staff: {
                some: {
                  userId,
                },
              },
            },
          },
        },
      ],
    },

    select: {
      transactionId: true,
    },
  });

  if (!payment) {
    throw new AppError(404, 'The payment was not found', 'PAYMENT_NOT_FOUND');
  }

  const providerRecord = await querySslCommerzTransaction(payment.transactionId);

  return processSslCommerzSignal(
    PaymentEventSource.RECONCILIATION,

    providerRecord.raw,
  );
}

export async function getAccessiblePayment(paymentId: string, userId: string) {
  const payment = await prisma.payment.findFirst({
    where: {
      id: paymentId,

      OR: [
        {
          registration: {
            userId,
          },
        },
        {
          registration: {
            event: {
              organizerId: userId,
            },
          },
        },
        {
          registration: {
            event: {
              staff: {
                some: {
                  userId,
                },
              },
            },
          },
        },
      ],
    },

    select: paymentResponseSelect,
  });

  if (!payment) {
    throw new AppError(404, 'The payment was not found', 'PAYMENT_NOT_FOUND');
  }

  return payment;
}
