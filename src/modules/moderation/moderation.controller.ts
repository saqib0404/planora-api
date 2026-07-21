import { ModerationActionType, ReportTargetType } from '../../generated/prisma/client.js';

import type { Request, RequestHandler } from 'express';

import { AppError } from '../../common/errors/app-error.js';
import { createAuditRequestContext } from '../../common/http/request-context.js';
import { searchAuditLogs } from '../audit/audit.service.js';
import { executeDirectModerationAction } from './moderation-action.service.js';
import { listModerationActions } from './moderation-history.service.js';
import {
  claimModerationReport,
  createContentReport,
  getModerationReport,
  listModerationReports,
  listMyReports,
  resolveModerationReport,
} from './report.service.js';
import {
  claimReportSchema,
  createReportSchema,
  moderationActionListQuerySchema,
  moderationActionSchema,
  moderationEventParamSchema,
  moderationUserParamSchema,
  reportIdParamSchema,
  reportListQuerySchema,
  resolveReportSchema,
} from './moderation.validation.js';

function requireAuth(request: Request) {
  if (!request.auth) {
    throw new AppError(401, 'Authentication is required', 'AUTHENTICATION_REQUIRED');
  }

  return request.auth;
}

export const submitReport: RequestHandler = async (request, response) => {
  const auth = requireAuth(request);

  const input = createReportSchema.parse(request.body);

  const report = await createContentReport(
    auth.userId,
    input,

    createAuditRequestContext(request, auth.userId),
  );

  response.status(201).json({
    success: true,

    message: 'Report submitted successfully',

    data: {
      report,
    },
  });
};

export const getMyReports: RequestHandler = async (request, response) => {
  const auth = requireAuth(request);

  const query = reportListQuerySchema.parse(request.query);

  const result = await listMyReports(auth.userId, query);

  response.status(200).json({
    success: true,
    data: result,
  });
};

export const getReports: RequestHandler = async (request, response) => {
  const auth = requireAuth(request);

  const query = reportListQuerySchema.parse(request.query);

  const result = await listModerationReports(auth.userId, query);

  response.status(200).json({
    success: true,
    data: result,
  });
};

export const getReport: RequestHandler = async (request, response) => {
  const { reportId } = reportIdParamSchema.parse(request.params);

  const report = await getModerationReport(reportId);

  response.status(200).json({
    success: true,

    data: {
      report,
    },
  });
};

export const claimReport: RequestHandler = async (request, response) => {
  const auth = requireAuth(request);

  const { reportId } = reportIdParamSchema.parse(request.params);

  const input = claimReportSchema.parse(request.body);

  const report = await claimModerationReport(
    reportId,
    auth.userId,
    input.note,

    createAuditRequestContext(request, auth.userId),
  );

  response.status(200).json({
    success: true,

    message: 'Report assigned successfully',

    data: {
      report,
    },
  });
};

export const resolveReport: RequestHandler = async (request, response) => {
  const auth = requireAuth(request);

  const { reportId } = reportIdParamSchema.parse(request.params);

  const input = resolveReportSchema.parse(request.body);

  const report = await resolveModerationReport(
    reportId,

    {
      userId: auth.userId,

      role: auth.role,
    },

    input,

    createAuditRequestContext(request, auth.userId),
  );

  response.status(200).json({
    success: true,

    message:
      input.status === 'RESOLVED'
        ? 'Report resolved successfully'
        : 'Report dismissed successfully',

    data: {
      report,
    },
  });
};

async function performDirectAction(
  request: Request,
  actionType: ModerationActionType,
  target: {
    targetType: ReportTargetType;

    eventId?: string;

    userId?: string;
  },
) {
  const auth = requireAuth(request);

  const input = moderationActionSchema.parse(request.body);

  return executeDirectModerationAction({
    actionType,
    target,

    actor: {
      userId: auth.userId,

      role: auth.role,
    },

    reason: input.reason,

    context: createAuditRequestContext(request, auth.userId),
  });
}

export const suspendEvent: RequestHandler = async (request, response) => {
  const { eventId } = moderationEventParamSchema.parse(request.params);

  const action = await performDirectAction(
    request,

    ModerationActionType.SUSPEND_EVENT,

    {
      targetType: ReportTargetType.EVENT,

      eventId,
    },
  );

  response.status(200).json({
    success: true,
    message: 'Event suspended successfully',

    data: {
      action,
    },
  });
};

export const restoreEvent: RequestHandler = async (request, response) => {
  const { eventId } = moderationEventParamSchema.parse(request.params);

  const action = await performDirectAction(
    request,

    ModerationActionType.RESTORE_EVENT,

    {
      targetType: ReportTargetType.EVENT,

      eventId,
    },
  );

  response.status(200).json({
    success: true,
    message: 'Event restored successfully',

    data: {
      action,
    },
  });
};

export const suspendUser: RequestHandler = async (request, response) => {
  const { userId } = moderationUserParamSchema.parse(request.params);

  const action = await performDirectAction(
    request,

    ModerationActionType.SUSPEND_USER,

    {
      targetType: ReportTargetType.USER,

      userId,
    },
  );

  response.status(200).json({
    success: true,
    message: 'User account suspended successfully',

    data: {
      action,
    },
  });
};

export const restoreUser: RequestHandler = async (request, response) => {
  const { userId } = moderationUserParamSchema.parse(request.params);

  const action = await performDirectAction(
    request,

    ModerationActionType.RESTORE_USER,

    {
      targetType: ReportTargetType.USER,

      userId,
    },
  );

  response.status(200).json({
    success: true,
    message: 'User account restored successfully',

    data: {
      action,
    },
  });
};

export const getModerationActions: RequestHandler = async (request, response) => {
  const query = moderationActionListQuerySchema.parse(request.query);

  const result = await listModerationActions(query);

  response.status(200).json({
    success: true,
    data: result,
  });
};

export const getAuditLogs: RequestHandler = async (request, response) => {
  const query = request.query;

  const result = await searchAuditLogs(query);

  response.status(200).json({
    success: true,
    data: result,
  });
};
