import { logger } from '../lib/logger.js';
import { prisma } from '../lib/prisma.js';
import { expireOldTickets } from '../modules/ticket/ticket-job.service.js';

async function main(): Promise<void> {
  const result = await expireOldTickets();

  logger.info(result, 'Ticket expiration completed');
}

main()
  .catch((error: unknown) => {
    logger.error(
      {
        err: error,
      },
      'Ticket expiration failed',
    );

    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
