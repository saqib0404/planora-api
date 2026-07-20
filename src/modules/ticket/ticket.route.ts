import { Router } from 'express';

import { authenticate, requireVerifiedEmail } from '../auth/auth.middleware.js';
import { getTicket } from './ticket.controller.js';

export const ticketRouter = Router();

ticketRouter.get('/:ticketId', authenticate, requireVerifiedEmail, getTicket);
