import { Router } from 'express';

import {
  authenticate,
  requireAdministrator,
  requireVerifiedEmail,
} from '../auth/auth.middleware.js';
import { getAuditLogs } from '../moderation/moderation.controller.js';

export const adminAuditRouter = Router();

adminAuditRouter.use(authenticate, requireVerifiedEmail, requireAdministrator);

adminAuditRouter.get('/', getAuditLogs);
