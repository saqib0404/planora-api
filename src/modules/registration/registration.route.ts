import {
    Router,
} from 'express';

import {
    authenticate,
    requireVerifiedEmail,
} from '../auth/auth.middleware.js';
import {
    cancelRegistration,
} from './registration.controller.js';

export const registrationRouter =
    Router();

registrationRouter.post(
    '/:registrationId/cancel',
    authenticate,
    requireVerifiedEmail,
    cancelRegistration,
);