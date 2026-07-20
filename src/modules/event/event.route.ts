import { Router } from 'express';

import { authenticate, requireVerifiedEmail } from '../auth/auth.middleware.js';
import {
  cancelEvent,
  createNewEvent,
  deleteDraftEvent,
  exploreEvents,
  getMyEvent,
  getMyEvents,
  getPublicEvent,
  publishEvent,
  updateEvent,
} from './event.controller.js';
import { eventOperationsRouter } from './event-operations.route.js';
import { eventRegistrationRouter } from '../registration/event-registration.route.js';
import { eventInvitationRouter } from '../invitation/event-invitation.route.js';

export const eventRouter = Router();

eventRouter.get('/', exploreEvents);

eventRouter.get('/mine', authenticate, getMyEvents);

eventRouter.get('/mine/:eventId', authenticate, getMyEvent);

eventRouter.post('/', authenticate, requireVerifiedEmail, createNewEvent);

eventRouter.patch('/:eventId', authenticate, requireVerifiedEmail, updateEvent);

eventRouter.post('/:eventId/publish', authenticate, requireVerifiedEmail, publishEvent);

eventRouter.post('/:eventId/cancel', authenticate, requireVerifiedEmail, cancelEvent);

eventRouter.delete('/:eventId', authenticate, requireVerifiedEmail, deleteDraftEvent);

eventRouter.use(eventOperationsRouter);

eventRouter.delete('/:eventId', authenticate, requireVerifiedEmail, deleteDraftEvent);

eventRouter.use(eventRegistrationRouter);

eventRouter.use(eventInvitationRouter);

eventRouter.get('/:slug', getPublicEvent);
