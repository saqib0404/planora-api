import { Router } from 'express';

import { authenticate, requireVerifiedEmail } from '../auth/auth.middleware.js';
import {
  bookmarkEvent,
  getEventBookmarkState,
  unbookmarkEvent,
} from './bookmark/event-bookmark.controller.js';
import {
  createItem,
  getChecklist,
  removeItem,
  reorderItems,
  updateItem,
} from './checklist/event-checklist.controller.js';
import {
  addVideo,
  getEventMedia,
  removeMedia,
  reorderMedia,
  setCoverImage,
  uploadImages,
} from './media/event-media.controller.js';
import { parseEventImages } from './media/event-media-upload.middleware.js';
import { addStaff, deleteStaff, getStaff, updateStaff } from './staff/event-staff.controller.js';

export const eventOperationsRouter = Router();

eventOperationsRouter.get('/:eventId/media', authenticate, getEventMedia);

eventOperationsRouter.post(
  '/:eventId/media/images',
  authenticate,
  requireVerifiedEmail,
  parseEventImages,
  uploadImages,
);

eventOperationsRouter.post('/:eventId/media/video', authenticate, requireVerifiedEmail, addVideo);

eventOperationsRouter.patch(
  '/:eventId/media/order',
  authenticate,
  requireVerifiedEmail,
  reorderMedia,
);

eventOperationsRouter.patch(
  '/:eventId/media/:mediaId/cover',
  authenticate,
  requireVerifiedEmail,
  setCoverImage,
);

eventOperationsRouter.delete(
  '/:eventId/media/:mediaId',
  authenticate,
  requireVerifiedEmail,
  removeMedia,
);

eventOperationsRouter.get('/:eventId/staff', authenticate, getStaff);

eventOperationsRouter.post('/:eventId/staff', authenticate, requireVerifiedEmail, addStaff);

eventOperationsRouter.patch(
  '/:eventId/staff/:staffId',
  authenticate,
  requireVerifiedEmail,
  updateStaff,
);

eventOperationsRouter.delete(
  '/:eventId/staff/:staffId',
  authenticate,
  requireVerifiedEmail,
  deleteStaff,
);

eventOperationsRouter.get('/:eventId/checklist', authenticate, getChecklist);

eventOperationsRouter.post('/:eventId/checklist', authenticate, requireVerifiedEmail, createItem);

eventOperationsRouter.patch(
  '/:eventId/checklist/order',
  authenticate,
  requireVerifiedEmail,
  reorderItems,
);

eventOperationsRouter.patch(
  '/:eventId/checklist/:itemId',
  authenticate,
  requireVerifiedEmail,
  updateItem,
);

eventOperationsRouter.delete(
  '/:eventId/checklist/:itemId',
  authenticate,
  requireVerifiedEmail,
  removeItem,
);

eventOperationsRouter.get('/:eventId/bookmark', authenticate, getEventBookmarkState);

eventOperationsRouter.post('/:eventId/bookmark', authenticate, bookmarkEvent);

eventOperationsRouter.delete('/:eventId/bookmark', authenticate, unbookmarkEvent);
