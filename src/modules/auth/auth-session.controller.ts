import type {
    RequestHandler,
} from 'express';

import {
    AppError,
} from '../../common/errors/app-error.js';
import {
    clearAuthenticationCookies,
} from './cookie.service.js';
import {
    listUserSessions,
    revokeOtherUserSessions,
    revokeOwnedSession,
} from './session.service.js';
import {
    sessionIdParamSchema,
} from './auth.validation.js';

function requireAuthContext(
    request: Parameters<
        RequestHandler
    >[0],
) {
    if (!request.auth) {
        throw new AppError(
            401,
            'Authentication is required',
            'AUTHENTICATION_REQUIRED',
        );
    }

    return request.auth;
}

export const listSessions:
    RequestHandler =
    async (
        request,
        response,
    ) => {
        const auth =
            requireAuthContext(request);

        const sessions =
            await listUserSessions(
                auth.userId,
                auth.sessionId,
            );

        response.status(200).json({
            success: true,

            data: {
                sessions,
                total: sessions.length,
            },
        });
    };

export const revokeSession:
    RequestHandler =
    async (
        request,
        response,
    ) => {
        const auth =
            requireAuthContext(request);

        const {
            sessionId,
        } =
            sessionIdParamSchema.parse(
                request.params,
            );

        const result =
            await revokeOwnedSession(
                auth.userId,
                sessionId,
            );

        const revokedCurrentSession =
            sessionId ===
            auth.sessionId;

        if (revokedCurrentSession) {
            clearAuthenticationCookies(
                response,
            );
        }

        response.status(200).json({
            success: true,

            message:
                result.alreadyRevoked
                    ? 'The session was already revoked'
                    : 'The session was revoked successfully',

            data: {
                sessionId,

                alreadyRevoked:
                    result.alreadyRevoked,

                revokedCurrentSession,
            },
        });
    };

export const revokeOtherSessions:
    RequestHandler =
    async (
        request,
        response,
    ) => {
        const auth =
            requireAuthContext(request);

        const revokedSessions =
            await revokeOtherUserSessions(
                auth.userId,
                auth.sessionId,
            );

        response.status(200).json({
            success: true,

            message:
                'All other sessions were revoked',

            data: {
                revokedSessions,
            },
        });
    };