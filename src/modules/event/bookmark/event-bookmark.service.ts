import { EventStatus, EventVisibility, Prisma } from '../../../generated/prisma/client.js';

import { AppError } from '../../../common/errors/app-error.js';
import { createPaginationMetadata } from '../../../common/pagination/pagination.js';
import { prisma } from '../../../lib/prisma.js';
import { eventCardSelect } from '../event.select.js';

const bookmarkedEventSelect = {
  ...eventCardSelect,
  status: true,
} satisfies Prisma.EventSelect;

async function requireBookmarkableEvent(eventId: string): Promise<void> {
  const event = await prisma.event.findFirst({
    where: {
      id: eventId,

      status: EventStatus.PUBLISHED,

      visibility: EventVisibility.PUBLIC,

      deletedAt: null,
    },

    select: {
      id: true,
    },
  });

  if (!event) {
    throw new AppError(404, 'The public event was not found', 'PUBLIC_EVENT_NOT_FOUND');
  }
}

export async function addBookmark(eventId: string, userId: string) {
  await requireBookmarkableEvent(eventId);

  const existing = await prisma.eventBookmark.findUnique({
    where: {
      eventId_userId: {
        eventId,
        userId,
      },
    },
  });

  if (existing) {
    return {
      bookmark: existing,
      alreadyBookmarked: true,
    };
  }

  const bookmark = await prisma.eventBookmark.create({
    data: {
      eventId,
      userId,
    },
  });

  return {
    bookmark,
    alreadyBookmarked: false,
  };
}

export async function removeBookmark(eventId: string, userId: string) {
  const result = await prisma.eventBookmark.deleteMany({
    where: {
      eventId,
      userId,
    },
  });

  return {
    alreadyRemoved: result.count === 0,
  };
}

export async function getBookmarkState(eventId: string, userId: string) {
  const bookmark = await prisma.eventBookmark.findUnique({
    where: {
      eventId_userId: {
        eventId,
        userId,
      },
    },

    select: {
      id: true,
      createdAt: true,
    },
  });

  return {
    bookmarked: bookmark !== null,

    bookmark,
  };
}

export async function listBookmarks(userId: string, page: number, limit: number) {
  const where: Prisma.EventBookmarkWhereInput = {
    userId,

    event: {
      deletedAt: null,
    },
  };

  const skip = (page - 1) * limit;

  const [bookmarks, totalItems] = await prisma.$transaction([
    prisma.eventBookmark.findMany({
      where,
      skip,
      take: limit,

      orderBy: {
        createdAt: 'desc',
      },

      select: {
        id: true,
        createdAt: true,

        event: {
          select: bookmarkedEventSelect,
        },
      },
    }),

    prisma.eventBookmark.count({
      where,
    }),
  ]);

  return {
    bookmarks,

    pagination: createPaginationMetadata(page, limit, totalItems),
  };
}
