import type { Request, RequestHandler } from 'express';

import { AppError } from '../../common/errors/app-error.js';
import { createAuditRequestContext } from '../../common/http/request-context.js';
import {
  acceptEventInvitation,
  createEventInvitation,
  declineEventInvitation,
  inspectInvitation,
  listEventInvitations,
  listMyInvitations,
  resendEventInvitation,
  revokeEventInvitation,
} from './invitation.service.js';
import {
  acceptInvitationSchema,
  createInvitationSchema,
  declineInvitationSchema,
  eventInvitationQuerySchema,
  inspectInvitationSchema,
  invitationEventParamSchema,
  invitationItemParamSchema,
  myInvitationQuerySchema,
  revokeInvitationSchema,
} from './invitation.validation.js';

function requireAuth(request: Request) {
  if (!request.auth) {
    throw new AppError(401, 'Authentication is required', 'AUTHENTICATION_REQUIRED');
  }

  return request.auth;
}

export const createInvitation: RequestHandler = async (request, response) => {
  const auth = requireAuth(request);

  const { eventId } = invitationEventParamSchema.parse(request.params);

  const input = createInvitationSchema.parse(request.body);

  const result = await createEventInvitation(
    eventId,
    auth.userId,
    input.email,

    createAuditRequestContext(request, auth.userId),
  );

  response.status(201).json({
    success: true,

    message: result.emailSent
      ? 'Invitation created and sent successfully'
      : 'Invitation created, but email delivery was unsuccessful',

    data: result,
  });
};

export const resendInvitation: RequestHandler = async (request, response) => {
  const auth = requireAuth(request);

  const { eventId, invitationId } = invitationItemParamSchema.parse(request.params);

  const result = await resendEventInvitation(
    eventId,
    invitationId,
    auth.userId,

    createAuditRequestContext(request, auth.userId),
  );

  response.status(200).json({
    success: true,

    message: result.emailSent
      ? 'Invitation resent successfully'
      : 'Invitation was renewed, but email delivery was unsuccessful',

    data: result,
  });
};

export const revokeInvitation: RequestHandler = async (request, response) => {
  const auth = requireAuth(request);

  const { eventId, invitationId } = invitationItemParamSchema.parse(request.params);

  const input = revokeInvitationSchema.parse(request.body);

  const result = await revokeEventInvitation(
    eventId,
    invitationId,
    auth.userId,
    input.reason,

    createAuditRequestContext(request, auth.userId),
  );

  response.status(200).json({
    success: true,

    message: result.alreadyRevoked
      ? 'The invitation was already revoked'
      : 'Invitation revoked successfully',

    data: result,
  });
};

export const getEventInvitations: RequestHandler = async (request, response) => {
  const auth = requireAuth(request);

  const { eventId } = invitationEventParamSchema.parse(request.params);

  const query = eventInvitationQuerySchema.parse(request.query);

  const result = await listEventInvitations(eventId, auth.userId, query);

  response.status(200).json({
    success: true,
    data: result,
  });
};

export const inspectInvitationToken: RequestHandler = async (request, response) => {
  const input = inspectInvitationSchema.parse(request.body);

  const invitation = await inspectInvitation(input.token);

  response.status(200).json({
    success: true,

    data: {
      invitation,
    },
  });
};

export const acceptInvitation: RequestHandler = async (request, response) => {
  const auth = requireAuth(request);

  const input = acceptInvitationSchema.parse(request.body);

  const result = await acceptEventInvitation(
    input.token,
    auth.userId,

    createAuditRequestContext(request, auth.userId),
  );

  response.status(200).json({
    success: true,

    message:
      result.registration.status === 'PENDING_PAYMENT'
        ? 'Invitation accepted. Complete payment before the reservation expires.'
        : result.registration.status === 'PENDING_APPROVAL'
          ? 'Invitation accepted and submitted for organizer approval.'
          : result.registration.status === 'WAITLISTED'
            ? 'Invitation accepted and added to the waitlist.'
            : 'Invitation accepted and registration confirmed.',

    data: result,
  });
};

export const declineInvitation: RequestHandler = async (request, response) => {
  const auth = requireAuth(request);

  const input = declineInvitationSchema.parse(request.body);

  const invitation = await declineEventInvitation(
    input.token,
    auth.userId,

    createAuditRequestContext(request, auth.userId),
  );

  response.status(200).json({
    success: true,
    message: 'Invitation declined successfully',

    data: {
      invitation,
    },
  });
};

export const getMyInvitations: RequestHandler = async (request, response) => {
  const auth = requireAuth(request);

  const query = myInvitationQuerySchema.parse(request.query);

  const result = await listMyInvitations(auth.userId, query);

  response.status(200).json({
    success: true,
    data: result,
  });
};
