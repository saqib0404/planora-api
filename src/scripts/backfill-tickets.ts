import { logger } from '../lib/logger.js';
import { prisma } from '../lib/prisma.js';
import { backfillApprovedRegistrationTickets } from '../modules/ticket/ticket-job.service.js';

async function main(): Promise<void> {
  const result = await backfillApprovedRegistrationTickets();

  logger.info(result, 'Approved registration ticket backfill completed');
}

main()
  .catch((error: unknown) => {
    logger.error(
      {
        err: error,
      },
      'Ticket backfill failed',
    );

    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
