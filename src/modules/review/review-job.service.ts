import { prisma } from '../../lib/prisma.js';
import {
  lockEventForReviewUpdate,
  recalculateEventReviewAggregate,
} from './review-aggregate.service.js';

export async function backfillEventReviewAggregates() {
  const eventIds = await prisma.review.findMany({
    distinct: ['eventId'],

    select: {
      eventId: true,
    },
  });

  let processed = 0;
  let failed = 0;

  for (const item of eventIds) {
    try {
      await prisma.$transaction(async (transaction) => {
        await lockEventForReviewUpdate(transaction, item.eventId);

        await recalculateEventReviewAggregate(transaction, item.eventId);
      });

      processed += 1;
    } catch {
      failed += 1;
    }
  }

  return {
    selected: eventIds.length,

    processed,
    failed,
  };
}
