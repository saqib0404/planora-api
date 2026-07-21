import {
  EventVisibility,
  ReportTargetType,
  ReviewStatus,
  type Prisma,
} from '../../generated/prisma/client.js';

import { AppError } from '../../common/errors/app-error.js';
import { createActiveReportKey } from './report-key.js';

type ReportDatabase = Pick<Prisma.TransactionClient, 'event' | 'review' | 'user'>;

export interface ResolvedReportTarget {
  targetType: ReportTargetType;

  targetId: string;

  eventId: string | null;

  reviewId: string | null;

  reportedUserId: string | null;

  activeKey: string;

  targetSnapshot: Prisma.InputJsonObject;
}

async function resolveEventTarget(
  database: ReportDatabase,
  reporterId: string,
  eventId: string,
): Promise<ResolvedReportTarget> {
  const event = await database.event.findFirst({
    where: {
      id: eventId,
      deletedAt: null,

      OR: [
        {
          visibility: EventVisibility.PUBLIC,
        },
        {
          organizerId: reporterId,
        },
        {
          staff: {
            some: {
              userId: reporterId,
            },
          },
        },
        {
          registrations: {
            some: {
              userId: reporterId,
            },
          },
        },
        {
          invitations: {
            some: {
              OR: [
                {
                  inviteeId: reporterId,
                },
                {
                  invitee: {
                    id: reporterId,
                  },
                },
              ],
            },
          },
        },
      ],
    },

    select: {
      id: true,
      title: true,
      slug: true,
      summary: true,
      status: true,
      visibility: true,
      moderationStatus: true,
      organizerId: true,
      startAt: true,
      endAt: true,

      organizer: {
        select: {
          email: true,

          profile: {
            select: {
              username: true,
              displayName: true,
            },
          },
        },
      },
    },
  });

  if (!event) {
    throw new AppError(404, 'The event was not found', 'REPORT_TARGET_NOT_FOUND');
  }

  if (event.organizerId === reporterId) {
    throw new AppError(409, 'You cannot report your own event', 'CANNOT_REPORT_OWN_CONTENT');
  }

  return {
    targetType: ReportTargetType.EVENT,

    targetId: event.id,

    eventId: event.id,

    reviewId: null,
    reportedUserId: null,

    activeKey: createActiveReportKey(reporterId, ReportTargetType.EVENT, event.id),

    targetSnapshot: {
      id: event.id,

      title: event.title,

      slug: event.slug,

      summary: event.summary,

      status: event.status,

      visibility: event.visibility,

      moderationStatus: event.moderationStatus,

      organizerId: event.organizerId,

      organizerName: event.organizer.profile?.displayName ?? event.organizer.email,

      startAt: event.startAt.toISOString(),

      endAt: event.endAt.toISOString(),
    },
  };
}

async function resolveReviewTarget(
  database: ReportDatabase,
  reporterId: string,
  reviewId: string,
): Promise<ResolvedReportTarget> {
  const review = await database.review.findFirst({
    where: {
      id: reviewId,

      status: ReviewStatus.PUBLISHED,
    },

    select: {
      id: true,
      userId: true,
      rating: true,
      title: true,
      body: true,
      status: true,
      createdAt: true,

      user: {
        select: {
          email: true,

          profile: {
            select: {
              username: true,
              displayName: true,
            },
          },
        },
      },

      event: {
        select: {
          id: true,
          title: true,
          slug: true,
          visibility: true,
        },
      },
    },
  });

  if (!review) {
    throw new AppError(404, 'The review was not found', 'REPORT_TARGET_NOT_FOUND');
  }

  if (review.userId === reporterId) {
    throw new AppError(409, 'You cannot report your own review', 'CANNOT_REPORT_OWN_CONTENT');
  }

  return {
    targetType: ReportTargetType.REVIEW,

    targetId: review.id,

    eventId: null,

    reviewId: review.id,

    reportedUserId: null,

    activeKey: createActiveReportKey(reporterId, ReportTargetType.REVIEW, review.id),

    targetSnapshot: {
      id: review.id,

      authorId: review.userId,

      authorName: review.user.profile?.displayName ?? review.user.email,

      rating: review.rating,

      title: review.title,

      body: review.body,

      status: review.status,

      eventId: review.event.id,

      eventTitle: review.event.title,

      eventSlug: review.event.slug,

      createdAt: review.createdAt.toISOString(),
    },
  };
}

async function resolveUserTarget(
  database: ReportDatabase,
  reporterId: string,
  reportedUserId: string,
): Promise<ResolvedReportTarget> {
  if (reporterId === reportedUserId) {
    throw new AppError(409, 'You cannot report your own account', 'CANNOT_REPORT_OWN_ACCOUNT');
  }

  const user = await database.user.findFirst({
    where: {
      id: reportedUserId,

      deletedAt: null,
    },

    select: {
      id: true,
      email: true,
      role: true,
      status: true,
      createdAt: true,

      profile: {
        select: {
          username: true,
          displayName: true,
          bio: true,
          avatarUrl: true,
        },
      },
    },
  });

  if (!user) {
    throw new AppError(404, 'The user was not found', 'REPORT_TARGET_NOT_FOUND');
  }

  return {
    targetType: ReportTargetType.USER,

    targetId: user.id,

    eventId: null,
    reviewId: null,

    reportedUserId: user.id,

    activeKey: createActiveReportKey(reporterId, ReportTargetType.USER, user.id),

    targetSnapshot: {
      id: user.id,

      username: user.profile?.username ?? null,

      displayName: user.profile?.displayName ?? null,

      bio: user.profile?.bio ?? null,

      avatarUrl: user.profile?.avatarUrl ?? null,

      role: user.role,

      status: user.status,

      createdAt: user.createdAt.toISOString(),
    },
  };
}

export async function resolveReportTarget(
  database: ReportDatabase,
  reporterId: string,
  targetType: ReportTargetType,
  targetId: string,
): Promise<ResolvedReportTarget> {
  switch (targetType) {
    case ReportTargetType.EVENT:
      return resolveEventTarget(database, reporterId, targetId);

    case ReportTargetType.REVIEW:
      return resolveReviewTarget(database, reporterId, targetId);

    case ReportTargetType.USER:
      return resolveUserTarget(database, reporterId, targetId);
  }
}
