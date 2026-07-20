import { PaymentEventSource } from '../../generated/prisma/client.js';

import type { Request, RequestHandler } from 'express';

import { AppError } from '../../common/errors/app-error.js';
import { createAuditRequestContext } from '../../common/http/request-context.js';
import { env } from '../../config/env.js';
import { initiateRegistrationPayment } from './payment-initiation.service.js';
import {
  getAccessiblePayment,
  processSslCommerzSignal,
  reconcilePayment,
} from './payment-processing.service.js';
import {
  idempotencyKeySchema,
  paymentIdParamSchema,
  paymentRegistrationParamSchema,
  sslCommerzCallbackSchema,
} from './payment.validation.js';

function requireAuth(request: Request) {
  if (!request.auth) {
    throw new AppError(401, 'Authentication is required', 'AUTHENTICATION_REQUIRED');
  }

  return request.auth;
}

function createFrontendResultUrl(result: {
  paymentId: string | null;
  paymentStatus: string | null;

  registrationStatus: string | null;
}): string {
  const url = new URL('/payment/result', env.CLIENT_APP_URL);

  if (result.paymentId) {
    url.searchParams.set('paymentId', result.paymentId);
  }

  if (result.paymentStatus) {
    url.searchParams.set('paymentStatus', result.paymentStatus);
  }

  if (result.registrationStatus) {
    url.searchParams.set('registrationStatus', result.registrationStatus);
  }

  return url.toString();
}

export const initiatePayment: RequestHandler = async (request, response) => {
  const auth = requireAuth(request);

  const { registrationId } = paymentRegistrationParamSchema.parse(request.params);

  const idempotencyKey = idempotencyKeySchema.parse(request.get('idempotency-key'));

  const result = await initiateRegistrationPayment(
    registrationId,
    auth.userId,
    idempotencyKey,

    createAuditRequestContext(request, auth.userId),
  );

  response.status(result.idempotentReplay ? 200 : 201).json({
    success: true,

    message: result.idempotentReplay
      ? 'Existing payment session returned'
      : 'Payment session created successfully',

    data: result,
  });
};

export const getPayment: RequestHandler = async (request, response) => {
  const auth = requireAuth(request);

  const { paymentId } = paymentIdParamSchema.parse(request.params);

  const payment = await getAccessiblePayment(paymentId, auth.userId);

  response.status(200).json({
    success: true,

    data: {
      payment,
    },
  });
};

export const reconcilePaymentStatus: RequestHandler = async (request, response) => {
  const auth = requireAuth(request);

  const { paymentId } = paymentIdParamSchema.parse(request.params);

  const result = await reconcilePayment(paymentId, auth.userId);

  response.status(200).json({
    success: true,

    message: 'Payment reconciliation completed',

    data: result,
  });
};

async function processCallback(request: Request, source: PaymentEventSource) {
  const input = sslCommerzCallbackSchema.parse(request.body);

  return processSslCommerzSignal(source, input);
}

export const sslCommerzIpn: RequestHandler = async (request, response) => {
  const result = await processCallback(
    request,

    PaymentEventSource.IPN,
  );

  response.status(200).json({
    success: true,
    received: true,
    data: result,
  });
};

export const sslCommerzSuccess: RequestHandler = async (request, response) => {
  const result = await processCallback(
    request,

    PaymentEventSource.SUCCESS_CALLBACK,
  );

  response.redirect(
    303,

    createFrontendResultUrl(result),
  );
};

export const sslCommerzFail: RequestHandler = async (request, response) => {
  const result = await processCallback(
    request,

    PaymentEventSource.FAIL_CALLBACK,
  );

  response.redirect(
    303,

    createFrontendResultUrl(result),
  );
};

export const sslCommerzCancel: RequestHandler = async (request, response) => {
  const result = await processCallback(
    request,

    PaymentEventSource.CANCEL_CALLBACK,
  );

  response.redirect(
    303,

    createFrontendResultUrl(result),
  );
};
