import {
    randomBytes,
} from 'node:crypto';

import {
    OAuth2Client,
} from 'google-auth-library';

import {
    OAuthProvider,
    Prisma,
    UserStatus,
} from '../../generated/prisma/client.js';

import {
    AppError,
} from '../../common/errors/app-error.js';
import {
    env,
} from '../../config/env.js';
import {
    prisma,
} from '../../lib/prisma.js';
import {
    authUserSelect,
    type AuthUserRecord,
} from './auth.repository.js';
import {
    createAuthenticationResult,
} from './auth.service.js';
import type {
    AuthenticationResult,
    SessionMetadata,
} from './auth.types.js';
import {
    createRefreshSession,
} from './session.service.js';

const googleClient =
    new OAuth2Client(
        env.GOOGLE_CLIENT_ID,
    );

const googleAuthUserSelect = {
    ...authUserSelect,
    deletedAt: true,
} satisfies Prisma.UserSelect;

type GoogleAuthUserRecord =
    Prisma.UserGetPayload<{
        select:
        typeof googleAuthUserSelect;
    }>;

interface VerifiedGoogleIdentity {
    subject: string;
    email: string;
    displayName: string;
    avatarUrl?: string;
}

function assertActiveUser(
    user: {
        status: UserStatus;
        deletedAt: Date | null;
    },
): void {
    if (
        user.status !== UserStatus.ACTIVE ||
        user.deletedAt
    ) {
        throw new AppError(
            403,
            'This Planora account is not active',
            'ACCOUNT_INACTIVE',
        );
    }
}

function normalizeDisplayName(
    name: string | undefined,
    email: string,
): string {
    const fallbackName =
        email.split('@')[0] ??
        'Planora User';

    const normalizedName =
        name?.trim() || fallbackName;

    return normalizedName.slice(0, 100);
}

function createGeneratedUsername(
    displayName: string,
): string {
    const normalizedBase = displayName
        .normalize('NFKD')
        .replace(
            /[\u0300-\u036f]/g,
            '',
        )
        .toLowerCase()
        .replace(
            /[^a-z0-9]+/g,
            '-',
        )
        .replace(
            /^-+|-+$/g,
            '',
        )
        .slice(0, 18);

    const safeBase =
        normalizedBase.length >= 3
            ? normalizedBase
            : 'user';

    const suffix = randomBytes(4)
        .toString('hex');

    return `${safeBase}-${suffix}`;
}

async function verifyGoogleIdentity(
    idToken: string,
): Promise<VerifiedGoogleIdentity> {
    try {
        const ticket =
            await googleClient.verifyIdToken({
                idToken,
                audience:
                    env.GOOGLE_CLIENT_ID,
            });

        const payload =
            ticket.getPayload();

        if (
            !payload?.sub ||
            !payload.email ||
            payload.email_verified !== true
        ) {
            throw new AppError(
                401,
                'Google did not provide a verified identity',
                'UNVERIFIED_GOOGLE_IDENTITY',
            );
        }

        const email =
            payload.email
                .trim()
                .toLowerCase();

        const identity: VerifiedGoogleIdentity =
        {
            subject: payload.sub,

            email,

            displayName:
                normalizeDisplayName(
                    payload.name,
                    email,
                ),
        };

        if (payload.picture) {
            identity.avatarUrl =
                payload.picture;
        }

        return identity;
    } catch (error) {
        if (error instanceof AppError) {
            throw error;
        }

        throw new AppError(
            401,
            'The Google identity token is invalid or expired',
            'INVALID_GOOGLE_ID_TOKEN',
        );
    }
}

async function createExistingGoogleSession(
    userId: string,
    providerAccountId: string,
    providerEmail: string,
    metadata: SessionMetadata,
): Promise<AuthenticationResult> {
    const result =
        await prisma.$transaction(
            async (transaction) => {
                const user =
                    await transaction.user.update({
                        where: {
                            id: userId,
                        },

                        data: {
                            lastLoginAt:
                                new Date(),
                        },

                        select:
                            googleAuthUserSelect,
                    });

                assertActiveUser(user);

                await transaction.oAuthAccount.update({
                    where: {
                        provider_providerAccountId:
                        {
                            provider:
                                OAuthProvider.GOOGLE,

                            providerAccountId,
                        },
                    },

                    data: {
                        providerEmail,
                    },
                });

                const session =
                    await createRefreshSession(
                        transaction,
                        user.id,
                        metadata,
                    );

                return {
                    user,
                    session,
                };
            },
        );

    return createAuthenticationResult(
        result.user,
        result.session,
    );
}

async function createGoogleUser(
    identity: VerifiedGoogleIdentity,
    metadata: SessionMetadata,
): Promise<AuthenticationResult> {
    const username =
        createGeneratedUsername(
            identity.displayName,
        );

    try {
        const result =
            await prisma.$transaction(
                async (transaction) => {
                    const user =
                        await transaction.user.create({
                            data: {
                                email:
                                    identity.email,

                                emailVerifiedAt:
                                    new Date(),

                                profile: {
                                    create: {
                                        username,

                                        displayName:
                                            identity.displayName,

                                        ...(identity.avatarUrl
                                            ? {
                                                avatarUrl:
                                                    identity.avatarUrl,
                                            }
                                            : {}),
                                    },
                                },

                                notificationPreference: {
                                    create: {},
                                },

                                oauthAccounts: {
                                    create: {
                                        provider:
                                            OAuthProvider.GOOGLE,

                                        providerAccountId:
                                            identity.subject,

                                        providerEmail:
                                            identity.email,
                                    },
                                },
                            },

                            select:
                                googleAuthUserSelect,
                        });

                    const session =
                        await createRefreshSession(
                            transaction,
                            user.id,
                            metadata,
                        );

                    await transaction.auditLog.create({
                        data: {
                            actorId: user.id,

                            action:
                                'AUTH_GOOGLE_ACCOUNT_CREATED',

                            entityType:
                                'User',

                            entityId:
                                user.id,

                            ...(metadata.ipAddress
                                ? {
                                    ipAddress:
                                        metadata.ipAddress,
                                }
                                : {}),

                            ...(metadata.userAgent
                                ? {
                                    userAgent:
                                        metadata.userAgent,
                                }
                                : {}),
                        },
                    });

                    return {
                        user,
                        session,
                    };
                },
            );

        return createAuthenticationResult(
            result.user,
            result.session,
        );
    } catch (error) {
        if (
            error instanceof
            Prisma.PrismaClientKnownRequestError &&
            error.code === 'P2002'
        ) {
            throw new AppError(
                409,
                'A Planora or Google account already uses this identity',
                'GOOGLE_IDENTITY_CONFLICT',
            );
        }

        throw error;
    }
}

export async function authenticateWithGoogle(
    idToken: string,
    metadata: SessionMetadata,
): Promise<AuthenticationResult> {
    const identity =
        await verifyGoogleIdentity(
            idToken,
        );

    const existingGoogleAccount =
        await prisma.oAuthAccount.findUnique({
            where: {
                provider_providerAccountId:
                {
                    provider:
                        OAuthProvider.GOOGLE,

                    providerAccountId:
                        identity.subject,
                },
            },

            select: {
                userId: true,

                user: {
                    select:
                        googleAuthUserSelect,
                },
            },
        });

    if (existingGoogleAccount) {
        assertActiveUser(
            existingGoogleAccount.user,
        );

        return createExistingGoogleSession(
            existingGoogleAccount.userId,
            identity.subject,
            identity.email,
            metadata,
        );
    }

    const existingEmailAccount =
        await prisma.user.findUnique({
            where: {
                email: identity.email,
            },

            select: {
                id: true,
            },
        });

    if (existingEmailAccount) {
        throw new AppError(
            409,
            'A Planora account already exists with this email. Sign in normally and connect Google from account settings.',
            'GOOGLE_ACCOUNT_LINK_REQUIRED',
        );
    }

    return createGoogleUser(
        identity,
        metadata,
    );
}

export async function linkGoogleAccount(
    userId: string,
    idToken: string,
    metadata: SessionMetadata,
): Promise<{
    alreadyLinked: boolean;
}> {
    const identity =
        await verifyGoogleIdentity(
            idToken,
        );

    const user =
        await prisma.user.findUnique({
            where: {
                id: userId,
            },

            select: {
                id: true,
                email: true,
                status: true,
                deletedAt: true,
                emailVerifiedAt: true,
            },
        });

    if (!user) {
        throw new AppError(
            404,
            'The authenticated user does not exist',
            'USER_NOT_FOUND',
        );
    }

    assertActiveUser(user);

    if (identity.email !== user.email) {
        throw new AppError(
            409,
            'The Google email must match the Planora account email',
            'GOOGLE_EMAIL_MISMATCH',
        );
    }

    const identityAccount =
        await prisma.oAuthAccount.findUnique({
            where: {
                provider_providerAccountId:
                {
                    provider:
                        OAuthProvider.GOOGLE,

                    providerAccountId:
                        identity.subject,
                },
            },

            select: {
                id: true,
                userId: true,
            },
        });

    if (identityAccount) {
        if (
            identityAccount.userId ===
            user.id
        ) {
            await prisma.oAuthAccount.update({
                where: {
                    id: identityAccount.id,
                },

                data: {
                    providerEmail:
                        identity.email,
                },
            });

            return {
                alreadyLinked: true,
            };
        }

        throw new AppError(
            409,
            'This Google account is already connected to another Planora account',
            'GOOGLE_ACCOUNT_ALREADY_LINKED',
        );
    }

    const currentGoogleAccount =
        await prisma.oAuthAccount.findUnique({
            where: {
                userId_provider: {
                    userId: user.id,
                    provider:
                        OAuthProvider.GOOGLE,
                },
            },

            select: {
                id: true,
            },
        });

    if (currentGoogleAccount) {
        throw new AppError(
            409,
            'A different Google identity is already connected to this account',
            'DIFFERENT_GOOGLE_ACCOUNT_LINKED',
        );
    }

    await prisma.$transaction(
        async (transaction) => {
            await transaction.oAuthAccount.create({
                data: {
                    userId: user.id,

                    provider:
                        OAuthProvider.GOOGLE,

                    providerAccountId:
                        identity.subject,

                    providerEmail:
                        identity.email,
                },
            });

            if (!user.emailVerifiedAt) {
                await transaction.user.update({
                    where: {
                        id: user.id,
                    },

                    data: {
                        emailVerifiedAt:
                            new Date(),
                    },
                });
            }

            await transaction.auditLog.create({
                data: {
                    actorId: user.id,

                    action:
                        'AUTH_GOOGLE_ACCOUNT_LINKED',

                    entityType:
                        'User',

                    entityId:
                        user.id,

                    ...(metadata.ipAddress
                        ? {
                            ipAddress:
                                metadata.ipAddress,
                        }
                        : {}),

                    ...(metadata.userAgent
                        ? {
                            userAgent:
                                metadata.userAgent,
                        }
                        : {}),
                },
            });
        },
    );

    return {
        alreadyLinked: false,
    };
}

export async function unlinkGoogleAccount(
    userId: string,
    metadata: SessionMetadata,
): Promise<{
    alreadyUnlinked: boolean;
}> {
    const user =
        await prisma.user.findUnique({
            where: {
                id: userId,
            },

            select: {
                id: true,
                passwordHash: true,

                oauthAccounts: {
                    where: {
                        provider:
                            OAuthProvider.GOOGLE,
                    },

                    select: {
                        id: true,
                    },

                    take: 1,
                },
            },
        });

    if (!user) {
        throw new AppError(
            404,
            'The authenticated user does not exist',
            'USER_NOT_FOUND',
        );
    }

    const googleAccount =
        user.oauthAccounts[0];

    if (!googleAccount) {
        return {
            alreadyUnlinked: true,
        };
    }

    if (!user.passwordHash) {
        throw new AppError(
            400,
            'Create a Planora password before disconnecting Google',
            'PASSWORD_REQUIRED_BEFORE_UNLINK',
        );
    }

    await prisma.$transaction(
        async (transaction) => {
            await transaction.oAuthAccount.delete({
                where: {
                    id: googleAccount.id,
                },
            });

            await transaction.auditLog.create({
                data: {
                    actorId: user.id,

                    action:
                        'AUTH_GOOGLE_ACCOUNT_UNLINKED',

                    entityType:
                        'User',

                    entityId:
                        user.id,

                    ...(metadata.ipAddress
                        ? {
                            ipAddress:
                                metadata.ipAddress,
                        }
                        : {}),

                    ...(metadata.userAgent
                        ? {
                            userAgent:
                                metadata.userAgent,
                        }
                        : {}),
                },
            });
        },
    );

    return {
        alreadyUnlinked: false,
    };
}