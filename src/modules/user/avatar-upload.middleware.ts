import multer from 'multer';

import {
    AppError,
} from '../../common/errors/app-error.js';
import {
    env,
} from '../../config/env.js';

const supportedMimeTypes =
    new Set([
        'image/jpeg',
        'image/png',
        'image/webp',
    ]);

const avatarUpload =
    multer({
        storage:
            multer.memoryStorage(),

        limits: {
            fileSize:
                env.AVATAR_MAX_BYTES,

            files: 1,
            fields: 0,
            parts: 1,
        },

        fileFilter(
            _request,
            file,
            callback,
        ) {
            if (
                !supportedMimeTypes.has(
                    file.mimetype,
                )
            ) {
                callback(
                    new AppError(
                        422,
                        'Avatar must be a JPEG, PNG, or WebP image',
                        'UNSUPPORTED_AVATAR_TYPE',
                    ),
                );

                return;
            }

            callback(null, true);
        },
    });

export const parseAvatarUpload =
    avatarUpload.single('avatar');