import {
    Prisma,
    RegistrationStatus,
} from '../../generated/prisma/client.js';

export const eventCardSelect = {
    id: true,
    title: true,
    slug: true,
    summary: true,
    startAt: true,
    endAt: true,
    timezone: true,
    format: true,
    visibility: true,
    pricingType: true,
    fee: true,
    currency: true,
    capacity: true,
    locationLabel: true,
    city: true,
    countryCode: true,
    coverImageUrl: true,
    isFeatured: true,

    category: {
        select: {
            id: true,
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

    _count: {
        select: {
            registrations: {
                where: {
                    status:
                        RegistrationStatus.APPROVED,
                },
            },
        },
    },
} satisfies Prisma.EventSelect;

export const ownerEventSelect = {
    id: true,
    organizerId: true,
    categoryId: true,
    title: true,
    slug: true,
    summary: true,
    description: true,
    status: true,
    visibility: true,
    format: true,
    pricingType: true,
    fee: true,
    currency: true,
    capacity: true,
    waitlistEnabled: true,
    approvalRequired: true,
    registrationOpensAt: true,
    registrationClosesAt: true,
    startAt: true,
    endAt: true,
    timezone: true,
    locationLabel: true,
    city: true,
    countryCode: true,
    latitude: true,
    longitude: true,
    coverImageUrl: true,
    isFeatured: true,
    publishedAt: true,
    cancelledAt: true,
    cancellationReason: true,
    completedAt: true,
    version: true,
    createdAt: true,
    updatedAt: true,
    deletedAt: true,

    category: {
        select: {
            id: true,
            name: true,
            slug: true,
            icon: true,
            isActive: true,
        },
    },

    accessDetail: true,

    media: {
        orderBy: {
            sortOrder: 'asc',
        },
    },

    _count: {
        select: {
            registrations: true,
            invitations: true,
            staff: true,
            checklist: true,
            bookmarks: true,
        },
    },
} satisfies Prisma.EventSelect;

export const publicEventDetailSelect = {
    id: true,
    title: true,
    slug: true,
    summary: true,
    description: true,
    startAt: true,
    endAt: true,
    timezone: true,
    format: true,
    visibility: true,
    pricingType: true,
    fee: true,
    currency: true,
    capacity: true,
    waitlistEnabled: true,
    approvalRequired: true,
    registrationOpensAt: true,
    registrationClosesAt: true,
    locationLabel: true,
    city: true,
    countryCode: true,
    latitude: true,
    longitude: true,
    coverImageUrl: true,
    publishedAt: true,

    category: {
        select: {
            id: true,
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
                    bio: true,
                    avatarUrl: true,
                    city: true,
                    countryCode: true,
                    websiteUrl: true,
                },
            },
        },
    },

    media: {
        orderBy: {
            sortOrder: 'asc',
        },

        select: {
            id: true,
            type: true,
            url: true,
            altText: true,
            sortOrder: true,
        },
    },

    _count: {
        select: {
            registrations: {
                where: {
                    status:
                        RegistrationStatus.APPROVED,
                },
            },
        },
    },
} satisfies Prisma.EventSelect;