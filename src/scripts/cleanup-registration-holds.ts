import {
    logger,
} from '../lib/logger.js';
import {
    prisma,
} from '../lib/prisma.js';
import {
    expireStalePaymentReservations,
} from '../modules/registration/registration-cleanup.service.js';

async function main(): Promise<void> {
    const result =
        await expireStalePaymentReservations();

    logger.info(
        {
            expiredRegistrations:
                result.expiredRegistrations,

            promotedRegistrations:
                result.promotedRegistrations,

            processedEvents:
                result.processedEvents,
        },
        'Registration payment-hold cleanup completed',
    );
}

main()
    .catch(
        (error: unknown) => {
            logger.error(
                {
                    err: error,
                },
                'Registration cleanup failed',
            );

            process.exitCode = 1;
        },
    )
    .finally(
        async () => {
            await prisma.$disconnect();
        },
    );