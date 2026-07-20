import {
  logger,
} from '../lib/logger.js';
import {
  prisma,
} from '../lib/prisma.js';
import {
  processApprovedRefunds,
} from '../modules/refund/refund-job.service.js';

async function main(): Promise<void> {
  const result =
    await processApprovedRefunds();

  logger.info(
    result,
    'Approved refund processing completed',
  );
}

main()
  .catch(
    (error: unknown) => {
      logger.error(
        {
          err: error,
        },
        'Approved refund processing failed',
      );

      process.exitCode = 1;
    },
  )
  .finally(
    async () => {
      await prisma.$disconnect();
    },
  );