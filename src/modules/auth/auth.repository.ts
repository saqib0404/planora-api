import {
    Prisma,
} from '../../generated/prisma/client.js';
import { prisma } from '../../lib/prisma.js';

export const authUserSelect = {
    id: true,
    email: true,
    role: true,
    status: true,
    emailVerifiedAt: true,
    createdAt: true,

    profile: {
        select: {
            username: true,
            displayName: true,
            avatarUrl: true,
            city: true,
            countryCode: true,
        },
    },
} satisfies Prisma.UserSelect;

export const credentialUserSelect = {
    ...authUserSelect,
    passwordHash: true,
    deletedAt: true,
} satisfies Prisma.UserSelect;

export type AuthUserRecord =
    Prisma.UserGetPayload<{
        select: typeof authUserSelect;
    }>;

export type CredentialUserRecord =
    Prisma.UserGetPayload<{
        select: typeof credentialUserSelect;
    }>;

export function findCredentialUserByEmail(
    email: string,
): Promise<CredentialUserRecord | null> {
    return prisma.user.findUnique({
        where: {
            email,
        },

        select: credentialUserSelect,
    });
}

export function findAuthUserById(
    userId: string,
): Promise<AuthUserRecord | null> {
    return prisma.user.findUnique({
        where: {
            id: userId,
        },

        select: authUserSelect,
    });
}

export async function checkIdentityAvailability(
    email: string,
    username: string,
): Promise<{
    emailTaken: boolean;
    usernameTaken: boolean;
}> {
    const [
        existingEmail,
        existingUsername,
    ] = await Promise.all([
        prisma.user.findUnique({
            where: {
                email,
            },

            select: {
                id: true,
            },
        }),

        prisma.userProfile.findUnique({
            where: {
                username,
            },

            select: {
                id: true,
            },
        }),
    ]);

    return {
        emailTaken: existingEmail !== null,
        usernameTaken: existingUsername !== null,
    };
}