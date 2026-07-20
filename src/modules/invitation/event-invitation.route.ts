import { Router } from 'express';

import { authenticate, requireVerifiedEmail } from '../auth/auth.middleware.js';
import {
  createInvitation,
  getEventInvitations,
  resendInvitation,
  revokeInvitation,
} from './invitation.controller.js';

export const eventInvitationRouter = Router();

eventInvitationRouter.get('/:eventId/invitations', authenticate, getEventInvitations);

eventInvitationRouter.post(
  '/:eventId/invitations',
  authenticate,
  requireVerifiedEmail,
  createInvitation,
);

eventInvitationRouter.post(
  '/:eventId/invitations/:invitationId/resend',
  authenticate,
  requireVerifiedEmail,
  resendInvitation,
);

eventInvitationRouter.post(
  '/:eventId/invitations/:invitationId/revoke',
  authenticate,
  requireVerifiedEmail,
  revokeInvitation,
);
