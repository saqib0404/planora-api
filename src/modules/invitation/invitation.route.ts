import { Router } from 'express';

import { authenticate, requireVerifiedEmail } from '../auth/auth.middleware.js';
import {
  acceptInvitation,
  declineInvitation,
  inspectInvitationToken,
} from './invitation.controller.js';
import { invitationResponseRateLimiter } from './invitation-rate-limit.middleware.js';

export const invitationRouter = Router();

invitationRouter.post('/inspect', invitationResponseRateLimiter, inspectInvitationToken);

invitationRouter.post(
  '/accept',
  invitationResponseRateLimiter,
  authenticate,
  requireVerifiedEmail,
  acceptInvitation,
);

invitationRouter.post(
  '/decline',
  invitationResponseRateLimiter,
  authenticate,
  requireVerifiedEmail,
  declineInvitation,
);
