import {
    cleanupAuthenticationData,
} from '../modules/auth/auth-cleanup.service.js';
import {
    logger,
} from '../lib/logger.js';
import {
    prisma,
} from '../lib/prisma.js';

async function main(): Promise<void> {
    const result =
        await cleanupAuthenticationData();

    logger.info(
        {
            deletedRefreshSessions:
                result.refreshSessions,

            deletedEmailVerificationTokens:
                result
                    .emailVerificationTokens,

            deletedPasswordResetTokens:
                result.passwordResetTokens,
        },
        'Authentication cleanup completed',
    );
}

main()
    .catch((error: unknown) => {
        logger.error(
            {
                err: error,
            },
            'Authentication cleanup failed',
        );

        process.exitCode = 1;
    })
    .finally(async () => {
        await prisma.$disconnect();
    });