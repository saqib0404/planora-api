import { Prisma } from '../../generated/prisma/client.js';

export const reportResponseSelect = {
  id: true,
  reporterId: true,
  targetType: true,
  eventId: true,
  reviewId: true,
  reportedUserId: true,
  reasonCategory: true,
  description: true,
  status: true,
  targetSnapshot: true,
  assignedToId: true,
  assignedAt: true,
  resolvedById: true,
  resolutionAction: true,
  resolutionNote: true,
  resolvedAt: true,
  createdAt: true,
  updatedAt: true,

  reporter: {
    select: {
      id: true,
      email: true,

      profile: {
        select: {
          username: true,
          displayName: true,
          avatarUrl: true,
        },
      },
    },
  },

  assignedTo: {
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

  resolvedBy: {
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

  moderationActions: {
    orderBy: {
      createdAt: 'asc',
    },

    select: {
      id: true,
      actionType: true,
      targetType: true,
      reason: true,
      metadata: true,
      createdAt: true,

      moderator: {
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
    },
  },
} satisfies Prisma.ContentReportSelect;

export const myReportSelect = {
  id: true,
  targetType: true,
  reasonCategory: true,
  description: true,
  status: true,
  targetSnapshot: true,
  resolutionAction: true,
  resolutionNote: true,
  resolvedAt: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.ContentReportSelect;

export const moderationActionSelect = {
  id: true,
  reportId: true,
  moderatorId: true,
  actionType: true,
  targetType: true,
  eventId: true,
  reviewId: true,
  targetUserId: true,
  reason: true,
  metadata: true,
  createdAt: true,

  moderator: {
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
} satisfies Prisma.ModerationActionSelect;
