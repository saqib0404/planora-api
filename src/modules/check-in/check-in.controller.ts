import type { Request, RequestHandler } from 'express';

import { AppError } from '../../common/errors/app-error.js';
import { createAuditRequestContext } from '../../common/http/request-context.js';
import { listEventCheckIns, scanEventTicket } from './check-in.service.js';
import {
  checkInEventParamSchema,
  checkInListQuerySchema,
  scanTicketSchema,
} from './check-in.validation.js';

function requireAuth(request: Request) {
  if (!request.auth) {
    throw new AppError(401, 'Authentication is required', 'AUTHENTICATION_REQUIRED');
  }

  return request.auth;
}

export const scanTicket: RequestHandler = async (request, response) => {
  const auth = requireAuth(request);

  const { eventId } = checkInEventParamSchema.parse(request.params);

  const input = scanTicketSchema.parse(request.body);

  const result = await scanEventTicket(
    eventId,
    input.payload,

    {
      userId: auth.userId,

      role: auth.role,
    },

    createAuditRequestContext(request, auth.userId),
  );

  response.status(result.duplicate ? 200 : 201).json({
    success: true,

    message: result.duplicate
      ? 'The attendee was already checked in'
      : 'Ticket checked in successfully',

    data: result,
  });
};

export const getEventCheckIns: RequestHandler = async (request, response) => {
  const auth = requireAuth(request);

  const { eventId } = checkInEventParamSchema.parse(request.params);

  const query = checkInListQuerySchema.parse(request.query);

  const result = await listEventCheckIns(
    eventId,

    {
      userId: auth.userId,

      role: auth.role,
    },

    query,
  );

  response.status(200).json({
    success: true,
    data: result,
  });
};
