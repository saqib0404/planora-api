import type {
    Request,
    RequestHandler,
} from 'express';

import {
    AppError,
} from '../../common/errors/app-error.js';
import {
    createAuditRequestContext,
} from '../../common/http/request-context.js';
import {
    createCategory,
    deactivateCategory,
    listAdminCategories,
    listPublicCategories,
    updateCategory,
} from './category.service.js';
import {
    adminCategoryQuerySchema,
    categoryIdParamSchema,
    createCategorySchema,
    updateCategorySchema,
} from './category.validation.js';

function requireAuth(
    request: Request,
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

export const getPublicCategories:
    RequestHandler =
    async (
        _request,
        response,
    ) => {
        const categories =
            await listPublicCategories();

        response.status(200).json({
            success: true,

            data: {
                categories,
            },
        });
    };

export const getAdminCategories:
    RequestHandler =
    async (
        request,
        response,
    ) => {
        const query =
            adminCategoryQuerySchema
                .parse(request.query);

        const result =
            await listAdminCategories(
                query,
            );

        response.status(200).json({
            success: true,
            data: result,
        });
    };

export const createAdminCategory:
    RequestHandler =
    async (
        request,
        response,
    ) => {
        const auth =
            requireAuth(request);

        const input =
            createCategorySchema.parse(
                request.body,
            );

        const category =
            await createCategory(
                input,

                createAuditRequestContext(
                    request,
                    auth.userId,
                ),
            );

        response.status(201).json({
            success: true,

            message:
                'Category created successfully',

            data: {
                category,
            },
        });
    };

export const updateAdminCategory:
    RequestHandler =
    async (
        request,
        response,
    ) => {
        const auth =
            requireAuth(request);

        const {
            categoryId,
        } =
            categoryIdParamSchema.parse(
                request.params,
            );

        const input =
            updateCategorySchema.parse(
                request.body,
            );

        const category =
            await updateCategory(
                categoryId,
                input,

                createAuditRequestContext(
                    request,
                    auth.userId,
                ),
            );

        response.status(200).json({
            success: true,

            message:
                'Category updated successfully',

            data: {
                category,
            },
        });
    };

export const deleteAdminCategory:
    RequestHandler =
    async (
        request,
        response,
    ) => {
        const auth =
            requireAuth(request);

        const {
            categoryId,
        } =
            categoryIdParamSchema.parse(
                request.params,
            );

        const result =
            await deactivateCategory(
                categoryId,

                createAuditRequestContext(
                    request,
                    auth.userId,
                ),
            );

        response.status(200).json({
            success: true,

            message:
                result.alreadyInactive
                    ? 'The category was already inactive'
                    : 'Category deactivated successfully',

            data: result,
        });
    };