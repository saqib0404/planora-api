import type {
    RequestHandler,
} from 'express';

import {
    AppError,
} from '../../common/errors/app-error.js';
import {
    createAuditRequestContext,
} from '../../common/http/request-context.js';
import {
    getMyProfile,
    getPublicOrganizerProfile,
    removeMyAvatar,
    replaceMyAvatar,
    updateMyNotificationPreferences,
    updateMyProfile,
} from './user.service.js';
import {
    publicUsernameParamSchema,
    updateNotificationPreferencesSchema,
    updateProfileSchema,
} from './user.validation.js';

function requireAuth(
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

export const getCurrentProfile:
    RequestHandler =
    async (
        request,
        response,
    ) => {
        const auth =
            requireAuth(request);

        const user =
            await getMyProfile(
                auth.userId,
            );

        response.status(200).json({
            success: true,

            data: {
                user,
            },
        });
    };

export const updateCurrentProfile:
    RequestHandler =
    async (
        request,
        response,
    ) => {
        const auth =
            requireAuth(request);

        const input =
            updateProfileSchema.parse(
                request.body,
            );

        const user =
            await updateMyProfile(
                auth.userId,
                input,

                createAuditRequestContext(
                    request,
                    auth.userId,
                ),
            );

        response.status(200).json({
            success: true,
            message:
                'Profile updated successfully',

            data: {
                user,
            },
        });
    };

export const updateCurrentNotificationPreferences:
    RequestHandler =
    async (
        request,
        response,
    ) => {
        const auth =
            requireAuth(request);

        const input =
            updateNotificationPreferencesSchema
                .parse(request.body);

        const preferences =
            await updateMyNotificationPreferences(
                auth.userId,
                input,

                createAuditRequestContext(
                    request,
                    auth.userId,
                ),
            );

        response.status(200).json({
            success: true,

            message:
                'Notification preferences updated successfully',

            data: {
                preferences,
            },
        });
    };

export const uploadCurrentAvatar:
    RequestHandler =
    async (
        request,
        response,
    ) => {
        const auth =
            requireAuth(request);

        if (!request.file) {
            throw new AppError(
                422,
                'Select an avatar image',
                'AVATAR_FILE_REQUIRED',
            );
        }

        const user =
            await replaceMyAvatar(
                auth.userId,
                request.file,

                createAuditRequestContext(
                    request,
                    auth.userId,
                ),
            );

        response.status(200).json({
            success: true,
            message:
                'Avatar updated successfully',

            data: {
                user,
            },
        });
    };

export const deleteCurrentAvatar:
    RequestHandler =
    async (
        request,
        response,
    ) => {
        const auth =
            requireAuth(request);

        const result =
            await removeMyAvatar(
                auth.userId,

                createAuditRequestContext(
                    request,
                    auth.userId,
                ),
            );

        response.status(200).json({
            success: true,

            message:
                result.alreadyRemoved
                    ? 'No avatar was configured'
                    : 'Avatar removed successfully',

            data: result,
        });
    };

export const getPublicProfile:
    RequestHandler =
    async (
        request,
        response,
    ) => {
        const {
            username,
        } =
            publicUsernameParamSchema
                .parse(request.params);

        const profile =
            await getPublicOrganizerProfile(
                username,
            );

        response.status(200).json({
            success: true,

            data: {
                profile,
            },
        });
    };