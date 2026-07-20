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
import { eventCheckInRouter } from '../check-in/event-check-in.route.js';
import { eventReviewRouter } from '../review/event-review.route.js';

export const eventRouter = Router();

eventRouter.get('/', exploreEvents);

eventRouter.get('/mine', authenticate, getMyEvents);

eventRouter.get('/mine/:eventId', authenticate, getMyEvent);

eventRouter.post('/', authenticate, requireVerifiedEmail, createNewEvent);

eventRouter.patch('/:eventId', authenticate, requireVerifiedEmail, updateEvent);

eventRouter.post('/:eventId/publish', authenticate, requireVerifiedEmail, publishEvent);

eventRouter.post('/:eventId/cancel', authenticate, requireVerifiedEmail, cancelEvent);

eventRouter.delete('/:eventId', authenticate, requireVerifiedEmail, deleteDraftEvent);

eventRouter.delete('/:eventId', authenticate, requireVerifiedEmail, deleteDraftEvent);

eventRouter.use(eventOperationsRouter);

eventRouter.use(eventRegistrationRouter);

eventRouter.use(eventInvitationRouter);

eventRouter.use(eventCheckInRouter);

eventRouter.use(eventReviewRouter);

eventRouter.get('/:slug', getPublicEvent);
