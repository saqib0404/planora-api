import { Prisma } from '../../generated/prisma/client.js';

export const organizerInvitationSelect = {
  id: true,
  inviteeEmail: true,
  inviteeId: true,
  status: true,
  expiresAt: true,
  respondedAt: true,
  createdAt: true,
  updatedAt: true,

  invitee: {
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

  inviter: {
    select: {
      id: true,

      profile: {
        select: {
          displayName: true,
        },
      },
    },
  },

  registration: {
    select: {
      id: true,
      registrationCode: true,
      status: true,
      requestedAt: true,
    },
  },
} satisfies Prisma.EventInvitationSelect;

export const attendeeInvitationSelect = {
  id: true,
  inviteeEmail: true,
  status: true,
  expiresAt: true,
  respondedAt: true,
  createdAt: true,

  event: {
    select: {
      id: true,
      title: true,
      slug: true,
      summary: true,
      status: true,
      visibility: true,
      format: true,
      pricingType: true,
      fee: true,
      currency: true,
      startAt: true,
      endAt: true,
      timezone: true,
      locationLabel: true,
      city: true,
      countryCode: true,
      coverImageUrl: true,

      category: {
        select: {
          name: true,
          slug: true,
          icon: true,
        },
      },

      organizer: {
        select: {
          profile: {
            select: {
              username: true,
              displayName: true,
              avatarUrl: true,
            },
          },
        },
      },
    },
  },

  registration: {
    select: {
      id: true,
      registrationCode: true,
      status: true,
      paymentExpiresAt: true,
    },
  },
} satisfies Prisma.EventInvitationSelect;
