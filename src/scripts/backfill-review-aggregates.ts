import { logger } from '../lib/logger.js';
import { prisma } from '../lib/prisma.js';
import { backfillEventReviewAggregates } from '../modules/review/review-job.service.js';

async function main(): Promise<void> {
  const result = await backfillEventReviewAggregates();

  logger.info(result, 'Review aggregate backfill completed');
}

main()
  .catch((error: unknown) => {
    logger.error(
      {
        err: error,
      },
      'Review aggregate backfill failed',
    );

    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
