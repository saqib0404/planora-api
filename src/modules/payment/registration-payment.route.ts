import { Router } from 'express';

import { authenticate, requireVerifiedEmail } from '../auth/auth.middleware.js';
import { initiatePayment } from './payment.controller.js';
import { paymentInitiationRateLimiter } from './payment-rate-limit.middleware.js';

export const registrationPaymentRouter = Router();

registrationPaymentRouter.post(
  '/:registrationId/payments',
  paymentInitiationRateLimiter,
  authenticate,
  requireVerifiedEmail,
  initiatePayment,
);
