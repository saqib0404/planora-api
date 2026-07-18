import {
    randomUUID,
} from 'node:crypto';

import {
    Prisma,
    UserStatus,
} from '../../generated/prisma/client.js';

import { AppError } from '../../common/errors/app-error.js';
import { env } from '../../config/env.js';
import { prisma } from '../../lib/prisma.js';
import {
    REFRESH_TOKEN_TTL_MS,
    SESSION_REVOCATION_REASON,
} from './auth.constants.js';
import {
    authUserSelect,
    type AuthUserRecord,
} from './auth.repository.js';
import type {
    SessionMetadata,
} from './auth.types.js';
import {
    createRefreshTokenValue,
    generateOpaqueToken,
    hashOpaqueToken,
    parseRefreshTokenValue,
    secureTokenEquals,
} from './token.service.js';

export interface CreatedRefreshSession {
    sessionId: string;
    familyId: string;
    refreshToken: string;
    expiresAt: Date;
}

export interface RotatedRefreshSession
    extends CreatedRefreshSession {
    user: AuthUserRecord;
}

interface RefreshSessionMaterial {
    id: string;
    familyId: string;
    secret: string;
    tokenHash: string;
    refreshToken: string;
    expiresAt: Date;
}

function createSessionMaterial(
    familyId = randomUUID(),
): RefreshSessionMaterial {
    const id = randomUUID();
    const secret = generateOpaqueToken();

    return {
        id,
        familyId,
        secret,
        tokenHash: hashOpaqueToken(secret),
        refreshToken: createRefreshTokenValue(
            id,
            secret,
        ),
        expiresAt: new Date(
            Date.now() + REFRESH_TOKEN_TTL_MS,
        ),
    };
}

function createSessionData(
    userId: string,
    material: RefreshSessionMaterial,
    metadata: SessionMetadata,
): Prisma.RefreshSessionUncheckedCreateInput {
    return {
        id: material.id,
        userId,
        familyId: material.familyId,
        tokenHash: material.tokenHash,
        expiresAt: material.expiresAt,

        ...(metadata.ipAddress
            ? {
                ipAddress: metadata.ipAddress,
            }
            : {}),

        ...(metadata.userAgent
            ? {
                userAgent: metadata.userAgent,
            }
            : {}),
    };
}

export async function createRefreshSession(
    transaction: Prisma.TransactionClient,
    userId: string,
    metadata: SessionMetadata,
    familyId?: string,
): Promise<CreatedRefreshSession> {
    const material = createSessionMaterial(
        familyId as any,
    );

    await transaction.refreshSession.create({
        data: createSessionData(
            userId,
            material,
            metadata,
        ),
    });

    return {
        sessionId: material.id,
        familyId: material.familyId,
        refreshToken: material.refreshToken,
        expiresAt: material.expiresAt,
    };
}

type RotationResult =
    | {
        kind: 'success';
        session: RotatedRefreshSession;
    }
    | {
        kind:
        | 'invalid'
        | 'expired'
        | 'reused'
        | 'inactive';
    };

export async function rotateRefreshSession(
    rawRefreshToken: string,
    metadata: SessionMetadata,
): Promise<RotatedRefreshSession> {
    const parsedToken = parseRefreshTokenValue(
        rawRefreshToken,
    );

    if (!parsedToken) {
        throw new AppError(
            401,
            'The refresh token is invalid',
            'INVALID_REFRESH_TOKEN',
        );
    }

    const result =
        await prisma.$transaction<RotationResult>(
            async (transaction) => {
                const currentSession =
                    await transaction.refreshSession.findUnique({
                        where: {
                            id: parsedToken.sessionId,
                        },

                        select: {
                            id: true,
                            userId: true,
                            familyId: true,
                            tokenHash: true,
                            expiresAt: true,
                            revokedAt: true,

                            user: {
                                select: authUserSelect,
                            },
                        },
                    });

                if (!currentSession) {
                    return {
                        kind: 'invalid',
                    };
                }

                const secretMatches =
                    secureTokenEquals(
                        parsedToken.secret,
                        currentSession.tokenHash,
                    );

                if (!secretMatches) {
                    return {
                        kind: 'invalid',
                    };
                }

                const now = new Date();

                if (currentSession.revokedAt) {
                    await transaction.refreshSession.updateMany({
                        where: {
                            familyId: currentSession.familyId,
                            revokedAt: null,
                        },

                        data: {
                            revokedAt: now,
                            revokedReason:
                                SESSION_REVOCATION_REASON
                                    .REUSE_DETECTED,
                        },
                    });

                    return {
                        kind: 'reused',
                    };
                }

                if (
                    currentSession.expiresAt.getTime() <=
                    now.getTime()
                ) {
                    await transaction.refreshSession.update({
                        where: {
                            id: currentSession.id,
                        },

                        data: {
                            revokedAt: now,
                            revokedReason:
                                SESSION_REVOCATION_REASON.EXPIRED,
                        },
                    });

                    return {
                        kind: 'expired',
                    };
                }

                if (
                    currentSession.user.status !==
                    UserStatus.ACTIVE
                ) {
                    await transaction.refreshSession.updateMany({
                        where: {
                            familyId: currentSession.familyId,
                            revokedAt: null,
                        },

                        data: {
                            revokedAt: now,
                            revokedReason:
                                SESSION_REVOCATION_REASON
                                    .ACCOUNT_INACTIVE,
                        },
                    });

                    return {
                        kind: 'inactive',
                    };
                }

                const replacementMaterial =
                    createSessionMaterial(
                        currentSession.familyId as any,
                    );

                await transaction.refreshSession.create({
                    data: createSessionData(
                        currentSession.userId,
                        replacementMaterial,
                        metadata,
                    ),
                });

                await transaction.refreshSession.update({
                    where: {
                        id: currentSession.id,
                    },

                    data: {
                        lastUsedAt: now,
                        revokedAt: now,
                        revokedReason:
                            SESSION_REVOCATION_REASON.ROTATED,
                        replacedBySessionId:
                            replacementMaterial.id,
                    },
                });

                return {
                    kind: 'success',

                    session: {
                        sessionId:
                            replacementMaterial.id,

                        familyId:
                            replacementMaterial.familyId,

                        refreshToken:
                            replacementMaterial.refreshToken,

                        expiresAt:
                            replacementMaterial.expiresAt,

                        user: currentSession.user,
                    },
                };
            },
        );

    switch (result.kind) {
        case 'success':
            return result.session;

        case 'reused':
            throw new AppError(
                401,
                'Refresh-token reuse was detected. The session has been revoked.',
                'REFRESH_TOKEN_REUSE_DETECTED',
            );

        case 'expired':
            throw new AppError(
                401,
                'The refresh token has expired',
                'REFRESH_TOKEN_EXPIRED',
            );

        case 'inactive':
            throw new AppError(
                403,
                'This account is not active',
                'ACCOUNT_INACTIVE',
            );

        default:
            throw new AppError(
                401,
                'The refresh token is invalid',
                'INVALID_REFRESH_TOKEN',
            );
    }
}

export async function revokeRefreshSession(
    rawRefreshToken: string,
): Promise<void> {
    const parsedToken = parseRefreshTokenValue(
        rawRefreshToken,
    );

    if (!parsedToken) {
        return;
    }

    const session =
        await prisma.refreshSession.findUnique({
            where: {
                id: parsedToken.sessionId,
            },

            select: {
                id: true,
                tokenHash: true,
                revokedAt: true,
            },
        });

    if (
        !session ||
        session.revokedAt ||
        !secureTokenEquals(
            parsedToken.secret,
            session.tokenHash,
        )
    ) {
        return;
    }

    await prisma.refreshSession.update({
        where: {
            id: session.id,
        },

        data: {
            revokedAt: new Date(),
            revokedReason:
                SESSION_REVOCATION_REASON.LOGOUT,
        },
    });
}

export async function revokeAllUserSessions(
    userId: string,
): Promise<number> {
    const result =
        await prisma.refreshSession.updateMany({
            where: {
                userId,
                revokedAt: null,
            },

            data: {
                revokedAt: new Date(),
                revokedReason:
                    SESSION_REVOCATION_REASON.LOGOUT_ALL,
            },
        });

    return result.count;
}

export function getRefreshTokenCookieAge(): number {
    return (
        env.REFRESH_TOKEN_TTL_DAYS *
        24 *
        60 *
        60 *
        1000
    );
}