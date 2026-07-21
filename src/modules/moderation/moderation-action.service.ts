import {
  EventModerationStatus,
  ModerationActionType,
  NotificationType,
  ReportTargetType,
  ReviewStatus,
  UserRole,
  UserStatus,
  type Prisma,
} from '../../generated/prisma/client.js';

import { AppError } from '../../common/errors/app-error.js';
import type { AuditRequestContext } from '../../common/http/request-context.js';
import { prisma } from '../../lib/prisma.js';
import { revokeAllUserSessionsInTransaction } from '../auth/session.service.js';
import { createInAppNotification } from '../notification/notification.service.js';
import {
  lockEventForReviewUpdate,
  recalculateEventReviewAggregate,
} from '../review/review-aggregate.service.js';
import { moderationActionSelect } from './moderation.select.js';

export interface ModerationActor {
  userId: string;
  role: UserRole;
}

export interface ModerationTarget {
  targetType: ReportTargetType;

  eventId?: string;

  reviewId?: string;

  userId?: string;
}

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

function assertUserModerationAuthority(
  actor: ModerationActor,
  target: {
    id: string;
    role: UserRole;
  },
): void {
  if (actor.userId === target.id) {
    throw new AppError(
      409,
      'You cannot apply this moderation action to your own account',
      'CANNOT_MODERATE_SELF',
    );
  }

  if (target.role === UserRole.ADMIN) {
    throw new AppError(
      403,
      'Administrator accounts cannot be suspended through this endpoint',
      'ADMIN_ACCOUNT_PROTECTED',
    );
  }

  if (actor.role === UserRole.MODERATOR && target.role !== UserRole.USER) {
    throw new AppError(
      403,
      'Moderators can apply account restrictions only to standard user accounts',
      'MODERATION_ROLE_HIERARCHY_VIOLATION',
    );
  }
}

async function applyReviewAction(
  transaction: Prisma.TransactionClient,
  actionType: ModerationActionType,
  reviewId: string,
  actor: ModerationActor,
  reason: string,
) {
  const reference = await transaction.review.findUnique({
    where: {
      id: reviewId,
    },

    select: {
      eventId: true,
    },
  });

  if (!reference) {
    throw new AppError(404, 'The review was not found', 'REVIEW_NOT_FOUND');
  }

  await lockEventForReviewUpdate(transaction, reference.eventId);

  const review = await transaction.review.findUnique({
    where: {
      id: reviewId,
    },

    include: {
      event: {
        select: {
          id: true,
          title: true,
        },
      },
    },
  });

  if (!review) {
    throw new AppError(404, 'The review was not found', 'REVIEW_NOT_FOUND');
  }

  let nextStatus: ReviewStatus;

  switch (actionType) {
    case ModerationActionType.HIDE_REVIEW:
      if (review.status !== ReviewStatus.PUBLISHED) {
        throw new AppError(409, 'Only a published review can be hidden', 'REVIEW_CANNOT_BE_HIDDEN');
      }

      nextStatus = ReviewStatus.HIDDEN;
      break;

    case ModerationActionType.RESTORE_REVIEW:
      if (review.status !== ReviewStatus.HIDDEN) {
        throw new AppError(
          409,
          'Only a hidden review can be restored',
          'REVIEW_CANNOT_BE_RESTORED',
        );
      }

      nextStatus = ReviewStatus.PUBLISHED;
      break;

    case ModerationActionType.REMOVE_REVIEW:
      if (review.status === ReviewStatus.REMOVED) {
        throw new AppError(409, 'The review has already been removed', 'REVIEW_ALREADY_REMOVED');
      }

      nextStatus = ReviewStatus.REMOVED;
      break;

    default:
      throw new AppError(
        422,
        'The moderation action does not apply to a review',
        'INVALID_REVIEW_MODERATION_ACTION',
      );
  }

  const now = new Date();

  await transaction.review.update({
    where: {
      id: review.id,
    },

    data:
      nextStatus === ReviewStatus.PUBLISHED
        ? {
            status: nextStatus,

            moderatedById: null,

            moderationReason: null,

            moderatedAt: null,
          }
        : {
            status: nextStatus,

            moderatedById: actor.userId,

            moderationReason: reason,

            moderatedAt: now,
          },
  });

  const aggregate = await recalculateEventReviewAggregate(transaction, review.eventId);

  await createInAppNotification(transaction, {
    userId: review.userId,

    type: NotificationType.SYSTEM,

    title:
      nextStatus === ReviewStatus.PUBLISHED
        ? 'Your review was restored'
        : nextStatus === ReviewStatus.HIDDEN
          ? 'Your review was hidden'
          : 'Your review was removed',

    body:
      nextStatus === ReviewStatus.PUBLISHED
        ? `Your review for ${review.event.title} is visible again.`
        : `A moderation action was applied to your review for ${review.event.title}.`,

    data: {
      reviewId: review.id,

      eventId: review.eventId,

      status: nextStatus,
    },
  });

  return {
    targetType: ReportTargetType.REVIEW,

    reviewId: review.id,

    metadata: {
      eventId: review.eventId,

      previousStatus: review.status,

      newStatus: nextStatus,

      aggregate,
    },
  };
}

async function applyEventAction(
  transaction: Prisma.TransactionClient,
  actionType: ModerationActionType,
  eventId: string,
  actor: ModerationActor,
  reason: string,
) {
  const event = await transaction.event.findFirst({
    where: {
      id: eventId,
      deletedAt: null,
    },

    select: {
      id: true,
      title: true,
      organizerId: true,
      moderationStatus: true,
    },
  });

  if (!event) {
    throw new AppError(404, 'The event was not found', 'EVENT_NOT_FOUND');
  }

  const now = new Date();

  if (actionType === ModerationActionType.SUSPEND_EVENT) {
    if (event.moderationStatus === EventModerationStatus.SUSPENDED) {
      throw new AppError(409, 'The event is already suspended', 'EVENT_ALREADY_SUSPENDED');
    }

    await transaction.event.update({
      where: {
        id: event.id,
      },

      data: {
        moderationStatus: EventModerationStatus.SUSPENDED,

        suspendedAt: now,

        suspendedById: actor.userId,

        suspensionReason: reason,

        isFeatured: false,
      },
    });

    await createInAppNotification(transaction, {
      userId: event.organizerId,

      type: NotificationType.SYSTEM,

      title: 'Event suspended',

      body: `${event.title} was temporarily suspended by the Planora moderation team.`,

      data: {
        eventId: event.id,

        moderationStatus: EventModerationStatus.SUSPENDED,
      },
    });

    return {
      targetType: ReportTargetType.EVENT,

      eventId: event.id,

      metadata: {
        previousStatus: event.moderationStatus,

        newStatus: EventModerationStatus.SUSPENDED,
      },
    };
  }

  if (actionType === ModerationActionType.RESTORE_EVENT) {
    if (event.moderationStatus !== EventModerationStatus.SUSPENDED) {
      throw new AppError(409, 'Only a suspended event can be restored', 'EVENT_NOT_SUSPENDED');
    }

    await transaction.event.update({
      where: {
        id: event.id,
      },

      data: {
        moderationStatus: EventModerationStatus.ACTIVE,

        suspendedAt: null,
        suspendedById: null,
        suspensionReason: null,
      },
    });

    await createInAppNotification(transaction, {
      userId: event.organizerId,

      type: NotificationType.SYSTEM,

      title: 'Event restored',

      body: `${event.title} is available again.`,

      data: {
        eventId: event.id,

        moderationStatus: EventModerationStatus.ACTIVE,
      },
    });

    return {
      targetType: ReportTargetType.EVENT,

      eventId: event.id,

      metadata: {
        previousStatus: event.moderationStatus,

        newStatus: EventModerationStatus.ACTIVE,
      },
    };
  }

  throw new AppError(
    422,
    'The moderation action does not apply to an event',
    'INVALID_EVENT_MODERATION_ACTION',
  );
}

async function applyUserAction(
  transaction: Prisma.TransactionClient,
  actionType: ModerationActionType,
  userId: string,
  actor: ModerationActor,
  reason: string,
) {
  const user = await transaction.user.findUnique({
    where: {
      id: userId,
    },

    select: {
      id: true,
      email: true,
      role: true,
      status: true,
      deletedAt: true,

      profile: {
        select: {
          displayName: true,
        },
      },
    },
  });

  if (!user || user.deletedAt) {
    throw new AppError(404, 'The user was not found', 'USER_NOT_FOUND');
  }

  assertUserModerationAuthority(actor, user);

  const now = new Date();

  if (actionType === ModerationActionType.SUSPEND_USER) {
    if (user.status === UserStatus.SUSPENDED) {
      throw new AppError(409, 'The user account is already suspended', 'USER_ALREADY_SUSPENDED');
    }

    if (user.status !== UserStatus.ACTIVE) {
      throw new AppError(409, 'Only an active account can be suspended', 'USER_NOT_ACTIVE');
    }

    await transaction.user.update({
      where: {
        id: user.id,
      },

      data: {
        status: UserStatus.SUSPENDED,

        suspendedAt: now,

        suspendedById: actor.userId,

        suspensionReason: reason,
      },
    });

    const revokedSessions = await revokeAllUserSessionsInTransaction(
      transaction,
      user.id,
      'ACCOUNT_SUSPENDED',
    );

    await createInAppNotification(transaction, {
      userId: user.id,

      type: NotificationType.SYSTEM,

      title: 'Account suspended',

      body: 'Your Planora account was temporarily suspended following a moderation decision.',

      data: {
        status: UserStatus.SUSPENDED,
      },
    });

    return {
      targetType: ReportTargetType.USER,

      userId: user.id,

      metadata: {
        previousStatus: user.status,

        newStatus: UserStatus.SUSPENDED,

        revokedSessions,
      },
    };
  }

  if (actionType === ModerationActionType.RESTORE_USER) {
    if (user.status !== UserStatus.SUSPENDED) {
      throw new AppError(409, 'Only a suspended account can be restored', 'USER_NOT_SUSPENDED');
    }

    await transaction.user.update({
      where: {
        id: user.id,
      },

      data: {
        status: UserStatus.ACTIVE,

        suspendedAt: null,

        suspendedById: null,

        suspensionReason: null,
      },
    });

    await createInAppNotification(transaction, {
      userId: user.id,

      type: NotificationType.SYSTEM,

      title: 'Account restored',

      body: 'Your Planora account has been restored. You may sign in again.',

      data: {
        status: UserStatus.ACTIVE,
      },
    });

    return {
      targetType: ReportTargetType.USER,

      userId: user.id,

      metadata: {
        previousStatus: user.status,

        newStatus: UserStatus.ACTIVE,
      },
    };
  }

  throw new AppError(
    422,
    'The moderation action does not apply to a user',
    'INVALID_USER_MODERATION_ACTION',
  );
}

export async function applyModerationActionInTransaction(
  transaction: Prisma.TransactionClient,
  input: {
    actionType: ModerationActionType;

    target: ModerationTarget;

    actor: ModerationActor;

    reason: string;

    reportId?: string | null;

    context: AuditRequestContext;
  },
) {
  if (input.actionType === ModerationActionType.NO_ACTION) {
    throw new AppError(
      422,
      'NO_ACTION cannot create a moderation action record',
      'INVALID_MODERATION_ACTION',
    );
  }

  let result: {
    targetType: ReportTargetType;

    eventId?: string;

    reviewId?: string;

    userId?: string;

    metadata: Prisma.InputJsonValue;
  };

  switch (input.target.targetType) {
    case ReportTargetType.EVENT:
      if (!input.target.eventId) {
        throw new AppError(422, 'An event target ID is required', 'MODERATION_TARGET_REQUIRED');
      }

      result = await applyEventAction(
        transaction,
        input.actionType,
        input.target.eventId,
        input.actor,
        input.reason,
      );
      break;

    case ReportTargetType.REVIEW:
      if (!input.target.reviewId) {
        throw new AppError(422, 'A review target ID is required', 'MODERATION_TARGET_REQUIRED');
      }

      result = await applyReviewAction(
        transaction,
        input.actionType,
        input.target.reviewId,
        input.actor,
        input.reason,
      );
      break;

    case ReportTargetType.USER:
      if (!input.target.userId) {
        throw new AppError(422, 'A user target ID is required', 'MODERATION_TARGET_REQUIRED');
      }

      result = await applyUserAction(
        transaction,
        input.actionType,
        input.target.userId,
        input.actor,
        input.reason,
      );
      break;
  }

  const action = await transaction.moderationAction.create({
    data: {
      reportId: input.reportId ?? null,

      moderatorId: input.actor.userId,

      actionType: input.actionType,

      targetType: result.targetType,

      eventId: result.eventId ?? null,

      reviewId: result.reviewId ?? null,

      targetUserId: result.userId ?? null,

      reason: input.reason,

      metadata: result.metadata,
    },

    select: moderationActionSelect,
  });

  const resultMetadata =
    typeof result.metadata === 'object' &&
    result.metadata !== null &&
    !Array.isArray(result.metadata)
      ? result.metadata
      : {};

  await transaction.auditLog.create({
    data: {
      ...createAuditFields(input.context),

      action: `MODERATION_${input.actionType}`,

      entityType: result.targetType,

      entityId: result.eventId ?? result.reviewId ?? result.userId ?? '',

      metadata: {
        reportId: input.reportId ?? null,

        reason: input.reason,

        ...resultMetadata,
      },
    },
  });

  return action;
}

export async function executeDirectModerationAction(input: {
  actionType: ModerationActionType;

  target: ModerationTarget;

  actor: ModerationActor;

  reason: string;

  context: AuditRequestContext;
}) {
  return prisma.$transaction(
    (transaction) =>
      applyModerationActionInTransaction(transaction, {
        ...input,
        reportId: null,
      }),
    {
      maxWait: 5000,
      timeout: 15000,
    },
  );
}
