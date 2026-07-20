import { Router } from 'express';

import { authenticate, requireVerifiedEmail } from '../auth/auth.middleware.js';
import { getEventCheckIns, scanTicket } from './check-in.controller.js';
import { checkInScanRateLimiter } from './check-in-rate-limit.middleware.js';

export const eventCheckInRouter = Router();

eventCheckInRouter.post(
  '/:eventId/check-ins/scan',
  checkInScanRateLimiter,
  authenticate,
  requireVerifiedEmail,
  scanTicket,
);

eventCheckInRouter.get('/:eventId/check-ins', authenticate, requireVerifiedEmail, getEventCheckIns);
