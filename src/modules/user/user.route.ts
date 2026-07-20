import { Router } from 'express';

import { authenticate, requireVerifiedEmail } from '../auth/auth.middleware.js';
import { parseAvatarUpload } from './avatar-upload.middleware.js';
import {
  deleteCurrentAvatar,
  getCurrentProfile,
  getPublicProfile,
  updateCurrentNotificationPreferences,
  updateCurrentProfile,
  uploadCurrentAvatar,
} from './user.controller.js';
import { getMyBookmarks } from '../event/bookmark/event-bookmark.controller.js';
import { getCurrentUserRegistrations } from '../registration/registration.controller.js';
import { getMyInvitations } from '../invitation/invitation.controller.js';
import { getMyRefunds } from '../refund/refund.controller.js';
import { getCurrentUserTickets } from '../ticket/ticket.controller.js';
import { getMyReviews } from '../review/review.controller.js';

export const userRouter = Router();

userRouter.get('/me/profile', authenticate, getCurrentProfile);

userRouter.patch('/me/profile', authenticate, updateCurrentProfile);

userRouter.patch(
  '/me/notification-preferences',
  authenticate,
  updateCurrentNotificationPreferences,
);

userRouter.post(
  '/me/avatar',
  authenticate,
  requireVerifiedEmail,
  parseAvatarUpload,
  uploadCurrentAvatar,
);

userRouter.delete('/me/avatar', authenticate, deleteCurrentAvatar);

userRouter.get('/me/bookmarks', authenticate, getMyBookmarks);

userRouter.get('/me/registrations', authenticate, getCurrentUserRegistrations);

userRouter.get('/me/invitations', authenticate, getMyInvitations);

userRouter.get('/me/refunds', authenticate, requireVerifiedEmail, getMyRefunds);

userRouter.get('/me/tickets', authenticate, requireVerifiedEmail, getCurrentUserTickets);

userRouter.get('/me/reviews', authenticate, requireVerifiedEmail, getMyReviews);

userRouter.get('/:username', getPublicProfile);
