import type {
    RequestHandler,
} from 'express';

import {
    AppError,
} from '../../common/errors/app-error.js';
import {
    UserRole,
    UserStatus,
} from '../../generated/prisma/client.js';
import {
    prisma,
} from '../../lib/prisma.js';
import {
    verifyAccessToken,
} from './token.service.js';

function readBearerToken(
    authorizationHeader:
        | string
        | undefined,
): string | null {
    if (!authorizationHeader) {
        return null;
    }

    const [
        scheme,
        token,
    ] = authorizationHeader.split(' ');

    if (
        scheme?.toLowerCase() !==
        'bearer' ||
        !token
    ) {
        return null;
    }

    return token;
}

export const authenticate:
    RequestHandler =
    async (
        request,
        _response,
        next,
    ) => {
        const accessToken =
            readBearerToken(
                request.get(
                    'authorization',
                ),
            );

        if (!accessToken) {
            throw new AppError(
                401,
                'Authentication is required',
                'AUTHENTICATION_REQUIRED',
            );
        }

        const claims =
            await verifyAccessToken(
                accessToken,
            );

        const session =
            await prisma.refreshSession
                .findUnique({
                    where: {
                        id: claims.sessionId,
                    },

                    select: {
                        userId: true,
                        expiresAt: true,
                        revokedAt: true,

                        user: {
                            select: {
                                id: true,
                                role: true,
                                status: true,
                                deletedAt: true,
                                emailVerifiedAt: true,
                            },
                        },
                    },
                });

        if (
            !session ||
            session.userId !==
            claims.userId ||
            session.revokedAt ||
            session.expiresAt
                .getTime() <= Date.now()
        ) {
            throw new AppError(
                401,
                'The authentication session is no longer valid',
                'INVALID_AUTHENTICATION_SESSION',
            );
        }

        if (
            session.user.status !==
            UserStatus.ACTIVE ||
            session.user.deletedAt
        ) {
            throw new AppError(
                403,
                'This account is not active',
                'ACCOUNT_INACTIVE',
            );
        }

        request.auth = {
            userId: session.user.id,
            sessionId:
                claims.sessionId,
            role: session.user.role,

            emailVerified:
                session.user
                    .emailVerifiedAt !== null,
        };

        next();
    };

export const requireVerifiedEmail:
    RequestHandler =
    (
        request,
        _response,
        next,
    ) => {
        if (!request.auth) {
            next(
                new AppError(
                    401,
                    'Authentication is required',
                    'AUTHENTICATION_REQUIRED',
                ),
            );

            return;
        }

        if (
            !request.auth.emailVerified
        ) {
            next(
                new AppError(
                    403,
                    'Verify your email address before performing this action',
                    'EMAIL_VERIFICATION_REQUIRED',
                ),
            );

            return;
        }

        next();
    };

export function requireRoles(
    ...allowedRoles: UserRole[]
): RequestHandler {
    return (
        request,
        _response,
        next,
    ) => {
        if (!request.auth) {
            next(
                new AppError(
                    401,
                    'Authentication is required',
                    'AUTHENTICATION_REQUIRED',
                ),
            );

            return;
        }

        if (
            !allowedRoles.includes(
                request.auth.role,
            )
        ) {
            next(
                new AppError(
                    403,
                    'You do not have permission to perform this action',
                    'INSUFFICIENT_PERMISSION',
                ),
            );

            return;
        }

        next();
    };
}

export const requireAdministrator =
    requireRoles(UserRole.ADMIN);

export const requireModerator =
    requireRoles(
        UserRole.MODERATOR,
        UserRole.ADMIN,
    );