import type { Request, RequestHandler } from 'express';

import { AppError } from '../../common/errors/app-error.js';
import { getAccessibleTicket, listMyTickets } from './ticket.service.js';
import { ticketIdParamSchema, ticketListQuerySchema } from './ticket.validation.js';

function requireAuth(request: Request) {
  if (!request.auth) {
    throw new AppError(401, 'Authentication is required', 'AUTHENTICATION_REQUIRED');
  }

  return request.auth;
}

export const getCurrentUserTickets: RequestHandler = async (request, response) => {
  const auth = requireAuth(request);

  const query = ticketListQuerySchema.parse(request.query);

  const result = await listMyTickets(auth.userId, query);

  response.status(200).json({
    success: true,
    data: result,
  });
};

export const getTicket: RequestHandler = async (request, response) => {
  const auth = requireAuth(request);

  const { ticketId } = ticketIdParamSchema.parse(request.params);

  const result = await getAccessibleTicket(ticketId, auth.userId, auth.role);

  response.status(200).json({
    success: true,
    data: result,
  });
};
