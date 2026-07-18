import type {
    Request,
    RequestHandler,
    Response,
} from 'express';

import { AppError } from '../../common/errors/app-error.js';
import { env } from '../../config/env.js';
import {
    clearAuthenticationCookies,
    setAuthenticationCookies,
} from './cookie.service.js';
import {
    getCurrentUser,
    loginUser,
    logoutUser,
    logoutUserEverywhere,
    refreshAuthentication,
    registerUser,
} from './auth.service.js';
import type {
    AuthenticationResult,
    SessionMetadata,
} from './auth.types.js';
import {
    loginSchema,
    registerSchema,
} from './auth.validation.js';
import {
    CSRF_TOKEN_BYTES,
} from './auth.constants.js';
import {
    generateOpaqueToken,
} from './token.service.js';

function getSessionMetadata(
    request: Request,
): SessionMetadata {
    const metadata: SessionMetadata = {};

    if (request.ip) {
        metadata.ipAddress = request.ip;
    }

    const userAgent = request
        .get('user-agent')
        ?.slice(0, 1000);

    if (userAgent) {
        metadata.userAgent = userAgent;
    }

    return metadata;
}

function readRefreshToken(
    request: Request,
): string {
    const refreshToken =
        request.cookies?.[
        env.REFRESH_COOKIE_NAME
        ];

    if (typeof refreshToken !== 'string') {
        throw new AppError(
            401,
            'A refresh session is required',
            'REFRESH_TOKEN_REQUIRED',
        );
    }

    return refreshToken;
}

function sendAuthenticationResponse(
    response: Response,
    statusCode: number,
    result: AuthenticationResult,
): void {
    const csrfToken = generateOpaqueToken(
        CSRF_TOKEN_BYTES,
    );

    setAuthenticationCookies(
        response,
        result.refreshToken,
        csrfToken,
    );

    response.status(statusCode).json({
        success: true,

        data: {
            accessToken: result.accessToken,

            accessTokenExpiresIn:
                result.accessTokenExpiresIn,

            csrfToken,

            user: result.user,
        },
    });
}

export const register: RequestHandler =
    async (request, response) => {
        const input = registerSchema.parse(
            request.body,
        );

        const result = await registerUser(
            input,
            getSessionMetadata(request),
        );

        sendAuthenticationResponse(
            response,
            201,
            result,
        );
    };

export const login: RequestHandler =
    async (request, response) => {
        const input = loginSchema.parse(
            request.body,
        );

        const result = await loginUser(
            input,
            getSessionMetadata(request),
        );

        sendAuthenticationResponse(
            response,
            200,
            result,
        );
    };

export const refresh: RequestHandler =
    async (request, response) => {
        const result =
            await refreshAuthentication(
                readRefreshToken(request),
                getSessionMetadata(request),
            );

        sendAuthenticationResponse(
            response,
            200,
            result,
        );
    };

export const logout: RequestHandler =
    async (request, response) => {
        await logoutUser(
            readRefreshToken(request),
        );

        clearAuthenticationCookies(response);

        response.status(204).send();
    };

export const logoutAll: RequestHandler =
    async (request, response) => {
        if (!request.auth) {
            throw new AppError(
                401,
                'Authentication is required',
                'AUTHENTICATION_REQUIRED',
            );
        }

        const revokedSessions =
            await logoutUserEverywhere(
                request.auth.userId,
            );

        clearAuthenticationCookies(response);

        response.status(200).json({
            success: true,

            message:
                'All authentication sessions were revoked',

            data: {
                revokedSessions,
            },
        });
    };

export const me: RequestHandler =
    async (request, response) => {
        if (!request.auth) {
            throw new AppError(
                401,
                'Authentication is required',
                'AUTHENTICATION_REQUIRED',
            );
        }

        const user = await getCurrentUser(
            request.auth.userId,
        );

        response.status(200).json({
            success: true,
            data: {
                user,
            },
        });
    };