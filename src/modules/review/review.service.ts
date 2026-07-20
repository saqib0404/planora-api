import {
  EventVisibility,
  NotificationType,
  Prisma,
  ReviewStatus,
} from '../../generated/prisma/client.js';

import { AppError } from '../../common/errors/app-error.js';
import type { AuditRequestContext } from '../../common/http/request-context.js';
import { createPaginationMetadata } from '../../common/pagination/pagination.js';
import { prisma } from '../../lib/prisma.js';
import { createInAppNotification } from '../notification/notification.service.js';
import {
  lockEventForReviewUpdate,
  recalculateEventReviewAggregate,
} from './review-aggregate.service.js';
import {
  assertReviewEligible,
  assertReviewMutationWindow,
  getReviewEligibility,
} from './review-policy.service.js';
import {
  moderationReviewSelect,
  myReviewSelect,
  publicReviewSelect,
  reviewResponseSelect,
} from './review.select.js';
import type {
  CreateReviewInput,
  ModerationReviewQuery,
  MyReviewQuery,
  PublicReviewQuery,
  UpdateReviewInput,
} from './review.validation.js';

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

function createPublicReviewOrder(
  sortBy: PublicReviewQuery['sortBy'],
): Prisma.ReviewOrderByWithRelationInput[] {
  switch (sortBy) {
    case 'oldest':
      return [
        {
          createdAt: 'asc',
        },
      ];

    case 'highest':
      return [
        {
          rating: 'desc',
        },
        {
          createdAt: 'desc',
        },
      ];

    case 'lowest':
      return [
        {
          rating: 'asc',
        },
        {
          createdAt: 'desc',
        },
      ];

    case 'newest':
    default:
      return [
        {
          createdAt: 'desc',
        },
      ];
  }
}

export async function listPublishedEventReviews(eventId: string, input: PublicReviewQuery) {
  const event = await prisma.event.findFirst({
    where: {
      id: eventId,
      deletedAt: null,

      visibility: EventVisibility.PUBLIC,
    },

    select: {
      id: true,
      title: true,
      slug: true,
      averageRating: true,
      reviewCount: true,
    },
  });

  if (!event) {
    throw new AppError(404, 'The event was not found', 'EVENT_NOT_FOUND');
  }

  const where: Prisma.ReviewWhereInput = {
    eventId,

    status: ReviewStatus.PUBLISHED,

    ...(input.rating
      ? {
          rating: input.rating,
        }
      : {}),
  };

  const skip = (input.page - 1) * input.limit;

  const [reviews, totalItems, groupedRatings] = await prisma.$transaction([
    prisma.review.findMany({
      where,
      skip,
      take: input.limit,

      orderBy: createPublicReviewOrder(input.sortBy),

      select: publicReviewSelect,
    }),

    prisma.review.count({
      where,
    }),

    prisma.review.groupBy({
      by: ['rating'],

      where: {
        eventId,

        status: ReviewStatus.PUBLISHED,
      },

      _count: {
        _all: true,
      },

      orderBy: {
        rating: 'asc',
      },
    }),
  ]);

  const ratingDistribution = {
    1: 0,
    2: 0,
    3: 0,
    4: 0,
    5: 0,
  };

  for (const group of groupedRatings) {
    ratingDistribution[group.rating as keyof typeof ratingDistribution] = group._count._all;
  }

  return {
    event: {
      id: event.id,
      title: event.title,
      slug: event.slug,

      averageRating: Number(event.averageRating),

      reviewCount: event.reviewCount,

      ratingDistribution,
    },

    reviews,

    pagination: createPaginationMetadata(input.page, input.limit, totalItems),
  };
}

export async function getCurrentUserReviewEligibility(eventId: string, userId: string) {
  return getReviewEligibility(prisma, eventId, userId);
}

export async function createEventReview(
  eventId: string,
  userId: string,
  input: CreateReviewInput,
  context: AuditRequestContext,
) {
  try {
    return await prisma.$transaction(
      async (transaction) => {
        await lockEventForReviewUpdate(transaction, eventId);

        const eligibility = await getReviewEligibility(transaction, eventId, userId);

        assertReviewEligible(eligibility);

        const review = await transaction.review.create({
          data: {
            eventId,
            userId,

            registrationId: eligibility.registrationId,

            rating: input.rating,

            title: input.title ?? null,

            body: input.body,
          },

          select: reviewResponseSelect,
        });

        const aggregate = await recalculateEventReviewAggregate(transaction, eventId);

        await createInAppNotification(transaction, {
          userId: eligibility.organizerId,

          type: NotificationType.SYSTEM,

          title: 'New event review',

          body: `A participant reviewed ${eligibility.eventTitle}.`,

          data: {
            eventId,
            reviewId: review.id,

            rating: input.rating,
          },
        });

        await transaction.auditLog.create({
          data: {
            ...createAuditFields(context),

            action: 'EVENT_REVIEW_CREATED',

            entityType: 'Review',

            entityId: review.id,

            metadata: {
              eventId,

              registrationId: eligibility.registrationId,

              rating: input.rating,

              aggregate,
            },
          },
        });

        return {
          review,
          aggregate,
        };
      },
      {
        maxWait: 5000,
        timeout: 15000,
      },
    );
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new AppError(409, 'You have already reviewed this event', 'REVIEW_ALREADY_EXISTS');
    }

    throw error;
  }
}

export async function updateOwnedReview(
  reviewId: string,
  userId: string,
  input: UpdateReviewInput,
  context: AuditRequestContext,
) {
  const reference = await prisma.review.findFirst({
    where: {
      id: reviewId,
      userId,
    },

    select: {
      eventId: true,
    },
  });

  if (!reference) {
    throw new AppError(404, 'The review was not found', 'REVIEW_NOT_FOUND');
  }

  return prisma.$transaction(
    async (transaction) => {
      await lockEventForReviewUpdate(transaction, reference.eventId);

      const review = await transaction.review.findFirst({
        where: {
          id: reviewId,
          userId,
        },

        include: {
          event: {
            select: {
              status: true,
              endAt: true,
            },
          },
        },
      });

      if (!review) {
        throw new AppError(404, 'The review was not found', 'REVIEW_NOT_FOUND');
      }

      if (review.status !== ReviewStatus.PUBLISHED) {
        throw new AppError(
          409,
          'A moderated review cannot be edited',
          'MODERATED_REVIEW_CANNOT_BE_EDITED',
        );
      }

      const windowClosesAt = assertReviewMutationWindow(review.event);

      const previousRating = review.rating;

      const updated = await transaction.review.update({
        where: {
          id: review.id,
        },

        data: {
          ...(input.rating !== undefined
            ? {
                rating: input.rating,
              }
            : {}),

          ...(input.title !== undefined
            ? {
                title: input.title,
              }
            : {}),

          ...(input.body !== undefined
            ? {
                body: input.body,
              }
            : {}),
        },

        select: reviewResponseSelect,
      });

      const aggregate = await recalculateEventReviewAggregate(transaction, review.eventId);

      await transaction.auditLog.create({
        data: {
          ...createAuditFields(context),

          action: 'EVENT_REVIEW_UPDATED',

          entityType: 'Review',

          entityId: review.id,

          metadata: {
            eventId: review.eventId,

            previousRating,

            newRating: updated.rating,

            windowClosesAt,
            aggregate,
          },
        },
      });

      return {
        review: updated,
        aggregate,
      };
    },
    {
      maxWait: 5000,
      timeout: 15000,
    },
  );
}

export async function deleteOwnedReview(
  reviewId: string,
  userId: string,
  context: AuditRequestContext,
) {
  const reference = await prisma.review.findFirst({
    where: {
      id: reviewId,
      userId,
    },

    select: {
      eventId: true,
    },
  });

  if (!reference) {
    throw new AppError(404, 'The review was not found', 'REVIEW_NOT_FOUND');
  }

  return prisma.$transaction(
    async (transaction) => {
      await lockEventForReviewUpdate(transaction, reference.eventId);

      const review = await transaction.review.findFirst({
        where: {
          id: reviewId,
          userId,
        },

        include: {
          event: {
            select: {
              status: true,
              endAt: true,
            },
          },
        },
      });

      if (!review) {
        throw new AppError(404, 'The review was not found', 'REVIEW_NOT_FOUND');
      }

      if (review.status !== ReviewStatus.PUBLISHED) {
        throw new AppError(
          409,
          'A moderated review cannot be deleted through the attendee endpoint',
          'MODERATED_REVIEW_CANNOT_BE_DELETED',
        );
      }

      const windowClosesAt = assertReviewMutationWindow(review.event);

      await transaction.review.delete({
        where: {
          id: review.id,
        },
      });

      const aggregate = await recalculateEventReviewAggregate(transaction, review.eventId);

      await transaction.auditLog.create({
        data: {
          ...createAuditFields(context),

          action: 'EVENT_REVIEW_DELETED',

          entityType: 'Review',

          entityId: review.id,

          metadata: {
            eventId: review.eventId,

            previousRating: review.rating,

            windowClosesAt,
            aggregate,
          },
        },
      });

      return {
        deletedReviewId: review.id,

        aggregate,
      };
    },
    {
      maxWait: 5000,
      timeout: 15000,
    },
  );
}

export async function listMyReviews(userId: string, input: MyReviewQuery) {
  const where: Prisma.ReviewWhereInput = {
    userId,

    ...(input.status
      ? {
          status: input.status,
        }
      : {}),
  };

  const skip = (input.page - 1) * input.limit;

  const [reviews, totalItems] = await prisma.$transaction([
    prisma.review.findMany({
      where,
      skip,
      take: input.limit,

      orderBy: {
        createdAt: input.sortOrder,
      },

      select: myReviewSelect,
    }),

    prisma.review.count({
      where,
    }),
  ]);

  return {
    reviews,

    pagination: createPaginationMetadata(input.page, input.limit, totalItems),
  };
}

export async function listReviewsForModeration(input: ModerationReviewQuery) {
  const where: Prisma.ReviewWhereInput = {
    ...(input.status
      ? {
          status: input.status,
        }
      : {}),

    ...(input.rating
      ? {
          rating: input.rating,
        }
      : {}),

    ...(input.q
      ? {
          OR: [
            {
              title: {
                contains: input.q,

                mode: 'insensitive',
              },
            },
            {
              body: {
                contains: input.q,

                mode: 'insensitive',
              },
            },
            {
              user: {
                email: {
                  contains: input.q,

                  mode: 'insensitive',
                },
              },
            },
            {
              user: {
                profile: {
                  is: {
                    displayName: {
                      contains: input.q,

                      mode: 'insensitive',
                    },
                  },
                },
              },
            },
            {
              event: {
                title: {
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

  const [reviews, totalItems, groupedStatuses] = await prisma.$transaction([
    prisma.review.findMany({
      where,
      skip,
      take: input.limit,

      orderBy: {
        createdAt: input.sortOrder,
      },

      select: moderationReviewSelect,
    }),

    prisma.review.count({
      where,
    }),

    prisma.review.groupBy({
      by: ['status'],

      _count: {
        _all: true,
      },
    }),
  ]);

  return {
    reviews,

    statusCounts: Object.fromEntries(
      groupedStatuses.map((group) => [group.status, group._count._all]),
    ),

    pagination: createPaginationMetadata(input.page, input.limit, totalItems),
  };
}

type ReviewModerationAction = 'HIDE' | 'RESTORE' | 'REMOVE';

export async function moderateReview(
  reviewId: string,
  moderatorId: string,
  action: ReviewModerationAction,
  reason: string,
  context: AuditRequestContext,
) {
  const reference = await prisma.review.findUnique({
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

  return prisma.$transaction(
    async (transaction) => {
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

      switch (action) {
        case 'HIDE':
          if (review.status !== ReviewStatus.PUBLISHED) {
            throw new AppError(
              409,
              'Only a published review can be hidden',
              'REVIEW_CANNOT_BE_HIDDEN',
            );
          }

          nextStatus = ReviewStatus.HIDDEN;
          break;

        case 'RESTORE':
          if (review.status !== ReviewStatus.HIDDEN) {
            throw new AppError(
              409,
              'Only a hidden review can be restored',
              'REVIEW_CANNOT_BE_RESTORED',
            );
          }

          nextStatus = ReviewStatus.PUBLISHED;
          break;

        case 'REMOVE':
          if (review.status === ReviewStatus.REMOVED) {
            throw new AppError(
              409,
              'The review has already been removed',
              'REVIEW_ALREADY_REMOVED',
            );
          }

          nextStatus = ReviewStatus.REMOVED;
          break;
      }

      const now = new Date();

      const updated = await transaction.review.update({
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

                moderatedById: moderatorId,

                moderationReason: reason,

                moderatedAt: now,
              },

        select: moderationReviewSelect,
      });

      const aggregate = await recalculateEventReviewAggregate(transaction, review.eventId);

      await createInAppNotification(transaction, {
        userId: review.userId,

        type: NotificationType.SYSTEM,

        title:
          action === 'RESTORE'
            ? 'Your review was restored'
            : action === 'HIDE'
              ? 'Your review was hidden'
              : 'Your review was removed',

        body:
          action === 'RESTORE'
            ? `Your review for ${review.event.title} is visible again.`
            : `A moderation action was applied to your review for ${review.event.title}.`,

        data: {
          reviewId: review.id,

          eventId: review.eventId,

          action,

          status: nextStatus,
        },
      });

      await transaction.auditLog.create({
        data: {
          ...createAuditFields(context),

          action: `EVENT_REVIEW_${action}`,

          entityType: 'Review',

          entityId: review.id,

          metadata: {
            eventId: review.eventId,

            previousStatus: review.status,

            newStatus: nextStatus,

            reason,
            aggregate,
          },
        },
      });

      return {
        review: updated,
        aggregate,
      };
    },
    {
      maxWait: 5000,
      timeout: 15000,
    },
  );
}
