import { MediaType } from '../../../generated/prisma/client.js';

import { AppError } from '../../../common/errors/app-error.js';
import type { AuditRequestContext } from '../../../common/http/request-context.js';
import { env } from '../../../config/env.js';
import { prisma } from '../../../lib/prisma.js';
import {
  safelyDeleteCloudinaryImage,
  uploadEventImage,
  type UploadedEventImage,
} from '../../media/cloudinary.service.js';
import { detectAvatarMimeType } from '../../media/image-signature.js';
import { requireEventManagerAccess } from '../permissions/event-permission.service.js';
import type { AddEventVideoInput, ReorderEventMediaInput } from './event-media.validation.js';

function createAuditFields(context: AuditRequestContext) {
  return {
    actorId: context.actorId,

    ...(context.requestId
      ? {
          requestId: context.requestId,
        }
      : {}),

    ...(context.ipAddress
      ? {
          ipAddress: context.ipAddress,
        }
      : {}),

    ...(context.userAgent
      ? {
          userAgent: context.userAgent,
        }
      : {}),
  };
}

async function getMediaSummary(eventId: string) {
  return prisma.eventMedia.aggregate({
    where: {
      eventId,
    },

    _count: {
      _all: true,
    },

    _max: {
      sortOrder: true,
    },
  });
}

function createImageAltText(
  file: Express.Multer.File,
  suppliedAltText: string | undefined,
  index: number,
  totalFiles: number,
): string {
  if (suppliedAltText) {
    if (totalFiles === 1) {
      return suppliedAltText;
    }

    return `${suppliedAltText} ${index + 1}`.slice(0, 180);
  }

  const originalName = file.originalname
    .replace(/\.[^.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .trim();

  return (originalName || `Event image ${index + 1}`).slice(0, 180);
}

async function cleanupUploadedImages(uploads: UploadedEventImage[]): Promise<void> {
  await Promise.all(uploads.map((upload) => safelyDeleteCloudinaryImage(upload.publicId)));
}

export async function listEventMedia(eventId: string, userId: string) {
  await requireEventManagerAccess(eventId, userId);

  return prisma.eventMedia.findMany({
    where: {
      eventId,
    },

    orderBy: {
      sortOrder: 'asc',
    },
  });
}

export async function uploadEventImages(
  eventId: string,
  userId: string,
  files: Express.Multer.File[],
  altText: string | undefined,
  context: AuditRequestContext,
) {
  await requireEventManagerAccess(eventId, userId);

  if (files.length === 0) {
    throw new AppError(422, 'Select at least one event image', 'EVENT_IMAGES_REQUIRED');
  }

  for (const file of files) {
    if (!detectAvatarMimeType(file.buffer)) {
      throw new AppError(
        422,
        'One or more uploaded files are not valid JPEG, PNG, or WebP images',
        'INVALID_EVENT_IMAGE_SIGNATURE',
      );
    }
  }

  const summary = await getMediaSummary(eventId);

  const currentCount = summary._count._all;

  if (currentCount + files.length > env.EVENT_MEDIA_MAX_ITEMS) {
    throw new AppError(
      409,
      `An event can contain no more than ${env.EVENT_MEDIA_MAX_ITEMS} media items`,
      'EVENT_MEDIA_LIMIT_REACHED',
    );
  }

  const startingPosition = (summary._max.sortOrder ?? -1) + 1;

  const uploadedImages: UploadedEventImage[] = [];

  try {
    for (const file of files) {
      const uploaded = await uploadEventImage(file.buffer, eventId);

      uploadedImages.push(uploaded);
    }
  } catch {
    await cleanupUploadedImages(uploadedImages);

    throw new AppError(
      502,
      'One or more event images could not be uploaded',
      'EVENT_IMAGE_UPLOAD_FAILED',
    );
  }

  try {
    return await prisma.$transaction(async (transaction) => {
      const createdMedia = [];

      for (let index = 0; index < uploadedImages.length; index += 1) {
        const upload = uploadedImages[index];

        const sourceFile = files[index];

        if (!upload || !sourceFile) {
          throw new Error('Uploaded media mapping failed');
        }

        const media = await transaction.eventMedia.create({
          data: {
            eventId,

            type: MediaType.IMAGE,

            url: upload.secureUrl,

            publicId: upload.publicId,

            altText: createImageAltText(sourceFile, altText, index, files.length),

            sortOrder: startingPosition + index,
          },
        });

        createdMedia.push(media);
      }

      const event = await transaction.event.findUniqueOrThrow({
        where: {
          id: eventId,
        },

        select: {
          coverImageUrl: true,
        },
      });

      let coverImageUrl = event.coverImageUrl;

      if (!coverImageUrl && createdMedia[0]) {
        coverImageUrl = createdMedia[0].url;

        await transaction.event.update({
          where: {
            id: eventId,
          },

          data: {
            coverImageUrl,
          },
        });
      }

      await transaction.auditLog.create({
        data: {
          ...createAuditFields(context),

          action: 'EVENT_IMAGES_UPLOADED',

          entityType: 'Event',

          entityId: eventId,

          metadata: {
            uploadedImages: createdMedia.length,

            mediaIds: createdMedia.map((media) => media.id),
          },
        },
      });

      return {
        media: createdMedia,
        coverImageUrl,
      };
    });
  } catch (error) {
    await cleanupUploadedImages(uploadedImages);

    throw error;
  }
}

export async function addEventVideo(
  eventId: string,
  userId: string,
  input: AddEventVideoInput,
  context: AuditRequestContext,
) {
  await requireEventManagerAccess(eventId, userId);

  const summary = await getMediaSummary(eventId);

  if (summary._count._all >= env.EVENT_MEDIA_MAX_ITEMS) {
    throw new AppError(
      409,
      `An event can contain no more than ${env.EVENT_MEDIA_MAX_ITEMS} media items`,
      'EVENT_MEDIA_LIMIT_REACHED',
    );
  }

  return prisma.$transaction(async (transaction) => {
    const media = await transaction.eventMedia.create({
      data: {
        eventId,

        type: MediaType.VIDEO,

        url: input.url,

        altText: input.altText,

        sortOrder: (summary._max.sortOrder ?? -1) + 1,
      },
    });

    await transaction.auditLog.create({
      data: {
        ...createAuditFields(context),

        action: 'EVENT_VIDEO_ADDED',

        entityType: 'Event',

        entityId: eventId,

        metadata: {
          mediaId: media.id,

          url: media.url,
        },
      },
    });

    return media;
  });
}

export async function reorderEventMedia(
  eventId: string,
  userId: string,
  input: ReorderEventMediaInput,
  context: AuditRequestContext,
) {
  await requireEventManagerAccess(eventId, userId);

  const existingMedia = await prisma.eventMedia.findMany({
    where: {
      eventId,
    },

    select: {
      id: true,
      sortOrder: true,
    },
  });

  const existingIds = new Set(existingMedia.map((media) => media.id));

  const submittedIds = new Set(input.items.map((item) => item.mediaId));

  if (
    existingIds.size !== submittedIds.size ||
    [...existingIds].some((id) => !submittedIds.has(id))
  ) {
    throw new AppError(
      422,
      'The media ordering must contain every event media item exactly once',
      'INCOMPLETE_MEDIA_ORDER',
    );
  }

  const maximumCurrentPosition = existingMedia.reduce(
    (currentMaximum, media) => Math.max(currentMaximum, media.sortOrder),
    -1,
  );

  const temporaryOffset = maximumCurrentPosition + existingMedia.length + 1000;

  return prisma.$transaction(async (transaction) => {
    for (let index = 0; index < input.items.length; index += 1) {
      const item = input.items[index];

      if (!item) {
        continue;
      }

      await transaction.eventMedia.update({
        where: {
          id: item.mediaId,
        },

        data: {
          sortOrder: temporaryOffset + index,
        },
      });
    }

    for (const item of input.items) {
      await transaction.eventMedia.update({
        where: {
          id: item.mediaId,
        },

        data: {
          sortOrder: item.sortOrder,
        },
      });
    }

    await transaction.auditLog.create({
      data: {
        ...createAuditFields(context),

        action: 'EVENT_MEDIA_REORDERED',

        entityType: 'Event',

        entityId: eventId,

        metadata: {
          order: input.items,
        },
      },
    });

    return transaction.eventMedia.findMany({
      where: {
        eventId,
      },

      orderBy: {
        sortOrder: 'asc',
      },
    });
  });
}

export async function setEventCoverImage(
  eventId: string,
  mediaId: string,
  userId: string,
  context: AuditRequestContext,
) {
  await requireEventManagerAccess(eventId, userId);

  const media = await prisma.eventMedia.findFirst({
    where: {
      id: mediaId,
      eventId,
      type: MediaType.IMAGE,
    },
  });

  if (!media) {
    throw new AppError(404, 'The event image was not found', 'EVENT_IMAGE_NOT_FOUND');
  }

  await prisma.$transaction(async (transaction) => {
    await transaction.event.update({
      where: {
        id: eventId,
      },

      data: {
        coverImageUrl: media.url,
      },
    });

    await transaction.auditLog.create({
      data: {
        ...createAuditFields(context),

        action: 'EVENT_COVER_IMAGE_CHANGED',

        entityType: 'Event',

        entityId: eventId,

        metadata: {
          mediaId: media.id,
        },
      },
    });
  });

  return {
    mediaId: media.id,
    coverImageUrl: media.url,
  };
}

export async function deleteEventMedia(
  eventId: string,
  mediaId: string,
  userId: string,
  context: AuditRequestContext,
) {
  await requireEventManagerAccess(eventId, userId);

  const media = await prisma.eventMedia.findFirst({
    where: {
      id: mediaId,
      eventId,
    },

    select: {
      id: true,
      type: true,
      url: true,
      publicId: true,

      event: {
        select: {
          coverImageUrl: true,
        },
      },
    },
  });

  if (!media) {
    throw new AppError(404, 'The event media item was not found', 'EVENT_MEDIA_NOT_FOUND');
  }

  const replacementImage =
    media.event.coverImageUrl === media.url
      ? await prisma.eventMedia.findFirst({
          where: {
            eventId,

            id: {
              not: media.id,
            },

            type: MediaType.IMAGE,
          },

          orderBy: {
            sortOrder: 'asc',
          },

          select: {
            url: true,
          },
        })
      : null;

  await prisma.$transaction(async (transaction) => {
    await transaction.eventMedia.delete({
      where: {
        id: media.id,
      },
    });

    if (media.event.coverImageUrl === media.url) {
      await transaction.event.update({
        where: {
          id: eventId,
        },

        data: {
          coverImageUrl: replacementImage?.url ?? null,
        },
      });
    }

    await transaction.auditLog.create({
      data: {
        ...createAuditFields(context),

        action: 'EVENT_MEDIA_DELETED',

        entityType: 'Event',

        entityId: eventId,

        metadata: {
          mediaId: media.id,

          mediaType: media.type,
        },
      },
    });
  });

  if (media.publicId) {
    await safelyDeleteCloudinaryImage(media.publicId);
  }

  return {
    mediaId: media.id,

    coverImageUrl:
      media.event.coverImageUrl === media.url
        ? (replacementImage?.url ?? null)
        : media.event.coverImageUrl,
  };
}
