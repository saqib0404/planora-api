import { Router } from 'express';

import { authenticate, requireVerifiedEmail } from '../auth/auth.middleware.js';
import { getMyReports, submitReport } from './moderation.controller.js';
import { reportSubmissionRateLimiter } from './moderation-rate-limit.middleware.js';

export const reportRouter = Router();

reportRouter.post(
  '/',
  reportSubmissionRateLimiter,
  authenticate,
  requireVerifiedEmail,
  submitReport,
);

reportRouter.get('/me', authenticate, requireVerifiedEmail, getMyReports);
