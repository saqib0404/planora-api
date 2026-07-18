import {
    UserStatus,
} from '../../generated/prisma/client.js';

import { AppError } from '../../common/errors/app-error.js';
import { prisma } from '../../lib/prisma.js';
import { logger } from '../../lib/logger.js';
import {
    PASSWORD_RESET_TOKEN_TTL_MS,
    SESSION_REVOCATION_REASON,
} from './auth.constants.js';
import {
    sendPasswordChangedMessage,
    sendPasswordResetMessage,
} from './auth-email.service.js';
import type {
    SessionMetadata,
} from './auth.types.js';
import {
    createOneTimeToken,
    parseOneTimeToken,
    verifyOneTimeTokenSecret,
} from './one-time-token.service.js';
import {
    hashPassword,
    verifyPassword,
} from './password.service.js';

const INVALID_RESET_TOKEN =
    new AppError(
        400,
        'The password-reset link is invalid or expired',
        'INVALID_OR_EXPIRED_RESET_TOKEN',
    );

async function sendPasswordChangedNotification(
    input: {
        userId: string;
        email: string;
        displayName: string;
    },
): Promise<void> {
    try {
        await sendPasswordChangedMessage({
            email: input.email,
            displayName: input.displayName,
        });
    } catch (error) {
        logger.error(
            {
                err: error,
                userId: input.userId,
            },
            'Password-change email delivery failed',
        );
    }
}

export async function requestPasswordReset(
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

            profile: {
                select: {
                    displayName: true,
                },
            },
        },
    });

    if (
        !user ||
        user.status !== UserStatus.ACTIVE
    ) {
        return;
    }

    const tokenMaterial = createOneTimeToken(
        PASSWORD_RESET_TOKEN_TTL_MS,
    );

    await prisma.$transaction(
        async (transaction) => {
            await transaction.passwordResetToken.deleteMany({
                where: {
                    userId: user.id,
                    usedAt: null,
                },
            });

            await transaction.passwordResetToken.create({
                data: {
                    id: tokenMaterial.id,
                    userId: user.id,
                    tokenHash:
                        tokenMaterial.tokenHash,
                    expiresAt:
                        tokenMaterial.expiresAt,
                },
            });
        },
    );

    try {
        await sendPasswordResetMessage({
            email: user.email,

            displayName:
                user.profile?.displayName ??
                'Planora user',

            token: tokenMaterial.token,
        });
    } catch (error) {
        logger.error(
            {
                err: error,
                userId: user.id,
            },
            'Password-reset email delivery failed',
        );
    }
}

export async function resetPasswordWithToken(
    rawToken: string,
    newPassword: string,
    metadata: SessionMetadata,
): Promise<void> {
    const parsedToken =
        parseOneTimeToken(rawToken);

    if (!parsedToken) {
        throw INVALID_RESET_TOKEN;
    }

    const tokenRecord =
        await prisma.passwordResetToken.findUnique({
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
                        id: true,
                        email: true,
                        status: true,

                        profile: {
                            select: {
                                displayName: true,
                            },
                        },
                    },
                },
            },
        });

    if (
        !tokenRecord ||
        !verifyOneTimeTokenSecret(
            parsedToken.secret,
            tokenRecord.tokenHash,
        ) ||
        tokenRecord.usedAt ||
        tokenRecord.expiresAt.getTime() <=
        Date.now()
    ) {
        throw INVALID_RESET_TOKEN;
    }

    if (
        tokenRecord.user.status !==
        UserStatus.ACTIVE
    ) {
        throw new AppError(
            403,
            'This account is not active',
            'ACCOUNT_INACTIVE',
        );
    }

    const passwordHash =
        await hashPassword(newPassword);

    const now = new Date();

    await prisma.$transaction(
        async (transaction) => {
            const claimedToken =
                await transaction.passwordResetToken.updateMany({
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
                throw INVALID_RESET_TOKEN;
            }

            await transaction.user.update({
                where: {
                    id: tokenRecord.userId,
                },

                data: {
                    passwordHash,
                },
            });

            await transaction.refreshSession.updateMany({
                where: {
                    userId: tokenRecord.userId,
                    revokedAt: null,
                },

                data: {
                    revokedAt: now,
                    revokedReason:
                        SESSION_REVOCATION_REASON
                            .PASSWORD_RESET,
                },
            });

            await transaction.passwordResetToken.updateMany({
                where: {
                    userId: tokenRecord.userId,
                    id: {
                        not: tokenRecord.id,
                    },
                    usedAt: null,
                },

                data: {
                    usedAt: now,
                },
            });

            await transaction.auditLog.create({
                data: {
                    actorId: tokenRecord.userId,
                    action: 'AUTH_PASSWORD_RESET',
                    entityType: 'User',
                    entityId: tokenRecord.userId,

                    ...(metadata.ipAddress
                        ? {
                            ipAddress:
                                metadata.ipAddress,
                        }
                        : {}),

                    ...(metadata.userAgent
                        ? {
                            userAgent:
                                metadata.userAgent,
                        }
                        : {}),
                },
            });
        },
    );

    await sendPasswordChangedNotification({
        userId: tokenRecord.user.id,
        email: tokenRecord.user.email,

        displayName:
            tokenRecord.user.profile
                ?.displayName ??
            'Planora user',
    });
}

export async function changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
    metadata: SessionMetadata,
): Promise<void> {
    const user = await prisma.user.findUnique({
        where: {
            id: userId,
        },

        select: {
            id: true,
            email: true,
            status: true,
            passwordHash: true,

            profile: {
                select: {
                    displayName: true,
                },
            },
        },
    });

    if (!user) {
        throw new AppError(
            404,
            'The authenticated user does not exist',
            'USER_NOT_FOUND',
        );
    }

    if (
        user.status !== UserStatus.ACTIVE
    ) {
        throw new AppError(
            403,
            'This account is not active',
            'ACCOUNT_INACTIVE',
        );
    }

    if (!user.passwordHash) {
        throw new AppError(
            400,
            'Password authentication has not been configured for this account',
            'PASSWORD_NOT_CONFIGURED',
        );
    }

    const currentPasswordMatches =
        await verifyPassword(
            user.passwordHash,
            currentPassword,
        );

    if (!currentPasswordMatches) {
        throw new AppError(
            401,
            'The current password is incorrect',
            'INVALID_CURRENT_PASSWORD',
        );
    }

    const passwordIsUnchanged =
        await verifyPassword(
            user.passwordHash,
            newPassword,
        );

    if (passwordIsUnchanged) {
        throw new AppError(
            400,
            'The new password must be different from the current password',
            'PASSWORD_UNCHANGED',
        );
    }

    const passwordHash =
        await hashPassword(newPassword);

    const now = new Date();

    await prisma.$transaction(
        async (transaction) => {
            await transaction.user.update({
                where: {
                    id: user.id,
                },

                data: {
                    passwordHash,
                },
            });

            await transaction.refreshSession.updateMany({
                where: {
                    userId: user.id,
                    revokedAt: null,
                },

                data: {
                    revokedAt: now,
                    revokedReason:
                        SESSION_REVOCATION_REASON
                            .PASSWORD_CHANGED,
                },
            });

            await transaction.passwordResetToken.updateMany({
                where: {
                    userId: user.id,
                    usedAt: null,
                },

                data: {
                    usedAt: now,
                },
            });

            await transaction.auditLog.create({
                data: {
                    actorId: user.id,
                    action: 'AUTH_PASSWORD_CHANGED',
                    entityType: 'User',
                    entityId: user.id,

                    ...(metadata.ipAddress
                        ? {
                            ipAddress:
                                metadata.ipAddress,
                        }
                        : {}),

                    ...(metadata.userAgent
                        ? {
                            userAgent:
                                metadata.userAgent,
                        }
                        : {}),
                },
            });
        },
    );

    await sendPasswordChangedNotification({
        userId: user.id,
        email: user.email,

        displayName:
            user.profile?.displayName ??
            'Planora user',
    });
}