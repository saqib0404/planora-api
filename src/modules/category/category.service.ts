import {
    EventStatus,
    EventVisibility,
    Prisma,
} from '../../generated/prisma/client.js';

import {
    AppError,
} from '../../common/errors/app-error.js';
import {
    createPaginationMetadata,
} from '../../common/pagination/pagination.js';
import type {
    AuditRequestContext,
} from '../../common/http/request-context.js';
import {
    createSlug,
} from '../../common/text/slug.js';
import {
    prisma,
} from '../../lib/prisma.js';
import type {
    AdminCategoryQuery,
    CreateCategoryInput,
    UpdateCategoryInput,
} from './category.validation.js';

function createAuditFields(
    context: AuditRequestContext,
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

export async function listPublicCategories() {
    const now = new Date();

    return prisma.category.findMany({
        where: {
            isActive: true,
        },

        orderBy: {
            name: 'asc',
        },

        select: {
            id: true,
            name: true,
            slug: true,
            description: true,
            icon: true,

            _count: {
                select: {
                    events: {
                        where: {
                            status:
                                EventStatus.PUBLISHED,

                            visibility:
                                EventVisibility.PUBLIC,

                            deletedAt: null,

                            startAt: {
                                gt: now,
                            },
                        },
                    },
                },
            },
        },
    });
}

export async function listAdminCategories(
    input: AdminCategoryQuery,
) {
    const where:
        Prisma.CategoryWhereInput =
    {
        ...(input.search
            ? {
                OR: [
                    {
                        name: {
                            contains:
                                input.search,

                            mode:
                                'insensitive',
                        },
                    },
                    {
                        description: {
                            contains:
                                input.search,

                            mode:
                                'insensitive',
                        },
                    },
                ],
            }
            : {}),

        ...(input.isActive !==
            undefined
            ? {
                isActive:
                    input.isActive,
            }
            : {}),
    };

    const skip =
        (input.page - 1) *
        input.limit;

    const [
        categories,
        totalItems,
    ] = await prisma.$transaction([
        prisma.category.findMany({
            where,
            skip,
            take: input.limit,

            orderBy: {
                name: 'asc',
            },

            select: {
                id: true,
                name: true,
                slug: true,
                description: true,
                icon: true,
                isActive: true,
                createdAt: true,
                updatedAt: true,

                createdBy: {
                    select: {
                        email: true,

                        profile: {
                            select: {
                                displayName: true,
                            },
                        },
                    },
                },

                _count: {
                    select: {
                        events: true,
                    },
                },
            },
        }),

        prisma.category.count({
            where,
        }),
    ]);

    return {
        categories,

        pagination:
            createPaginationMetadata(
                input.page,
                input.limit,
                totalItems,
            ),
    };
}

export async function createCategory(
    input: CreateCategoryInput,
    context: AuditRequestContext,
) {
    const slug =
        createSlug(
            input.name,
            100,
        );

    try {
        return await prisma.$transaction(
            async (transaction) => {
                const category =
                    await transaction
                        .category
                        .create({
                            data: {
                                name: input.name,
                                slug,

                                description:
                                    input.description ??
                                    null,

                                icon:
                                    input.icon ?? null,

                                createdById:
                                    context.actorId,
                            },
                        });

                await transaction.auditLog
                    .create({
                        data: {
                            ...createAuditFields(
                                context,
                            ),

                            action:
                                'ADMIN_CATEGORY_CREATED',

                            entityType:
                                'Category',

                            entityId:
                                category.id,

                            metadata: {
                                name:
                                    category.name,

                                slug:
                                    category.slug,
                            },
                        },
                    });

                return category;
            },
        );
    } catch (error) {
        if (
            error instanceof
            Prisma.PrismaClientKnownRequestError &&
            error.code === 'P2002'
        ) {
            throw new AppError(
                409,
                'A category with this name or slug already exists',
                'CATEGORY_ALREADY_EXISTS',
            );
        }

        throw error;
    }
}

export async function updateCategory(
    categoryId: string,
    input: UpdateCategoryInput,
    context: AuditRequestContext,
) {
    const existingCategory =
        await prisma.category.findUnique({
            where: {
                id: categoryId,
            },
        });

    if (!existingCategory) {
        throw new AppError(
            404,
            'The category was not found',
            'CATEGORY_NOT_FOUND',
        );
    }

    try {
        return await prisma.$transaction(
            async (transaction) => {
                const category =
                    await transaction
                        .category
                        .update({
                            where: {
                                id: categoryId,
                            },

                            data: {
                                ...(input.name !==
                                    undefined
                                    ? {
                                        name:
                                            input.name,
                                    }
                                    : {}),

                                ...(input.description !==
                                    undefined
                                    ? {
                                        description:
                                            input.description,
                                    }
                                    : {}),

                                ...(input.icon !==
                                    undefined
                                    ? {
                                        icon:
                                            input.icon,
                                    }
                                    : {}),

                                ...(input.isActive !==
                                    undefined
                                    ? {
                                        isActive:
                                            input.isActive,
                                    }
                                    : {}),
                            },
                        });

                await transaction.auditLog
                    .create({
                        data: {
                            ...createAuditFields(
                                context,
                            ),

                            action:
                                'ADMIN_CATEGORY_UPDATED',

                            entityType:
                                'Category',

                            entityId:
                                category.id,

                            metadata: {
                                updatedFields:
                                    Object.keys(input),
                            },
                        },
                    });

                return category;
            },
        );
    } catch (error) {
        if (
            error instanceof
            Prisma.PrismaClientKnownRequestError &&
            error.code === 'P2002'
        ) {
            throw new AppError(
                409,
                'A category with this name already exists',
                'CATEGORY_ALREADY_EXISTS',
            );
        }

        throw error;
    }
}

export async function deactivateCategory(
    categoryId: string,
    context: AuditRequestContext,
) {
    const category =
        await prisma.category.findUnique({
            where: {
                id: categoryId,
            },

            select: {
                id: true,
                isActive: true,
            },
        });

    if (!category) {
        throw new AppError(
            404,
            'The category was not found',
            'CATEGORY_NOT_FOUND',
        );
    }

    if (!category.isActive) {
        return {
            alreadyInactive: true,
        };
    }

    await prisma.$transaction(
        async (transaction) => {
            await transaction.category.update({
                where: {
                    id: categoryId,
                },

                data: {
                    isActive: false,
                },
            });

            await transaction.auditLog
                .create({
                    data: {
                        ...createAuditFields(
                            context,
                        ),

                        action:
                            'ADMIN_CATEGORY_DEACTIVATED',

                        entityType:
                            'Category',

                        entityId:
                            categoryId,
                    },
                });
        },
    );

    return {
        alreadyInactive: false,
    };
}