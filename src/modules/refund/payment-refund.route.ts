import {
  Router,
} from 'express';

import {
  authenticate,
  requireVerifiedEmail,
} from '../auth/auth.middleware.js';
import {
  createRefund,
} from './refund.controller.js';
import {
  refundRequestRateLimiter,
} from './refund-rate-limit.middleware.js';

export const paymentRefundRouter =
  Router();

paymentRefundRouter.post(
  '/:paymentId/refunds',
  refundRequestRateLimiter,
  authenticate,
  requireVerifiedEmail,
  createRefund,
);