import type { Request, RequestHandler } from 'express';

import { AppError } from '../../../common/errors/app-error.js';
import { createAuditRequestContext } from '../../../common/http/request-context.js';
import {
  addEventStaff,
  listEventStaff,
  removeEventStaff,
  updateEventStaffRole,
} from './event-staff.service.js';
import {
  addEventStaffSchema,
  eventStaffEventParamSchema,
  eventStaffItemParamSchema,
  updateEventStaffSchema,
} from './event-staff.validation.js';

function requireAuth(request: Request) {
  if (!request.auth) {
    throw new AppError(401, 'Authentication is required', 'AUTHENTICATION_REQUIRED');
  }

  return request.auth;
}

export const getStaff: RequestHandler = async (request, response) => {
  const auth = requireAuth(request);

  const { eventId } = eventStaffEventParamSchema.parse(request.params);

  const result = await listEventStaff(eventId, auth.userId);

  response.status(200).json({
    success: true,
    data: result,
  });
};

export const addStaff: RequestHandler = async (request, response) => {
  const auth = requireAuth(request);

  const { eventId } = eventStaffEventParamSchema.parse(request.params);

  const input = addEventStaffSchema.parse(request.body);

  const staff = await addEventStaff(
    eventId,
    auth.userId,
    input,

    createAuditRequestContext(request, auth.userId),
  );

  response.status(201).json({
    success: true,

    message: 'Event staff member added successfully',

    data: {
      staff,
    },
  });
};

export const updateStaff: RequestHandler = async (request, response) => {
  const auth = requireAuth(request);

  const { eventId, staffId } = eventStaffItemParamSchema.parse(request.params);

  const input = updateEventStaffSchema.parse(request.body);

  const staff = await updateEventStaffRole(
    eventId,
    staffId,
    auth.userId,
    input.role,

    createAuditRequestContext(request, auth.userId),
  );

  response.status(200).json({
    success: true,

    message: 'Event staff role updated successfully',

    data: {
      staff,
    },
  });
};

export const deleteStaff: RequestHandler = async (request, response) => {
  const auth = requireAuth(request);

  const { eventId, staffId } = eventStaffItemParamSchema.parse(request.params);

  const result = await removeEventStaff(
    eventId,
    staffId,
    auth.userId,

    createAuditRequestContext(request, auth.userId),
  );

  response.status(200).json({
    success: true,

    message: 'Event staff member removed successfully',

    data: result,
  });
};
