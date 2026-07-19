import {
    Prisma,
    UserRole,
    UserStatus,
} from '../../generated/prisma/client.js';

import {
    AppError,
} from '../../common/errors/app-error.js';
import {
    prisma,
} from '../../lib/prisma.js';
import {
    SESSION_REVOCATION_REASON,
} from '../auth/auth.constants.js';
import type {
    UserAuditContext,
} from './user.types.js';
import type {
    AdminUserListQuery,
    UpdateUserRoleInput,
    UpdateUserStatusInput,
} from './user.validation.js';

function createAuditFields(
    context: UserAuditContext,
) {
    return {
        actorId: context.actorId,

        ...(context.requestId
            ? {
                requestId:
                    context.requestId,
            }
            : {}),

        ...(context.ipAddress
            ? {
                ipAddress:
                    context.ipAddress,
            }
            : {}),

        ...(context.userAgent
            ? {
                userAgent:
                    context.userAgent,
            }
            : {}),
    };
}

async function requireTargetUser(
    userId: string,
) {
    const user =
        await prisma.user.findUnique({
            where: {
                id: userId,
            },

            select: {
                id: true,
                email: true,
                role: true,
                status: true,
                deletedAt: true,

                profile: {
                    select: {
                        username: true,
                        displayName: true,
                        avatarUrl: true,
                    },
                },
            },
        });

    if (!user) {
        throw new AppError(
            404,
            'The user was not found',
            'USER_NOT_FOUND',
        );
    }

    return user;
}

async function ensureAnotherActiveAdministrator(
    excludedUserId: string,
): Promise<void> {
    const administratorCount =
        await prisma.user.count({
            where: {
                id: {
                    not: excludedUserId,
                },

                role: UserRole.ADMIN,
                status: UserStatus.ACTIVE,
                deletedAt: null,
            },
        });

    if (
        administratorCount === 0
    ) {
        throw new AppError(
            409,
            'The last active administrator cannot be removed or demoted',
            'LAST_ACTIVE_ADMIN_REQUIRED',
        );
    }
}

export async function listAdministrativeUsers(
    input: AdminUserListQuery,
) {
    const where:
        Prisma.UserWhereInput =
    {
        ...(input.includeDeleted
            ? {}
            : {
                deletedAt: null,
            }),

        ...(input.role
            ? {
                role: input.role,
            }
            : {}),

        ...(input.status
            ? {
                status:
                    input.status,
            }
            : {}),

        ...(input.search
            ? {
                OR: [
                    {
                        email: {
                            contains:
                                input.search,

                            mode:
                                'insensitive',
                        },
                    },
                    {
                        profile: {
                            is: {
                                username: {
                                    contains:
                                        input.search,

                                    mode:
                                        'insensitive',
                                },
                            },
                        },
                    },
                    {
                        profile: {
                            is: {
                                displayName: {
                                    contains:
                                        input.search,

                                    mode:
                                        'insensitive',
                                },
                            },
                        },
                    },
                ],
            }
            : {}),
    };

    const skip =
        (input.page - 1) *
        input.limit;

    const orderBy:
        Prisma.UserOrderByWithRelationInput =
    {
        [input.sortBy]:
            input.sortOrder,
    };

    const [
        users,
        totalItems,
    ] = await prisma.$transaction([
        prisma.user.findMany({
            where,
            skip,
            take: input.limit,
            orderBy,

            select: {
                id: true,
                email: true,
                role: true,
                status: true,
                emailVerifiedAt: true,
                lastLoginAt: true,
                createdAt: true,
                deletedAt: true,

                profile: {
                    select: {
                        username: true,
                        displayName: true,
                        avatarUrl: true,
                        city: true,
                        countryCode: true,
                    },
                },

                _count: {
                    select: {
                        organizedEvents: true,
                        registrations: true,
                    },
                },
            },
        }),

        prisma.user.count({
            where,
        }),
    ]);

    const totalPages =
        Math.max(
            1,
            Math.ceil(
                totalItems /
                input.limit,
            ),
        );

    return {
        users,

        pagination: {
            page: input.page,
            limit: input.limit,
            totalItems,
            totalPages,

            hasNextPage:
                input.page <
                totalPages,

            hasPreviousPage:
                input.page > 1,
        },
    };
}

export async function getAdministrativeUserDetail(
    userId: string,
) {
    const user =
        await prisma.user.findUnique({
            where: {
                id: userId,
            },

            select: {
                id: true,
                email: true,
                role: true,
                status: true,
                emailVerifiedAt: true,
                lastLoginAt: true,
                createdAt: true,
                updatedAt: true,
                deletedAt: true,

                profile: true,

                notificationPreference:
                    true,

                oauthAccounts: {
                    select: {
                        provider: true,
                        providerEmail: true,
                        createdAt: true,
                    },
                },

                _count: {
                    select: {
                        organizedEvents: true,
                        registrations: true,
                        reportsFiled: true,
                    },
                },
            },
        });

    if (!user) {
        throw new AppError(
            404,
            'The user was not found',
            'USER_NOT_FOUND',
        );
    }

    const activeSessions =
        await prisma.refreshSession
            .count({
                where: {
                    userId,
                    revokedAt: null,

                    expiresAt: {
                        gt: new Date(),
                    },
                },
            });

    return {
        ...user,
        activeSessions,
    };
}

export async function updateAdministrativeUserStatus(
    actorId: string,
    targetUserId: string,
    input: UpdateUserStatusInput,
    context: UserAuditContext,
) {
    if (actorId === targetUserId) {
        throw new AppError(
            409,
            'Administrators cannot change their own account status',
            'SELF_STATUS_CHANGE_NOT_ALLOWED',
        );
    }

    const target =
        await requireTargetUser(
            targetUserId,
        );

    if (target.deletedAt) {
        throw new AppError(
            409,
            'A deleted account cannot be updated',
            'USER_ALREADY_DELETED',
        );
    }

    if (
        target.role ===
        UserRole.ADMIN &&
        target.status ===
        UserStatus.ACTIVE &&
        input.status !==
        UserStatus.ACTIVE
    ) {
        await ensureAnotherActiveAdministrator(
            target.id,
        );
    }

    const now = new Date();

    const user =
        await prisma.$transaction(
            async (transaction) => {
                const updatedUser =
                    await transaction.user
                        .update({
                            where: {
                                id: target.id,
                            },

                            data: {
                                status:
                                    input.status,
                            },

                            select: {
                                id: true,
                                email: true,
                                role: true,
                                status: true,

                                profile: {
                                    select: {
                                        username: true,
                                        displayName: true,
                                    },
                                },
                            },
                        });

                if (
                    input.status !==
                    UserStatus.ACTIVE
                ) {
                    await transaction
                        .refreshSession
                        .updateMany({
                            where: {
                                userId:
                                    target.id,

                                revokedAt: null,
                            },

                            data: {
                                revokedAt: now,

                                revokedReason:
                                    SESSION_REVOCATION_REASON
                                        .ACCOUNT_INACTIVE,
                            },
                        });
                }

                await transaction.auditLog
                    .create({
                        data: {
                            ...createAuditFields(
                                context,
                            ),

                            action:
                                'ADMIN_USER_STATUS_CHANGED',

                            entityType:
                                'User',

                            entityId:
                                target.id,

                            metadata: {
                                previousStatus:
                                    target.status,

                                newStatus:
                                    input.status,

                                reason:
                                    input.reason,
                            },
                        },
                    });

                return updatedUser;
            },
        );

    return user;
}

export async function updateAdministrativeUserRole(
    actorId: string,
    targetUserId: string,
    input: UpdateUserRoleInput,
    context: UserAuditContext,
) {
    if (actorId === targetUserId) {
        throw new AppError(
            409,
            'Administrators cannot change their own role',
            'SELF_ROLE_CHANGE_NOT_ALLOWED',
        );
    }

    const target =
        await requireTargetUser(
            targetUserId,
        );

    if (target.deletedAt) {
        throw new AppError(
            409,
            'A deleted account cannot be updated',
            'USER_ALREADY_DELETED',
        );
    }

    if (
        target.role ===
        UserRole.ADMIN &&
        input.role !==
        UserRole.ADMIN
    ) {
        await ensureAnotherActiveAdministrator(
            target.id,
        );
    }

    const user =
        await prisma.$transaction(
            async (transaction) => {
                const updatedUser =
                    await transaction.user
                        .update({
                            where: {
                                id: target.id,
                            },

                            data: {
                                role: input.role,
                            },

                            select: {
                                id: true,
                                email: true,
                                role: true,
                                status: true,

                                profile: {
                                    select: {
                                        username: true,
                                        displayName: true,
                                    },
                                },
                            },
                        });

                await transaction
                    .refreshSession
                    .updateMany({
                        where: {
                            userId:
                                target.id,

                            revokedAt: null,
                        },

                        data: {
                            revokedAt:
                                new Date(),

                            revokedReason:
                                'ADMIN_ROLE_CHANGED',
                        },
                    });

                await transaction.auditLog
                    .create({
                        data: {
                            ...createAuditFields(
                                context,
                            ),

                            action:
                                'ADMIN_USER_ROLE_CHANGED',

                            entityType:
                                'User',

                            entityId:
                                target.id,

                            metadata: {
                                previousRole:
                                    target.role,

                                newRole:
                                    input.role,

                                reason:
                                    input.reason,
                            },
                        },
                    });

                return updatedUser;
            },
        );

    return user;
}

export async function deleteAdministrativeUser(
    actorId: string,
    targetUserId: string,
    context: UserAuditContext,
) {
    if (actorId === targetUserId) {
        throw new AppError(
            409,
            'Administrators cannot delete their own account',
            'SELF_DELETE_NOT_ALLOWED',
        );
    }

    const target =
        await requireTargetUser(
            targetUserId,
        );

    if (target.deletedAt) {
        return {
            alreadyDeleted: true,
        };
    }

    if (
        target.role ===
        UserRole.ADMIN
    ) {
        await ensureAnotherActiveAdministrator(
            target.id,
        );
    }

    const now = new Date();

    await prisma.$transaction(
        async (transaction) => {
            await transaction.user
                .update({
                    where: {
                        id: target.id,
                    },

                    data: {
                        status:
                            UserStatus.DEACTIVATED,

                        deletedAt: now,
                    },
                });

            await transaction
                .refreshSession
                .updateMany({
                    where: {
                        userId:
                            target.id,

                        revokedAt: null,
                    },

                    data: {
                        revokedAt: now,

                        revokedReason:
                            'ADMIN_USER_DELETED',
                    },
                });

            await transaction.auditLog
                .create({
                    data: {
                        ...createAuditFields(
                            context,
                        ),

                        action:
                            'ADMIN_USER_DELETED',

                        entityType:
                            'User',

                        entityId:
                            target.id,

                        metadata: {
                            previousRole:
                                target.role,

                            previousStatus:
                                target.status,
                        },
                    },
                });
        },
    );

    return {
        alreadyDeleted: false,
    };
}