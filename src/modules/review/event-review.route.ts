import { Router } from 'express';

import { authenticate, requireVerifiedEmail } from '../auth/auth.middleware.js';
import { createReview, getEventReviews, getReviewEligibility } from './review.controller.js';
import { reviewMutationRateLimiter } from './review-rate-limit.middleware.js';

export const eventReviewRouter = Router();

eventReviewRouter.get('/:eventId/reviews', getEventReviews);

eventReviewRouter.get(
  '/:eventId/reviews/eligibility',
  authenticate,
  requireVerifiedEmail,
  getReviewEligibility,
);

eventReviewRouter.post(
  '/:eventId/reviews',
  reviewMutationRateLimiter,
  authenticate,
  requireVerifiedEmail,
  createReview,
);
