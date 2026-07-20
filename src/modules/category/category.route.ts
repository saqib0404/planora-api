import {
    Router,
} from 'express';

import {
    authenticate,
    requireAdministrator,
    requireVerifiedEmail,
} from '../auth/auth.middleware.js';
import {
    createAdminCategory,
    deleteAdminCategory,
    getAdminCategories,
    getPublicCategories,
    updateAdminCategory,
} from './category.controller.js';

export const categoryRouter =
    Router();

export const adminCategoryRouter =
    Router();

categoryRouter.get(
    '/',
    getPublicCategories,
);

adminCategoryRouter.use(
    authenticate,
    requireVerifiedEmail,
    requireAdministrator,
);

adminCategoryRouter.get(
    '/',
    getAdminCategories,
);

adminCategoryRouter.post(
    '/',
    createAdminCategory,
);

adminCategoryRouter.patch(
    '/:categoryId',
    updateAdminCategory,
);

adminCategoryRouter.delete(
    '/:categoryId',
    deleteAdminCategory,
);