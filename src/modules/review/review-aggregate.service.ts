import { ReviewStatus, type Prisma } from '../../generated/prisma/client.js';

import { AppError } from '../../common/errors/app-error.js';

export async function lockEventForReviewUpdate(
  transaction: Prisma.TransactionClient,
  eventId: string,
): Promise<void> {
  const lockedRows = await transaction.$queryRaw<
    Array<{
      id: string;
    }>
  >`
      SELECT "id"
      FROM "events"
      WHERE "id" = CAST(${eventId} AS uuid)
      FOR UPDATE
    `;

  if (lockedRows.length === 0) {
    throw new AppError(404, 'The event was not found', 'EVENT_NOT_FOUND');
  }
}

export async function recalculateEventReviewAggregate(
  transaction: Prisma.TransactionClient,
  eventId: string,
) {
  const aggregate = await transaction.review.aggregate({
    where: {
      eventId,

      status: ReviewStatus.PUBLISHED,
    },

    _avg: {
      rating: true,
    },

    _count: {
      _all: true,
    },
  });

  const reviewCount = aggregate._count._all;

  const averageRating = Number((aggregate._avg.rating ?? 0).toFixed(2));

  await transaction.event.update({
    where: {
      id: eventId,
    },

    data: {
      reviewCount,
      averageRating,
    },
  });

  return {
    averageRating,
    reviewCount,
  };
}
