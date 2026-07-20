import type { Request, RequestHandler } from 'express';

import { AppError } from '../../../common/errors/app-error.js';
import { createAuditRequestContext } from '../../../common/http/request-context.js';
import {
  addEventVideo,
  deleteEventMedia,
  listEventMedia,
  reorderEventMedia,
  setEventCoverImage,
  uploadEventImages,
} from './event-media.service.js';
import {
  addEventVideoSchema,
  eventMediaEventParamSchema,
  eventMediaItemParamSchema,
  imageUploadMetadataSchema,
  reorderEventMediaSchema,
} from './event-media.validation.js';

function requireAuth(request: Request) {
  if (!request.auth) {
    throw new AppError(401, 'Authentication is required', 'AUTHENTICATION_REQUIRED');
  }

  return request.auth;
}

export const getEventMedia: RequestHandler = async (request, response) => {
  const auth = requireAuth(request);

  const { eventId } = eventMediaEventParamSchema.parse(request.params);

  const media = await listEventMedia(eventId, auth.userId);

  response.status(200).json({
    success: true,

    data: {
      media,
    },
  });
};

export const uploadImages: RequestHandler = async (request, response) => {
  const auth = requireAuth(request);

  const { eventId } = eventMediaEventParamSchema.parse(request.params);

  const metadata = imageUploadMetadataSchema.parse(request.body);

  const files = Array.isArray(request.files) ? request.files : [];

  const result = await uploadEventImages(
    eventId,
    auth.userId,
    files,
    metadata.altText,

    createAuditRequestContext(request, auth.userId),
  );

  response.status(201).json({
    success: true,

    message: 'Event images uploaded successfully',

    data: result,
  });
};

export const addVideo: RequestHandler = async (request, response) => {
  const auth = requireAuth(request);

  const { eventId } = eventMediaEventParamSchema.parse(request.params);

  const input = addEventVideoSchema.parse(request.body);

  const media = await addEventVideo(
    eventId,
    auth.userId,
    input,

    createAuditRequestContext(request, auth.userId),
  );

  response.status(201).json({
    success: true,

    message: 'Event video added successfully',

    data: {
      media,
    },
  });
};

export const reorderMedia: RequestHandler = async (request, response) => {
  const auth = requireAuth(request);

  const { eventId } = eventMediaEventParamSchema.parse(request.params);

  const input = reorderEventMediaSchema.parse(request.body);

  const media = await reorderEventMedia(
    eventId,
    auth.userId,
    input,

    createAuditRequestContext(request, auth.userId),
  );

  response.status(200).json({
    success: true,

    message: 'Event media reordered successfully',

    data: {
      media,
    },
  });
};

export const setCoverImage: RequestHandler = async (request, response) => {
  const auth = requireAuth(request);

  const { eventId, mediaId } = eventMediaItemParamSchema.parse(request.params);

  const result = await setEventCoverImage(
    eventId,
    mediaId,
    auth.userId,

    createAuditRequestContext(request, auth.userId),
  );

  response.status(200).json({
    success: true,

    message: 'Event cover image updated successfully',

    data: result,
  });
};

export const removeMedia: RequestHandler = async (request, response) => {
  const auth = requireAuth(request);

  const { eventId, mediaId } = eventMediaItemParamSchema.parse(request.params);

  const result = await deleteEventMedia(
    eventId,
    mediaId,
    auth.userId,

    createAuditRequestContext(request, auth.userId),
  );

  response.status(200).json({
    success: true,

    message: 'Event media removed successfully',

    data: result,
  });
};
