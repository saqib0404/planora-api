import { Router } from 'express';

import {
    authenticate,
} from './auth.middleware.js';
import {
    loginRateLimiter,
    refreshRateLimiter,
    registerRateLimiter,
} from './auth-rate-limit.middleware.js';
import {
    login,
    logout,
    logoutAll,
    me,
    refresh,
    register,
} from './auth.controller.js';
import {
    validateCsrfToken,
} from './csrf.middleware.js';

export const authRouter = Router();

authRouter.post(
    '/register',
    registerRateLimiter,
    register,
);

authRouter.post(
    '/login',
    loginRateLimiter,
    login,
);

authRouter.post(
    '/refresh',
    refreshRateLimiter,
    validateCsrfToken,
    refresh,
);

authRouter.post(
    '/logout',
    validateCsrfToken,
    logout,
);

authRouter.post(
    '/logout-all',
    authenticate,
    logoutAll,
);

authRouter.get(
    '/me',
    authenticate,
    me,
);