import {
  logger,
} from '../lib/logger.js';
import {
  prisma,
} from '../lib/prisma.js';
import {
  reconcileProcessingRefunds,
} from '../modules/refund/refund-job.service.js';

async function main(): Promise<void> {
  const result =
    await reconcileProcessingRefunds();

  logger.info(
    result,
    'Refund reconciliation completed',
  );
}

main()
  .catch(
    (error: unknown) => {
      logger.error(
        {
          err: error,
        },
        'Refund reconciliation failed',
      );

      process.exitCode = 1;
    },
  )
  .finally(
    async () => {
      await prisma.$disconnect();
    },
  );