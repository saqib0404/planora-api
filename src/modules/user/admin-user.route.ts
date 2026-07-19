import {
    Router,
} from 'express';

import {
    authenticate,
    requireAdministrator,
    requireVerifiedEmail,
} from '../auth/auth.middleware.js';
import {
    deleteUser,
    getUserDetail,
    listUsers,
    updateUserRole,
    updateUserStatus,
} from './admin-user.controller.js';

export const adminUserRouter =
    Router();

adminUserRouter.use(
    authenticate,
    requireVerifiedEmail,
    requireAdministrator,
);

adminUserRouter.get(
    '/',
    listUsers,
);

adminUserRouter.get(
    '/:userId',
    getUserDetail,
);

adminUserRouter.patch(
    '/:userId/status',
    updateUserStatus,
);

adminUserRouter.patch(
    '/:userId/role',
    updateUserRole,
);

adminUserRouter.delete(
    '/:userId',
    deleteUser,
);