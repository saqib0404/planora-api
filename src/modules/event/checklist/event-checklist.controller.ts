import type { Request, RequestHandler } from 'express';

import { AppError } from '../../../common/errors/app-error.js';
import { createAuditRequestContext } from '../../../common/http/request-context.js';
import {
  createChecklistItem,
  deleteChecklistItem,
  listChecklist,
  reorderChecklist,
  updateChecklistItem,
} from './event-checklist.service.js';
import {
  checklistEventParamSchema,
  checklistItemParamSchema,
  createChecklistItemSchema,
  reorderChecklistSchema,
  updateChecklistItemSchema,
} from './event-checklist.validation.js';

function requireAuth(request: Request) {
  if (!request.auth) {
    throw new AppError(401, 'Authentication is required', 'AUTHENTICATION_REQUIRED');
  }

  return request.auth;
}

export const getChecklist: RequestHandler = async (request, response) => {
  const auth = requireAuth(request);

  const { eventId } = checklistEventParamSchema.parse(request.params);

  const checklist = await listChecklist(eventId, auth.userId);

  response.status(200).json({
    success: true,

    data: {
      checklist,
    },
  });
};

export const createItem: RequestHandler = async (request, response) => {
  const auth = requireAuth(request);

  const { eventId } = checklistEventParamSchema.parse(request.params);

  const input = createChecklistItemSchema.parse(request.body);

  const item = await createChecklistItem(
    eventId,
    auth.userId,
    input,

    createAuditRequestContext(request, auth.userId),
  );

  response.status(201).json({
    success: true,

    message: 'Checklist item created successfully',

    data: {
      item,
    },
  });
};

export const updateItem: RequestHandler = async (request, response) => {
  const auth = requireAuth(request);

  const { eventId, itemId } = checklistItemParamSchema.parse(request.params);

  const input = updateChecklistItemSchema.parse(request.body);

  const item = await updateChecklistItem(
    eventId,
    itemId,
    auth.userId,
    input,

    createAuditRequestContext(request, auth.userId),
  );

  response.status(200).json({
    success: true,

    message: 'Checklist item updated successfully',

    data: {
      item,
    },
  });
};

export const reorderItems: RequestHandler = async (request, response) => {
  const auth = requireAuth(request);

  const { eventId } = checklistEventParamSchema.parse(request.params);

  const input = reorderChecklistSchema.parse(request.body);

  const checklist = await reorderChecklist(
    eventId,
    auth.userId,
    input,

    createAuditRequestContext(request, auth.userId),
  );

  response.status(200).json({
    success: true,

    message: 'Checklist reordered successfully',

    data: {
      checklist,
    },
  });
};

export const removeItem: RequestHandler = async (request, response) => {
  const auth = requireAuth(request);

  const { eventId, itemId } = checklistItemParamSchema.parse(request.params);

  const result = await deleteChecklistItem(
    eventId,
    itemId,
    auth.userId,

    createAuditRequestContext(request, auth.userId),
  );

  response.status(200).json({
    success: true,

    message: 'Checklist item removed successfully',

    data: result,
  });
};
