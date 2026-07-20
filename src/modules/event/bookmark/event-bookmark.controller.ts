import type { Request, RequestHandler } from 'express';

import { AppError } from '../../../common/errors/app-error.js';
import {
  addBookmark,
  getBookmarkState,
  listBookmarks,
  removeBookmark,
} from './event-bookmark.service.js';
import { bookmarkEventParamSchema, bookmarkListQuerySchema } from './event-bookmark.validation.js';

function requireAuth(request: Request) {
  if (!request.auth) {
    throw new AppError(401, 'Authentication is required', 'AUTHENTICATION_REQUIRED');
  }

  return request.auth;
}

export const bookmarkEvent: RequestHandler = async (request, response) => {
  const auth = requireAuth(request);

  const { eventId } = bookmarkEventParamSchema.parse(request.params);

  const result = await addBookmark(eventId, auth.userId);

  response.status(result.alreadyBookmarked ? 200 : 201).json({
    success: true,

    message: result.alreadyBookmarked
      ? 'The event is already bookmarked'
      : 'Event bookmarked successfully',

    data: result,
  });
};

export const unbookmarkEvent: RequestHandler = async (request, response) => {
  const auth = requireAuth(request);

  const { eventId } = bookmarkEventParamSchema.parse(request.params);

  const result = await removeBookmark(eventId, auth.userId);

  response.status(200).json({
    success: true,

    message: result.alreadyRemoved
      ? 'The bookmark was already removed'
      : 'Bookmark removed successfully',

    data: result,
  });
};

export const getEventBookmarkState: RequestHandler = async (request, response) => {
  const auth = requireAuth(request);

  const { eventId } = bookmarkEventParamSchema.parse(request.params);

  const result = await getBookmarkState(eventId, auth.userId);

  response.status(200).json({
    success: true,
    data: result,
  });
};

export const getMyBookmarks: RequestHandler = async (request, response) => {
  const auth = requireAuth(request);

  const query = bookmarkListQuerySchema.parse(request.query);

  const result = await listBookmarks(auth.userId, query.page, query.limit);

  response.status(200).json({
    success: true,
    data: result,
  });
};
