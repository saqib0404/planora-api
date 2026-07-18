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
    changePasswordSchema,
    forgotPasswordSchema,
    googleCredentialSchema,
    loginSchema,
    registerSchema,
    resendVerificationSchema,
    resetPasswordSchema,
    verifyEmailSchema,
} from './auth.validation.js';
import {
    CSRF_TOKEN_BYTES,
} from './auth.constants.js';
import {
    generateOpaqueToken,
} from './token.service.js';
import { requestEmailVerification, verifyEmailAddress } from './email-verification.service.js';
import { requestPasswordReset, changePassword as changeUserPassword, resetPasswordWithToken } from './password-recovery.service.js';
import { authenticateWithGoogle, linkGoogleAccount, unlinkGoogleAccount } from './google-auth.service.js';


export const googleSignIn:
    RequestHandler =
    async (request, response) => {
        const input =
            googleCredentialSchema.parse(
                request.body,
            );

        const result =
            await authenticateWithGoogle(
                input.idToken,
                getSessionMetadata(request),
            );

        sendAuthenticationResponse(
            response,
            200,
            result,
        );
    };

export const connectGoogle:
    RequestHandler =
    async (request, response) => {
        if (!request.auth) {
            throw new AppError(
                401,
                'Authentication is required',
                'AUTHENTICATION_REQUIRED',
            );
        }

        const input =
            googleCredentialSchema.parse(
                request.body,
            );

        const result =
            await linkGoogleAccount(
                request.auth.userId,
                input.idToken,
                getSessionMetadata(request),
            );

        response.status(200).json({
            success: true,

            message: result.alreadyLinked
                ? 'Google is already connected to this account'
                : 'Google was connected successfully',

            data: result,
        });
    };

export const disconnectGoogle:
    RequestHandler =
    async (request, response) => {
        if (!request.auth) {
            throw new AppError(
                401,
                'Authentication is required',
                'AUTHENTICATION_REQUIRED',
            );
        }

        const result =
            await unlinkGoogleAccount(
                request.auth.userId,
                getSessionMetadata(request),
            );

        response.status(200).json({
            success: true,

            message: result.alreadyUnlinked
                ? 'Google is not connected to this account'
                : 'Google was disconnected successfully',

            data: result,
        });
    };
export const verifyEmail: RequestHandler =
    async (request, response) => {
        const input = verifyEmailSchema.parse(
            request.body,
        );

        const result =
            await verifyEmailAddress(
                input.token,
            );

        response.status(200).json({
            success: true,

            message: result.alreadyVerified
                ? 'The email address is already verified'
                : 'The email address was verified successfully',

            data: result,
        });
    };

export const resendVerification:
    RequestHandler =
    async (request, response) => {
        const input =
            resendVerificationSchema.parse(
                request.body,
            );

        await requestEmailVerification(
            input.email,
        );

        response.status(202).json({
            success: true,

            message:
                'If the account exists and requires verification, a verification email has been sent.',
        });
    };

export const forgotPassword:
    RequestHandler =
    async (request, response) => {
        const input =
            forgotPasswordSchema.parse(
                request.body,
            );

        await requestPasswordReset(
            input.email,
        );

        response.status(202).json({
            success: true,

            message:
                'If an active account exists for this email address, password-reset instructions have been sent.',
        });
    };

export const resetPassword:
    RequestHandler =
    async (request, response) => {
        const input =
            resetPasswordSchema.parse(
                request.body,
            );

        await resetPasswordWithToken(
            input.token,
            input.password,
            getSessionMetadata(request),
        );

        clearAuthenticationCookies(response);

        response.status(200).json({
            success: true,

            message:
                'The password was reset successfully. Sign in with the new password.',
        });
    };

export const changePassword:
    RequestHandler =
    async (request, response) => {
        if (!request.auth) {
            throw new AppError(
                401,
                'Authentication is required',
                'AUTHENTICATION_REQUIRED',
            );
        }

        const input =
            changePasswordSchema.parse(
                request.body,
            );

        await changeUserPassword(
            request.auth.userId,
            input.currentPassword,
            input.newPassword,
            getSessionMetadata(request),
        );

        clearAuthenticationCookies(response);

        response.status(200).json({
            success: true,

            message:
                'The password was changed successfully. All sessions have been signed out.',
        });
    };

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

            ...(typeof result.verificationEmailSent ===
                'boolean'
                ? {
                    verificationEmailSent:
                        result.verificationEmailSent,
                }
                : {}),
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