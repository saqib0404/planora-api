import {
    env,
} from '../../config/env.js';
import {
    prisma,
} from '../../lib/prisma.js';

export interface AuthCleanupResult {
    refreshSessions: number;
    emailVerificationTokens: number;
    passwordResetTokens: number;
}

function subtractDays(
    date: Date,
    days: number,
): Date {
    const result = new Date(date);

    result.setUTCDate(
        result.getUTCDate() - days,
    );

    return result;
}

export async function cleanupAuthenticationData():
    Promise<AuthCleanupResult> {
    const now = new Date();

    const sessionRetentionCutoff =
        subtractDays(
            now,
            env.AUTH_SESSION_RETENTION_DAYS,
        );

    const tokenRetentionCutoff =
        subtractDays(
            now,
            env.AUTH_TOKEN_RETENTION_DAYS,
        );

    const [
        refreshSessionResult,
        verificationTokenResult,
        passwordResetTokenResult,
    ] = await prisma.$transaction([
        prisma.refreshSession.deleteMany({
            where: {
                OR: [
                    {
                        expiresAt: {
                            lt:
                                sessionRetentionCutoff,
                        },
                    },
                    {
                        revokedAt: {
                            lt:
                                sessionRetentionCutoff,
                        },
                    },
                ],
            },
        }),

        prisma.emailVerificationToken
            .deleteMany({
                where: {
                    OR: [
                        {
                            expiresAt: {
                                lt:
                                    tokenRetentionCutoff,
                            },
                        },
                        {
                            usedAt: {
                                lt:
                                    tokenRetentionCutoff,
                            },
                        },
                    ],
                },
            }),

        prisma.passwordResetToken
            .deleteMany({
                where: {
                    OR: [
                        {
                            expiresAt: {
                                lt:
                                    tokenRetentionCutoff,
                            },
                        },
                        {
                            usedAt: {
                                lt:
                                    tokenRetentionCutoff,
                            },
                        },
                    ],
                },
            }),
    ]);

    return {
        refreshSessions:
            refreshSessionResult.count,

        emailVerificationTokens:
            verificationTokenResult.count,

        passwordResetTokens:
            passwordResetTokenResult.count,
    };
}