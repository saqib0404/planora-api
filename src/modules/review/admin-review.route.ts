import { Router } from 'express';

import {
  authenticate,
  requireModeratorOrAdministrator,
  requireVerifiedEmail,
} from '../auth/auth.middleware.js';
import {
  getModerationReviews,
  hideReview,
  removeReview,
  restoreReview,
} from './review.controller.js';
import { reviewModerationRateLimiter } from './review-rate-limit.middleware.js';

export const adminReviewRouter = Router();

adminReviewRouter.use(
  authenticate,
  requireVerifiedEmail,
  requireModeratorOrAdministrator,
  reviewModerationRateLimiter,
);

adminReviewRouter.get('/', getModerationReviews);

adminReviewRouter.post('/:reviewId/hide', hideReview);

adminReviewRouter.post('/:reviewId/restore', restoreReview);

adminReviewRouter.post('/:reviewId/remove', removeReview);
