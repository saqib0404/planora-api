import type {
    Prisma,
} from '../../generated/prisma/client.js';
import {
    UserStatus,
} from '../../generated/prisma/client.js';

import { AppError } from '../../common/errors/app-error.js';
import { prisma } from '../../lib/prisma.js';
import { logger } from '../../lib/logger.js';
import {
    EMAIL_VERIFICATION_TOKEN_TTL_MS,
} from './auth.constants.js';
import {
    sendEmailVerificationMessage,
} from './auth-email.service.js';
import {
    createOneTimeToken,
    parseOneTimeToken,
    verifyOneTimeTokenSecret,
} from './one-time-token.service.js';

const INVALID_VERIFICATION_TOKEN =
    new AppError(
        400,
        'The verification link is invalid or expired',
        'INVALID_OR_EXPIRED_VERIFICATION_TOKEN',
    );

export async function replaceEmailVerificationToken(
    transaction: Prisma.TransactionClient,
    userId: string,
): Promise<string> {
    const tokenMaterial = createOneTimeToken(
        EMAIL_VERIFICATION_TOKEN_TTL_MS,
    );

    await transaction.emailVerificationToken.deleteMany({
        where: {
            userId,
            usedAt: null,
        },
    });

    await transaction.emailVerificationToken.create({
        data: {
            id: tokenMaterial.id,
            userId,
            tokenHash: tokenMaterial.tokenHash,
            expiresAt: tokenMaterial.expiresAt,
        },
    });

    return tokenMaterial.token;
}

export async function deliverEmailVerification(
    input: {
        userId: string;
        email: string;
        displayName: string;
        token: string;
    },
): Promise<boolean> {
    try {
        await sendEmailVerificationMessage({
            email: input.email,
            displayName: input.displayName,
            token: input.token,
        });

        return true;
    } catch (error) {
        logger.error(
            {
                err: error,
                userId: input.userId,
            },
            'Verification email delivery failed',
        );

        return false;
    }
}

export async function requestEmailVerification(
    email: string,
): Promise<void> {
    const user = await prisma.user.findUnique({
        where: {
            email,
        },

        select: {
            id: true,
            email: true,
            status: true,
            emailVerifiedAt: true,

            profile: {
                select: {
                    displayName: true,
                },
            },
        },
    });

    if (
        !user ||
        user.status !== UserStatus.ACTIVE ||
        user.emailVerifiedAt
    ) {
        return;
    }

    const token = await prisma.$transaction(
        async (transaction) =>
            replaceEmailVerificationToken(
                transaction,
                user.id,
            ),
    );

    await deliverEmailVerification({
        userId: user.id,
        email: user.email,

        displayName:
            user.profile?.displayName ??
            'Planora user',

        token,
    });
}

export async function verifyEmailAddress(
    rawToken: string,
): Promise<{
    alreadyVerified: boolean;
}> {
    const parsedToken =
        parseOneTimeToken(rawToken);

    if (!parsedToken) {
        throw INVALID_VERIFICATION_TOKEN;
    }

    const tokenRecord =
        await prisma.emailVerificationToken.findUnique({
            where: {
                id: parsedToken.id,
            },

            select: {
                id: true,
                userId: true,
                tokenHash: true,
                expiresAt: true,
                usedAt: true,

                user: {
                    select: {
                        emailVerifiedAt: true,
                    },
                },
            },
        });

    if (
        !tokenRecord ||
        !verifyOneTimeTokenSecret(
            parsedToken.secret,
            tokenRecord.tokenHash,
        )
    ) {
        throw INVALID_VERIFICATION_TOKEN;
    }

    if (tokenRecord.user.emailVerifiedAt) {
        return {
            alreadyVerified: true,
        };
    }

    if (
        tokenRecord.usedAt ||
        tokenRecord.expiresAt.getTime() <=
        Date.now()
    ) {
        throw INVALID_VERIFICATION_TOKEN;
    }

    const now = new Date();

    await prisma.$transaction(
        async (transaction) => {
            const claimedToken =
                await transaction.emailVerificationToken.updateMany({
                    where: {
                        id: tokenRecord.id,
                        usedAt: null,
                        expiresAt: {
                            gt: now,
                        },
                    },

                    data: {
                        usedAt: now,
                    },
                });

            if (claimedToken.count !== 1) {
                throw INVALID_VERIFICATION_TOKEN;
            }

            await transaction.user.update({
                where: {
                    id: tokenRecord.userId,
                },

                data: {
                    emailVerifiedAt: now,
                },
            });

            await transaction.emailVerificationToken.deleteMany({
                where: {
                    userId: tokenRecord.userId,
                    id: {
                        not: tokenRecord.id,
                    },
                },
            });

            await transaction.auditLog.create({
                data: {
                    actorId: tokenRecord.userId,
                    action: 'AUTH_EMAIL_VERIFIED',
                    entityType: 'User',
                    entityId: tokenRecord.userId,
                },
            });
        },
    );

    return {
        alreadyVerified: false,
    };
}