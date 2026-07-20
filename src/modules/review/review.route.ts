import { Router } from 'express';

import { authenticate, requireVerifiedEmail } from '../auth/auth.middleware.js';
import { deleteReview, updateReview } from './review.controller.js';
import { reviewMutationRateLimiter } from './review-rate-limit.middleware.js';

export const reviewRouter = Router();

reviewRouter.patch(
  '/:reviewId',
  reviewMutationRateLimiter,
  authenticate,
  requireVerifiedEmail,
  updateReview,
);

reviewRouter.delete(
  '/:reviewId',
  reviewMutationRateLimiter,
  authenticate,
  requireVerifiedEmail,
  deleteReview,
);
