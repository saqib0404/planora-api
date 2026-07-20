import type { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';

import { AppError } from '../common/errors/app-error.js';
import { env } from '../config/env.js';
import { Prisma } from '../generated/prisma/client.js';
import multer from 'multer';

export const errorHandler: ErrorRequestHandler = (error: unknown, req, res, _next) => {
  req.log.error(
    {
      err: error,
      requestId: req.id,
      method: req.method,
      path: req.originalUrl,
    },
    'Request processing failed',
  );

  if (error instanceof ZodError) {
    res.status(422).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'The submitted data is invalid',
        details: error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      },
      requestId: req.id,
    });

    return;
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002') {
      res.status(409).json({
        success: false,

        error: {
          code: 'UNIQUE_CONSTRAINT_VIOLATION',
          message: 'A record already exists with one or more of the submitted values',
        },

        requestId: req.id,
      });

      return;
    }

    if (error.code === 'P2025') {
      res.status(404).json({
        success: false,

        error: {
          code: 'RECORD_NOT_FOUND',
          message: 'The requested record could not be found',
        },

        requestId: req.id,
      });

      return;
    }
  }

  if (error instanceof multer.MulterError) {
    const isAvatarUpload = error.field === 'avatar';

    const isEventUpload = error.field === 'images';

    const isFileTooLarge = error.code === 'LIMIT_FILE_SIZE';

    let code = 'INVALID_MULTIPART_UPLOAD';

    let message = 'The file upload request is invalid';

    if (isFileTooLarge && isAvatarUpload) {
      code = 'AVATAR_FILE_TOO_LARGE';

      message = 'The avatar exceeds the permitted file size';
    }

    if (isFileTooLarge && isEventUpload) {
      code = 'EVENT_IMAGE_TOO_LARGE';

      message = 'An event image exceeds the permitted file size';
    }

    if (error.code === 'LIMIT_FILE_COUNT') {
      code = 'TOO_MANY_EVENT_IMAGES';

      message = 'Too many event images were submitted in one request';
    }

    res.status(isFileTooLarge ? 413 : 422).json({
      success: false,

      error: {
        code,
        message,
      },

      requestId: req.id,
    });

    return;
  }

  if (error instanceof AppError) {
    res.status(error.statusCode).json({
      success: false,
      error: {
        code: error.code,
        message: error.message,
        details: error.details,
      },
      requestId: req.id,
    });

    return;
  }

  const message =
    env.NODE_ENV === 'production'
      ? 'An unexpected server error occurred'
      : error instanceof Error
        ? error.message
        : 'Unknown server error';

  res.status(500).json({
    success: false,
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message,
      ...(env.NODE_ENV !== 'production' && error instanceof Error && error.stack
        ? { stack: error.stack }
        : {}),
    },
    requestId: req.id,
  });
};
