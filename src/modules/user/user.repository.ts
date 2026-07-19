import {
    Prisma,
} from '../../generated/prisma/client.js';

import {
    prisma,
} from '../../lib/prisma.js';

export const privateProfileSelect = {
    id: true,
    email: true,
    role: true,
    status: true,
    emailVerifiedAt: true,
    createdAt: true,
    updatedAt: true,

    profile: {
        select: {
            username: true,
            displayName: true,
            bio: true,
            avatarUrl: true,
            avatarPublicId: true,
            phone: true,
            city: true,
            countryCode: true,
            websiteUrl: true,
            timezone: true,
            updatedAt: true,
        },
    },

    notificationPreference: {
        select: {
            inAppEnabled: true,
            emailInvitations: true,
            emailRegistrationUpdates:
                true,
            emailEventReminders: true,
            emailMarketing: true,
        },
    },

    oauthAccounts: {
        select: {
            provider: true,
            providerEmail: true,
            createdAt: true,
        },
    },
} satisfies Prisma.UserSelect;

export type PrivateProfileRecord =
    Prisma.UserGetPayload<{
        select:
        typeof privateProfileSelect;
    }>;

export function findPrivateProfile(
    userId: string,
): Promise<
    PrivateProfileRecord | null
> {
    return prisma.user.findFirst({
        where: {
            id: userId,
            deletedAt: null,
        },

        select: privateProfileSelect,
    });
}