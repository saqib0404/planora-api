import {
    Prisma,
} from '../../generated/prisma/client.js';

export const attendeeRegistrationSelect = {
    id: true,
    registrationCode: true,
    status: true,
    source: true,
    waitlistPosition: true,
    paymentExpiresAt: true,
    requestedAt: true,
    reviewedAt: true,
    reviewNote: true,
    cancelledAt: true,
    cancellationReason: true,
    bannedAt: true,
    banReason: true,
    updatedAt: true,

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

    ticket: {
        select: {
            id: true,
            ticketNumber: true,
            status: true,
            issuedAt: true,
            expiresAt: true,
        },
    },
} satisfies Prisma.EventRegistrationSelect;

export const organizerRegistrationSelect = {
    id: true,
    registrationCode: true,
    status: true,
    source: true,
    waitlistPosition: true,
    paymentExpiresAt: true,
    requestedAt: true,
    reviewedAt: true,
    reviewNote: true,
    cancelledAt: true,
    cancellationReason: true,
    bannedAt: true,
    banReason: true,
    createdAt: true,
    updatedAt: true,

    user: {
        select: {
            id: true,
            email: true,
            emailVerifiedAt: true,
            status: true,

            profile: {
                select: {
                    username: true,
                    displayName: true,
                    avatarUrl: true,
                    city: true,
                    countryCode: true,
                },
            },
        },
    },

    reviewedBy: {
        select: {
            id: true,

            profile: {
                select: {
                    displayName: true,
                },
            },
        },
    },

    bannedBy: {
        select: {
            id: true,

            profile: {
                select: {
                    displayName: true,
                },
            },
        },
    },

    _count: {
        select: {
            payments: true,
        },
    },
} satisfies Prisma.EventRegistrationSelect;