import {
    randomUUID,
} from 'node:crypto';

import {
    v2 as cloudinary,
    type UploadApiResponse,
} from 'cloudinary';

import {
    env,
} from '../../config/env.js';
import {
    logger,
} from '../../lib/logger.js';

cloudinary.config({
    cloud_name:
        env.CLOUDINARY_CLOUD_NAME,

    api_key:
        env.CLOUDINARY_API_KEY,

    api_secret:
        env.CLOUDINARY_API_SECRET,

    secure: true,
});

export interface UploadedAvatar {
    publicId: string;
    secureUrl: string;
    width: number;
    height: number;
    format: string;
    bytes: number;
}

export async function uploadAvatarImage(
    buffer: Buffer,
    userId: string,
): Promise<UploadedAvatar> {
    const result =
        await new Promise<UploadApiResponse>(
            (
                resolve,
                reject,
            ) => {
                const uploadStream =
                    cloudinary.uploader
                        .upload_stream(
                            {
                                resource_type:
                                    'image',

                                folder:
                                    env
                                        .CLOUDINARY_AVATAR_FOLDER,

                                public_id:
                                    `${userId}-${randomUUID()}`,

                                overwrite: false,

                                transformation: [
                                    {
                                        width: 512,
                                        height: 512,
                                        crop: 'fill',
                                        gravity: 'auto',
                                    },
                                ],
                            },

                            (
                                error,
                                uploadResult,
                            ) => {
                                if (error) {
                                    reject(error);
                                    return;
                                }

                                if (!uploadResult) {
                                    reject(
                                        new Error(
                                            'Cloudinary returned no upload result',
                                        ),
                                    );

                                    return;
                                }

                                resolve(uploadResult);
                            },
                        );

                uploadStream.end(buffer);
            },
        );

    return {
        publicId: result.public_id,
        secureUrl: result.secure_url,
        width: result.width,
        height: result.height,
        format: result.format,
        bytes: result.bytes,
    };
}

export async function deleteCloudinaryImage(
    publicId: string,
): Promise<void> {
    await cloudinary.uploader.destroy(
        publicId,
        {
            resource_type: 'image',
            invalidate: true,
        },
    );
}

export async function safelyDeleteCloudinaryImage(
    publicId: string,
): Promise<void> {
    try {
        await deleteCloudinaryImage(
            publicId,
        );
    } catch (error) {
        logger.error(
            {
                err: error,
                publicId,
            },
            'Cloudinary image deletion failed',
        );
    }
}