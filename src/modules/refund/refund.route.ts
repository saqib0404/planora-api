import {
  Router,
} from 'express';

import {
  authenticate,
  requireVerifiedEmail,
} from '../auth/auth.middleware.js';
import {
  getRefund,
} from './refund.controller.js';

export const refundRouter =
  Router();

refundRouter.get(
  '/:refundId',
  authenticate,
  requireVerifiedEmail,
  getRefund,
);