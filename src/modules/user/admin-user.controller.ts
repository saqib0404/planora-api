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
    deleteAdministrativeUser,
    getAdministrativeUserDetail,
    listAdministrativeUsers,
    updateAdministrativeUserRole,
    updateAdministrativeUserStatus,
} from './admin-user.service.js';
import {
    adminUserListQuerySchema,
    updateUserRoleSchema,
    updateUserStatusSchema,
    userIdParamSchema,
} from './user.validation.js';

function requireAdministratorContext(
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

export const listUsers:
    RequestHandler =
    async (
        request,
        response,
    ) => {
        const query =
            adminUserListQuerySchema
                .parse(request.query);

        const result =
            await listAdministrativeUsers(
                query,
            );

        response.status(200).json({
            success: true,
            data: result,
        });
    };

export const getUserDetail:
    RequestHandler =
    async (
        request,
        response,
    ) => {
        const {
            userId,
        } =
            userIdParamSchema.parse(
                request.params,
            );

        const user =
            await getAdministrativeUserDetail(
                userId,
            );

        response.status(200).json({
            success: true,

            data: {
                user,
            },
        });
    };

export const updateUserStatus:
    RequestHandler =
    async (
        request,
        response,
    ) => {
        const auth =
            requireAdministratorContext(
                request,
            );

        const {
            userId,
        } =
            userIdParamSchema.parse(
                request.params,
            );

        const input =
            updateUserStatusSchema
                .parse(request.body);

        const user =
            await updateAdministrativeUserStatus(
                auth.userId,
                userId,
                input,

                createAuditRequestContext(
                    request,
                    auth.userId,
                ),
            );

        response.status(200).json({
            success: true,

            message:
                'User status updated successfully',

            data: {
                user,
            },
        });
    };

export const updateUserRole:
    RequestHandler =
    async (
        request,
        response,
    ) => {
        const auth =
            requireAdministratorContext(
                request,
            );

        const {
            userId,
        } =
            userIdParamSchema.parse(
                request.params,
            );

        const input =
            updateUserRoleSchema
                .parse(request.body);

        const user =
            await updateAdministrativeUserRole(
                auth.userId,
                userId,
                input,

                createAuditRequestContext(
                    request,
                    auth.userId,
                ),
            );

        response.status(200).json({
            success: true,

            message:
                'User role updated successfully',

            data: {
                user,
            },
        });
    };

export const deleteUser:
    RequestHandler =
    async (
        request,
        response,
    ) => {
        const auth =
            requireAdministratorContext(
                request,
            );

        const {
            userId,
        } =
            userIdParamSchema.parse(
                request.params,
            );

        const result =
            await deleteAdministrativeUser(
                auth.userId,
                userId,

                createAuditRequestContext(
                    request,
                    auth.userId,
                ),
            );

        response.status(200).json({
            success: true,

            message:
                result.alreadyDeleted
                    ? 'The user was already deleted'
                    : 'The user was deleted successfully',

            data: result,
        });
    };