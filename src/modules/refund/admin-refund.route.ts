import {
  Router,
} from 'express';

import {
  authenticate,
  requireAdministrator,
  requireVerifiedEmail,
} from '../auth/auth.middleware.js';
import {
  approveRefund,
  getAdminRefunds,
  initiateRefund,
  reconcileRefund,
  rejectRefund,
} from './refund.controller.js';
import {
  refundAdminRateLimiter,
} from './refund-rate-limit.middleware.js';

export const adminRefundRouter =
  Router();

adminRefundRouter.use(
  authenticate,
  requireVerifiedEmail,
  requireAdministrator,
  refundAdminRateLimiter,
);

adminRefundRouter.get(
  '/',
  getAdminRefunds,
);

adminRefundRouter.post(
  '/:refundId/approve',
  approveRefund,
);

adminRefundRouter.post(
  '/:refundId/reject',
  rejectRefund,
);

adminRefundRouter.post(
  '/:refundId/initiate',
  initiateRefund,
);

adminRefundRouter.post(
  '/:refundId/reconcile',
  reconcileRefund,
);