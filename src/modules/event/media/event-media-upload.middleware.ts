import multer from 'multer';

import { AppError } from '../../../common/errors/app-error.js';
import { env } from '../../../config/env.js';

const acceptedImageMimeTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);

const eventMediaUpload = multer({
  storage: multer.memoryStorage(),

  limits: {
    fileSize: env.EVENT_MEDIA_MAX_BYTES,

    files: env.EVENT_MEDIA_MAX_FILES,

    fields: 1,

    parts: env.EVENT_MEDIA_MAX_FILES + 1,
  },

  fileFilter(_request, file, callback) {
    if (!acceptedImageMimeTypes.has(file.mimetype)) {
      callback(
        new AppError(
          422,
          'Event images must be JPEG, PNG, or WebP files',
          'UNSUPPORTED_EVENT_IMAGE_TYPE',
        ),
      );

      return;
    }

    callback(null, true);
  },
});

export const parseEventImages = eventMediaUpload.array('images', env.EVENT_MEDIA_MAX_FILES);
