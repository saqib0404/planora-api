import {
    Router,
} from 'express';

import {
    authenticate,
    requireVerifiedEmail,
} from '../auth/auth.middleware.js';
import {
    approveParticipant,
    banParticipant,
    createRegistration,
    getOrganizerRegistrations,
    getRegistrationState,
    rejectParticipant,
    unbanParticipant,
} from './registration.controller.js';

export const eventRegistrationRouter =
    Router();

eventRegistrationRouter.get(
    '/:eventId/registration',
    authenticate,
    getRegistrationState,
);

eventRegistrationRouter.post(
    '/:eventId/registrations',
    authenticate,
    requireVerifiedEmail,
    createRegistration,
);

eventRegistrationRouter.get(
    '/:eventId/registrations',
    authenticate,
    getOrganizerRegistrations,
);

eventRegistrationRouter.post(
    '/:eventId/registrations/:registrationId/approve',
    authenticate,
    requireVerifiedEmail,
    approveParticipant,
);

eventRegistrationRouter.post(
    '/:eventId/registrations/:registrationId/reject',
    authenticate,
    requireVerifiedEmail,
    rejectParticipant,
);

eventRegistrationRouter.post(
    '/:eventId/registrations/:registrationId/ban',
    authenticate,
    requireVerifiedEmail,
    banParticipant,
);

eventRegistrationRouter.post(
    '/:eventId/registrations/:registrationId/unban',
    authenticate,
    requireVerifiedEmail,
    unbanParticipant,
);