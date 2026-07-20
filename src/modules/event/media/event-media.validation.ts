import { z } from 'zod';

export const eventMediaEventParamSchema = z.object({
  eventId: z.string().uuid('The event ID must be a valid UUID'),
});

export const eventMediaItemParamSchema = z.object({
  eventId: z.string().uuid(),

  mediaId: z.string().uuid('The media ID must be a valid UUID'),
});

export const imageUploadMetadataSchema = z.object({
  altText: z.string().trim().min(2).max(180).optional(),
});

function isSupportedVideoUrl(value: string): boolean {
  try {
    const url = new URL(value);

    if (url.protocol !== 'https:') {
      return false;
    }

    const hostname = url.hostname.toLowerCase();

    return [
      'youtube.com',
      'www.youtube.com',
      'youtu.be',
      'vimeo.com',
      'www.vimeo.com',
      'player.vimeo.com',
    ].includes(hostname);
  } catch {
    return false;
  }
}

export const addEventVideoSchema = z.object({
  url: z.string().trim().url().max(1000).refine(isSupportedVideoUrl, {
    message: 'Video URL must use YouTube or Vimeo over HTTPS',
  }),

  altText: z.string().trim().min(2).max(180).nullable().default(null),
});

const mediaOrderItemSchema = z.object({
  mediaId: z.string().uuid(),

  sortOrder: z.number().int().min(0).max(100),
});

export const reorderEventMediaSchema = z
  .object({
    items: z.array(mediaOrderItemSchema).min(1).max(30),
  })
  .superRefine((input, context) => {
    const mediaIds = input.items.map((item) => item.mediaId);

    if (new Set(mediaIds).size !== mediaIds.length) {
      context.addIssue({
        code: z.ZodIssueCode.custom,

        path: ['items'],

        message: 'Each media item may appear only once',
      });
    }

    const positions = input.items
      .map((item) => item.sortOrder)
      .sort((first, second) => first - second);

    const isContiguous = positions.every((position, index) => position === index);

    if (!isContiguous) {
      context.addIssue({
        code: z.ZodIssueCode.custom,

        path: ['items'],

        message: 'Media positions must start at zero and remain contiguous',
      });
    }
  });

export type AddEventVideoInput = z.infer<typeof addEventVideoSchema>;

export type ReorderEventMediaInput = z.infer<typeof reorderEventMediaSchema>;
