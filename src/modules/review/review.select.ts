import { Prisma } from '../../generated/prisma/client.js';

export const publicReviewSelect = {
  id: true,
  rating: true,
  title: true,
  body: true,
  status: true,
  createdAt: true,
  updatedAt: true,

  user: {
    select: {
      id: true,

      profile: {
        select: {
          username: true,
          displayName: true,
          avatarUrl: true,
        },
      },
    },
  },
} satisfies Prisma.ReviewSelect;

export const reviewResponseSelect = {
  id: true,
  eventId: true,
  registrationId: true,
  userId: true,
  rating: true,
  title: true,
  body: true,
  status: true,
  moderationReason: true,
  moderatedAt: true,
  createdAt: true,
  updatedAt: true,

  user: {
    select: {
      id: true,

      profile: {
        select: {
          username: true,
          displayName: true,
          avatarUrl: true,
        },
      },
    },
  },

  event: {
    select: {
      id: true,
      title: true,
      slug: true,
      coverImageUrl: true,
      startAt: true,
      endAt: true,
      timezone: true,
      averageRating: true,
      reviewCount: true,
    },
  },
} satisfies Prisma.ReviewSelect;

export const myReviewSelect = {
  id: true,
  rating: true,
  title: true,
  body: true,
  status: true,
  moderationReason: true,
  moderatedAt: true,
  createdAt: true,
  updatedAt: true,

  event: {
    select: {
      id: true,
      title: true,
      slug: true,
      coverImageUrl: true,
      startAt: true,
      endAt: true,
      timezone: true,
      averageRating: true,
      reviewCount: true,
    },
  },
} satisfies Prisma.ReviewSelect;

export const moderationReviewSelect = {
  id: true,
  eventId: true,
  registrationId: true,
  rating: true,
  title: true,
  body: true,
  status: true,
  moderationReason: true,
  moderatedAt: true,
  createdAt: true,
  updatedAt: true,

  user: {
    select: {
      id: true,
      email: true,
      status: true,

      profile: {
        select: {
          username: true,
          displayName: true,
          avatarUrl: true,
        },
      },
    },
  },

  event: {
    select: {
      id: true,
      title: true,
      slug: true,
      status: true,
      visibility: true,
      startAt: true,
      endAt: true,
      organizerId: true,
      averageRating: true,
      reviewCount: true,
    },
  },

  moderatedBy: {
    select: {
      id: true,
      email: true,

      profile: {
        select: {
          displayName: true,
        },
      },
    },
  },
} satisfies Prisma.ReviewSelect;
