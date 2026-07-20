import { Router } from 'express';

import { authenticate, requireVerifiedEmail } from '../auth/auth.middleware.js';
import {
  getPayment,
  reconcilePaymentStatus,
  sslCommerzCancel,
  sslCommerzFail,
  sslCommerzIpn,
  sslCommerzSuccess,
} from './payment.controller.js';
import {
  paymentCallbackRateLimiter,
  paymentInitiationRateLimiter,
} from './payment-rate-limit.middleware.js';

export const paymentRouter = Router();

paymentRouter.post('/sslcommerz/ipn', paymentCallbackRateLimiter, sslCommerzIpn);

paymentRouter.post('/sslcommerz/success', paymentCallbackRateLimiter, sslCommerzSuccess);

paymentRouter.post('/sslcommerz/fail', paymentCallbackRateLimiter, sslCommerzFail);

paymentRouter.post('/sslcommerz/cancel', paymentCallbackRateLimiter, sslCommerzCancel);

paymentRouter.get('/:paymentId', authenticate, getPayment);

paymentRouter.post(
  '/:paymentId/reconcile',
  paymentInitiationRateLimiter,
  authenticate,
  requireVerifiedEmail,
  reconcilePaymentStatus,
);
