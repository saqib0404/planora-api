import {
  PaymentStatus,
  PricingType,
  Prisma,
  RegistrationStatus,
} from '../../generated/prisma/client.js';

import { AppError } from '../../common/errors/app-error.js';
import type { AuditRequestContext } from '../../common/http/request-context.js';
import { prisma } from '../../lib/prisma.js';
import { generatePaymentTransactionId } from './payment-reference.js';
import { sanitizeProviderPayload } from './payment-payload.js';
import { paymentResponseSelect } from './payment.select.js';
import { createSslCommerzSession } from './sslcommerz/sslcommerz.client.js';

function createAuditFields(context: AuditRequestContext) {
  return {
    actorId: context.actorId,

    ...(context.requestId
      ? {
          requestId: context.requestId,
        }
      : {}),

    ...(context.ipAddress
      ? {
          ipAddress: context.ipAddress,
        }
      : {}),

    ...(context.userAgent
      ? {
          userAgent: context.userAgent,
        }
      : {}),
  };
}

function createCustomerDetails(user: {
  email: string;

  profile: {
    displayName: string;
    phone: string | null;
    city: string | null;
    countryCode: string | null;
  } | null;
}) {
  const city = user.profile?.city ?? 'Dhaka';

  return {
    name: user.profile?.displayName ?? user.email,

    email: user.email,

    phone: user.profile?.phone ?? '01700000000',

    address: city,

    city,

    postcode: '1000',

    country: user.profile?.countryCode === 'BD' ? 'Bangladesh' : 'Bangladesh',
  };
}

export async function initiateRegistrationPayment(
  registrationId: string,
  userId: string,
  idempotencyKey: string,
  context: AuditRequestContext,
) {
  const existingIdempotentPayment = await prisma.payment.findUnique({
    where: {
      registrationId_idempotencyKey: {
        registrationId,
        idempotencyKey,
      },
    },

    select: paymentResponseSelect,
  });

  if (existingIdempotentPayment) {
    if (
      existingIdempotentPayment.status === PaymentStatus.PENDING &&
      existingIdempotentPayment.gatewayUrl
    ) {
      return {
        payment: existingIdempotentPayment,

        checkoutUrl: existingIdempotentPayment.gatewayUrl,

        idempotentReplay: true,
      };
    }

    if (existingIdempotentPayment.status === PaymentStatus.VALIDATED) {
      throw new AppError(
        409,
        'This payment has already been completed',
        'PAYMENT_ALREADY_COMPLETED',
      );
    }

    if (existingIdempotentPayment.status === PaymentStatus.INITIATED) {
      throw new AppError(
        409,
        'Payment session creation is already in progress',
        'PAYMENT_INITIATION_IN_PROGRESS',
      );
    }
  }

  const registration = await prisma.eventRegistration.findFirst({
    where: {
      id: registrationId,
      userId,
    },

    select: {
      id: true,
      userId: true,
      status: true,
      paymentExpiresAt: true,

      user: {
        select: {
          email: true,

          profile: {
            select: {
              displayName: true,

              phone: true,
              city: true,

              countryCode: true,
            },
          },
        },
      },

      event: {
        select: {
          id: true,
          title: true,
          pricingType: true,
          fee: true,
          currency: true,
          startAt: true,
        },
      },
    },
  });

  if (!registration) {
    throw new AppError(404, 'The registration was not found', 'REGISTRATION_NOT_FOUND');
  }

  if (registration.status !== RegistrationStatus.PENDING_PAYMENT) {
    throw new AppError(
      409,
      'This registration is not awaiting payment',
      'REGISTRATION_NOT_PENDING_PAYMENT',
    );
  }

  if (!registration.paymentExpiresAt || registration.paymentExpiresAt.getTime() <= Date.now()) {
    throw new AppError(409, 'The payment reservation has expired', 'PAYMENT_RESERVATION_EXPIRED');
  }

  if (registration.event.pricingType !== PricingType.PAID || Number(registration.event.fee) <= 0) {
    throw new AppError(409, 'This event does not require payment', 'EVENT_PAYMENT_NOT_REQUIRED');
  }

  if (registration.event.currency !== 'BDT') {
    throw new AppError(
      422,
      'Planora currently supports BDT payments only',
      'UNSUPPORTED_PAYMENT_CURRENCY',
    );
  }

  const activePayment = await prisma.payment.findFirst({
    where: {
      registrationId,

      status: {
        in: [PaymentStatus.INITIATED, PaymentStatus.PENDING, PaymentStatus.RISK_REVIEW],
      },
    },

    select: {
      id: true,
      status: true,
      gatewayUrl: true,
    },
  });

  if (activePayment) {
    throw new AppError(
      409,
      'Another payment attempt is already active for this registration',
      'PAYMENT_ALREADY_IN_PROGRESS',
    );
  }

  const transactionId = generatePaymentTransactionId();

  let payment;

  try {
    payment = await prisma.payment.create({
      data: {
        registrationId,
        transactionId,
        idempotencyKey,

        amount: registration.event.fee,

        currency: registration.event.currency,

        status: PaymentStatus.INITIATED,

        expiresAt: registration.paymentExpiresAt,
      },

      select: paymentResponseSelect,
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new AppError(
        409,
        'Another payment attempt is already active',
        'PAYMENT_ALREADY_IN_PROGRESS',
      );
    }

    throw error;
  }

  try {
    const session = await createSslCommerzSession({
      transactionId: payment.transactionId,

      paymentId: payment.id,

      registrationId: registration.id,

      userId,

      amount: Number(registration.event.fee).toFixed(2),

      currency: registration.event.currency,

      eventTitle: registration.event.title,

      customer: createCustomerDetails(registration.user),
    });

    const updatedPayment = await prisma.$transaction(async (transaction) => {
      const updated = await transaction.payment.update({
        where: {
          id: payment.id,
        },

        data: {
          status: PaymentStatus.PENDING,

          sessionKey: session.sessionKey,

          gatewayUrl: session.gatewayUrl,

          providerPayload: sanitizeProviderPayload(session.raw),
        },

        select: paymentResponseSelect,
      });

      await transaction.auditLog.create({
        data: {
          ...createAuditFields(context),

          action: 'PAYMENT_SESSION_CREATED',

          entityType: 'Payment',

          entityId: payment.id,

          metadata: {
            registrationId,
            transactionId,
          },
        },
      });

      return updated;
    });

    return {
      payment: updatedPayment,

      checkoutUrl: session.gatewayUrl,

      idempotentReplay: false,
    };
  } catch (error) {
    await prisma.payment.updateMany({
      where: {
        id: payment.id,

        status: PaymentStatus.INITIATED,
      },

      data: {
        status: PaymentStatus.FAILED,

        failedAt: new Date(),
      },
    });

    throw error;
  }
}
