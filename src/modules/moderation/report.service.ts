import {
  ModerationActionType,
  NotificationType,
  Prisma,
  ReportStatus,
  ReportTargetType,
} from '../../generated/prisma/client.js';

import { AppError } from '../../common/errors/app-error.js';
import type { AuditRequestContext } from '../../common/http/request-context.js';
import { createPaginationMetadata } from '../../common/pagination/pagination.js';
import { prisma } from '../../lib/prisma.js';
import { createInAppNotification } from '../notification/notification.service.js';
import {
  applyModerationActionInTransaction,
  type ModerationActor,
  type ModerationTarget,
} from './moderation-action.service.js';
import { myReportSelect, reportResponseSelect } from './moderation.select.js';
import { resolveReportTarget } from './report-target.service.js';
import type {
  CreateReportInput,
  ReportListQuery,
  ResolveReportInput,
} from './moderation.validation.js';

function createAuditFields(context: AuditRequestContext) {
  return {
    actorId: context.actorId,

    ...(context.requestId
      ? {
          requestId: context.requestId,
        }
      : {}),

    ...(context.ipAddress
      ? {
          ipAddress: context.ipAddress,
        }
      : {}),

    ...(context.userAgent
      ? {
          userAgent: context.userAgent,
        }
      : {}),
  };
}

function createModerationTarget(report: {
  targetType: ReportTargetType;

  eventId: string | null;

  reviewId: string | null;

  reportedUserId: string | null;
}): ModerationTarget {
  switch (report.targetType) {
    case ReportTargetType.EVENT:
      return {
        targetType: report.targetType,

        ...(report.eventId
          ? {
              eventId: report.eventId,
            }
          : {}),
      };

    case ReportTargetType.REVIEW:
      return {
        targetType: report.targetType,

        ...(report.reviewId
          ? {
              reviewId: report.reviewId,
            }
          : {}),
      };

    case ReportTargetType.USER:
      return {
        targetType: report.targetType,

        ...(report.reportedUserId
          ? {
              userId: report.reportedUserId,
            }
          : {}),
      };
  }
}

function assertActionMatchesTarget(
  targetType: ReportTargetType,
  action: ModerationActionType,
): void {
  if (action === ModerationActionType.NO_ACTION) {
    return;
  }

  const validActions: Record<ReportTargetType, ModerationActionType[]> = {
    EVENT: [ModerationActionType.SUSPEND_EVENT, ModerationActionType.RESTORE_EVENT],

    REVIEW: [
      ModerationActionType.HIDE_REVIEW,

      ModerationActionType.RESTORE_REVIEW,

      ModerationActionType.REMOVE_REVIEW,
    ],

    USER: [ModerationActionType.SUSPEND_USER, ModerationActionType.RESTORE_USER],
  };

  if (!validActions[targetType].includes(action)) {
    throw new AppError(
      422,
      'The selected action does not match the report target',
      'REPORT_ACTION_TARGET_MISMATCH',
    );
  }
}

export async function createContentReport(
  reporterId: string,
  input: CreateReportInput,
  context: AuditRequestContext,
) {
  try {
    return await prisma.$transaction(async (transaction) => {
      const target = await resolveReportTarget(
        transaction,
        reporterId,
        input.targetType,
        input.targetId,
      );

      const report = await transaction.contentReport.create({
        data: {
          reporterId,

          targetType: target.targetType,

          eventId: target.eventId,

          reviewId: target.reviewId,

          reportedUserId: target.reportedUserId,

          reasonCategory: input.reasonCategory,

          description: input.description,

          activeKey: target.activeKey,

          targetSnapshot: target.targetSnapshot,
        },

        select: myReportSelect,
      });

      await transaction.auditLog.create({
        data: {
          ...createAuditFields(context),

          action: 'CONTENT_REPORT_CREATED',

          entityType: 'ContentReport',

          entityId: report.id,

          metadata: {
            targetType: target.targetType,

            targetId: target.targetId,

            reasonCategory: input.reasonCategory,
          },
        },
      });

      return report;
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new AppError(
        409,
        'You already have an unresolved report for this target',
        'ACTIVE_REPORT_ALREADY_EXISTS',
      );
    }

    throw error;
  }
}

export async function listMyReports(reporterId: string, input: ReportListQuery) {
  const where: Prisma.ContentReportWhereInput = {
    reporterId,

    ...(input.status
      ? {
          status: input.status,
        }
      : {}),

    ...(input.targetType
      ? {
          targetType: input.targetType,
        }
      : {}),

    ...(input.reasonCategory
      ? {
          reasonCategory: input.reasonCategory,
        }
      : {}),
  };

  const skip = (input.page - 1) * input.limit;

  const [reports, totalItems] = await prisma.$transaction([
    prisma.contentReport.findMany({
      where,
      skip,
      take: input.limit,

      orderBy: {
        createdAt: input.sortOrder,
      },

      select: myReportSelect,
    }),

    prisma.contentReport.count({
      where,
    }),
  ]);

  return {
    reports,

    pagination: createPaginationMetadata(input.page, input.limit, totalItems),
  };
}

export async function listModerationReports(moderatorId: string, input: ReportListQuery) {
  const where: Prisma.ContentReportWhereInput = {
    ...(input.status
      ? {
          status: input.status,
        }
      : {}),

    ...(input.targetType
      ? {
          targetType: input.targetType,
        }
      : {}),

    ...(input.reasonCategory
      ? {
          reasonCategory: input.reasonCategory,
        }
      : {}),

    ...(input.assignedToMe === true
      ? {
          assignedToId: moderatorId,
        }
      : {}),

    ...(input.assignedToMe === false
      ? {
          OR: [
            {
              assignedToId: null,
            },
            {
              assignedToId: {
                not: moderatorId,
              },
            },
          ],
        }
      : {}),

    ...(input.q
      ? {
          OR: [
            {
              description: {
                contains: input.q,

                mode: 'insensitive',
              },
            },
            {
              reporter: {
                email: {
                  contains: input.q,

                  mode: 'insensitive',
                },
              },
            },
          ],
        }
      : {}),
  };

  const skip = (input.page - 1) * input.limit;

  const [reports, totalItems, statusGroups, targetGroups] = await prisma.$transaction([
    prisma.contentReport.findMany({
      where,
      skip,
      take: input.limit,

      orderBy: [
        {
          status: 'asc',
        },
        {
          createdAt: input.sortOrder,
        },
      ],

      select: reportResponseSelect,
    }),

    prisma.contentReport.count({
      where,
    }),

    prisma.contentReport.groupBy({
      by: ['status'],

      _count: {
        _all: true,
      },
    }),

    prisma.contentReport.groupBy({
      by: ['targetType'],

      _count: {
        _all: true,
      },
    }),
  ]);

  return {
    reports,

    statusCounts: Object.fromEntries(
      statusGroups.map((group) => [group.status, group._count._all]),
    ),

    targetCounts: Object.fromEntries(
      targetGroups.map((group) => [group.targetType, group._count._all]),
    ),

    pagination: createPaginationMetadata(input.page, input.limit, totalItems),
  };
}

export async function getModerationReport(reportId: string) {
  const report = await prisma.contentReport.findUnique({
    where: {
      id: reportId,
    },

    select: reportResponseSelect,
  });

  if (!report) {
    throw new AppError(404, 'The report was not found', 'REPORT_NOT_FOUND');
  }

  return report;
}

export async function claimModerationReport(
  reportId: string,
  moderatorId: string,
  note: string | undefined,
  context: AuditRequestContext,
) {
  return prisma.$transaction(async (transaction) => {
    const report = await transaction.contentReport.findUnique({
      where: {
        id: reportId,
      },
    });

    if (!report) {
      throw new AppError(404, 'The report was not found', 'REPORT_NOT_FOUND');
    }

    if (report.status === ReportStatus.RESOLVED || report.status === ReportStatus.DISMISSED) {
      throw new AppError(409, 'A closed report cannot be claimed', 'REPORT_ALREADY_CLOSED');
    }

    if (report.assignedToId && report.assignedToId !== moderatorId) {
      throw new AppError(
        409,
        'The report is already assigned to another moderator',
        'REPORT_ASSIGNED_TO_ANOTHER_MODERATOR',
      );
    }

    const updated = await transaction.contentReport.update({
      where: {
        id: report.id,
      },

      data: {
        status: ReportStatus.IN_REVIEW,

        assignedToId: moderatorId,

        assignedAt: report.assignedAt ?? new Date(),
      },

      select: reportResponseSelect,
    });

    await transaction.auditLog.create({
      data: {
        ...createAuditFields(context),

        action: 'MODERATION_REPORT_CLAIMED',

        entityType: 'ContentReport',

        entityId: report.id,

        metadata: {
          note: note ?? null,
        },
      },
    });

    return updated;
  });
}

export async function resolveModerationReport(
  reportId: string,
  actor: ModerationActor,
  input: ResolveReportInput,
  context: AuditRequestContext,
) {
  return prisma.$transaction(
    async (transaction) => {
      const locked = await transaction.$queryRaw<
        Array<{
          id: string;
        }>
      >`
          SELECT "id"
          FROM "content_reports"
          WHERE "id" = CAST(${reportId} AS uuid)
          FOR UPDATE
        `;

      if (locked.length === 0) {
        throw new AppError(404, 'The report was not found', 'REPORT_NOT_FOUND');
      }

      const report = await transaction.contentReport.findUniqueOrThrow({
        where: {
          id: reportId,
        },
      });

      if (report.status === ReportStatus.RESOLVED || report.status === ReportStatus.DISMISSED) {
        throw new AppError(409, 'The report has already been closed', 'REPORT_ALREADY_CLOSED');
      }

      if (report.assignedToId && report.assignedToId !== actor.userId) {
        throw new AppError(
          409,
          'The report is assigned to another moderator',
          'REPORT_ASSIGNED_TO_ANOTHER_MODERATOR',
        );
      }

      assertActionMatchesTarget(report.targetType, input.action);

      let moderationAction = null;

      if (input.action !== ModerationActionType.NO_ACTION) {
        moderationAction = await applyModerationActionInTransaction(transaction, {
          actionType: input.action,

          target: createModerationTarget(report),

          actor,
          reason: input.note,

          reportId: report.id,

          context,
        });
      }

      const now = new Date();

      const updated = await transaction.contentReport.update({
        where: {
          id: report.id,
        },

        data: {
          status: input.status,

          assignedToId: report.assignedToId ?? actor.userId,

          assignedAt: report.assignedAt ?? now,

          resolvedById: actor.userId,

          resolutionAction: input.action,

          resolutionNote: input.note,

          resolvedAt: now,

          activeKey: null,
        },

        select: reportResponseSelect,
      });

      await createInAppNotification(transaction, {
        userId: report.reporterId,

        type: NotificationType.SYSTEM,

        title:
          input.status === ReportStatus.RESOLVED
            ? 'Your report was resolved'
            : 'Your report was reviewed',

        body:
          input.status === ReportStatus.RESOLVED
            ? 'The Planora moderation team completed an action based on your report.'
            : 'The Planora moderation team reviewed your report and closed it without further action.',

        data: {
          reportId: report.id,

          status: input.status,

          action: input.action,
        },
      });

      await transaction.auditLog.create({
        data: {
          ...createAuditFields(context),

          action:
            input.status === ReportStatus.RESOLVED
              ? 'MODERATION_REPORT_RESOLVED'
              : 'MODERATION_REPORT_DISMISSED',

          entityType: 'ContentReport',

          entityId: report.id,

          metadata: {
            targetType: report.targetType,

            action: input.action,

            moderationActionId: moderationAction?.id ?? null,

            note: input.note,
          },
        },
      });

      return updated;
    },
    {
      maxWait: 5000,
      timeout: 15000,
    },
  );
}
