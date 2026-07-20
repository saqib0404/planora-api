import type { Request, RequestHandler, Response } from 'express';

import { AppError } from '../../common/errors/app-error.js';
import { createAuditRequestContext } from '../../common/http/request-context.js';
import {
  createEventReview,
  deleteOwnedReview,
  getCurrentUserReviewEligibility,
  listMyReviews,
  listPublishedEventReviews,
  listReviewsForModeration,
  moderateReview,
  updateOwnedReview,
} from './review.service.js';
import {
  createReviewSchema,
  moderateReviewSchema,
  moderationReviewQuerySchema,
  myReviewQuerySchema,
  publicReviewQuerySchema,
  reviewEventParamSchema,
  reviewIdParamSchema,
  updateReviewSchema,
} from './review.validation.js';

function requireAuth(request: Request) {
  if (!request.auth) {
    throw new AppError(401, 'Authentication is required', 'AUTHENTICATION_REQUIRED');
  }

  return request.auth;
}

export const getEventReviews: RequestHandler = async (request, response) => {
  const { eventId } = reviewEventParamSchema.parse(request.params);

  const query = publicReviewQuerySchema.parse(request.query);

  const result = await listPublishedEventReviews(eventId, query);

  response.status(200).json({
    success: true,
    data: result,
  });
};

export const getReviewEligibility: RequestHandler = async (request, response) => {
  const auth = requireAuth(request);

  const { eventId } = reviewEventParamSchema.parse(request.params);

  const eligibility = await getCurrentUserReviewEligibility(eventId, auth.userId);

  response.status(200).json({
    success: true,

    data: {
      eligibility,
    },
  });
};

export const createReview: RequestHandler = async (request, response) => {
  const auth = requireAuth(request);

  const { eventId } = reviewEventParamSchema.parse(request.params);

  const input = createReviewSchema.parse(request.body);

  const result = await createEventReview(
    eventId,
    auth.userId,
    input,

    createAuditRequestContext(request, auth.userId),
  );

  response.status(201).json({
    success: true,
    message: 'Review published successfully',

    data: result,
  });
};

export const updateReview: RequestHandler = async (request, response) => {
  const auth = requireAuth(request);

  const { reviewId } = reviewIdParamSchema.parse(request.params);

  const input = updateReviewSchema.parse(request.body);

  const result = await updateOwnedReview(
    reviewId,
    auth.userId,
    input,

    createAuditRequestContext(request, auth.userId),
  );

  response.status(200).json({
    success: true,
    message: 'Review updated successfully',

    data: result,
  });
};

export const deleteReview: RequestHandler = async (request, response) => {
  const auth = requireAuth(request);

  const { reviewId } = reviewIdParamSchema.parse(request.params);

  const result = await deleteOwnedReview(
    reviewId,
    auth.userId,

    createAuditRequestContext(request, auth.userId),
  );

  response.status(200).json({
    success: true,
    message: 'Review deleted successfully',

    data: result,
  });
};

export const getMyReviews: RequestHandler = async (request, response) => {
  const auth = requireAuth(request);

  const query = myReviewQuerySchema.parse(request.query);

  const result = await listMyReviews(auth.userId, query);

  response.status(200).json({
    success: true,
    data: result,
  });
};

export const getModerationReviews: RequestHandler = async (request, response) => {
  const query = moderationReviewQuerySchema.parse(request.query);

  const result = await listReviewsForModeration(query);

  response.status(200).json({
    success: true,
    data: result,
  });
};

async function performModerationAction(
  request: Request,
  response: Response,

  action: 'HIDE' | 'RESTORE' | 'REMOVE',
) {
  const auth = requireAuth(request);

  const { reviewId } = reviewIdParamSchema.parse(request.params);

  const input = moderateReviewSchema.parse(request.body);

  const result = await moderateReview(
    reviewId,
    auth.userId,
    action,
    input.reason,

    createAuditRequestContext(request, auth.userId),
  );

  response.status(200).json({
    success: true,

    message:
      action === 'HIDE'
        ? 'Review hidden successfully'
        : action === 'RESTORE'
          ? 'Review restored successfully'
          : 'Review removed successfully',

    data: result,
  });
}

export const hideReview: RequestHandler = async (request, response) => {
  await performModerationAction(request, response, 'HIDE');
};

export const restoreReview: RequestHandler = async (request, response) => {
  await performModerationAction(request, response, 'RESTORE');
};

export const removeReview: RequestHandler = async (request, response) => {
  await performModerationAction(request, response, 'REMOVE');
};
