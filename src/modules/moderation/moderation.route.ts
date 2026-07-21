import { Router } from 'express';

import {
  authenticate,
  requireModeratorOrAdministrator,
  requireVerifiedEmail,
} from '../auth/auth.middleware.js';
import {
  claimReport,
  getModerationActions,
  getReport,
  getReports,
  resolveReport,
  restoreEvent,
  restoreUser,
  suspendEvent,
  suspendUser,
} from './moderation.controller.js';
import { moderationOperationRateLimiter } from './moderation-rate-limit.middleware.js';

export const moderationRouter = Router();

moderationRouter.use(
  authenticate,
  requireVerifiedEmail,
  requireModeratorOrAdministrator,
  moderationOperationRateLimiter,
);

moderationRouter.get('/reports', getReports);

moderationRouter.get('/reports/:reportId', getReport);

moderationRouter.post('/reports/:reportId/claim', claimReport);

moderationRouter.post('/reports/:reportId/resolve', resolveReport);

moderationRouter.post('/events/:eventId/suspend', suspendEvent);

moderationRouter.post('/events/:eventId/restore', restoreEvent);

moderationRouter.post('/users/:userId/suspend', suspendUser);

moderationRouter.post('/users/:userId/restore', restoreUser);

moderationRouter.get('/actions', getModerationActions);
