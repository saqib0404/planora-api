import { logger } from '../lib/logger.js';
import { prisma } from '../lib/prisma.js';
import { expirePendingInvitations } from '../modules/invitation/invitation-cleanup.service.js';

async function main(): Promise<void> {
  const expiredInvitations = await expirePendingInvitations();

  logger.info(
    {
      expiredInvitations,
    },
    'Invitation cleanup completed',
  );
}

main()
  .catch((error: unknown) => {
    logger.error(
      {
        err: error,
      },
      'Invitation cleanup failed',
    );

    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
