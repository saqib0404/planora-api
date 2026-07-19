import {
    EventStatus,
    EventVisibility,
    Prisma,
    ReviewStatus,
    UserStatus,
} from '../../generated/prisma/client.js';

import {
    AppError,
} from '../../common/errors/app-error.js';
import {
    prisma,
} from '../../lib/prisma.js';
import {
    detectAvatarMimeType,
} from '../media/image-signature.js';
import {
    safelyDeleteCloudinaryImage,
    uploadAvatarImage,
} from '../media/cloudinary.service.js';
import {
    findPrivateProfile,
    privateProfileSelect,
} from './user.repository.js';
import type {
    UserAuditContext,
} from './user.types.js';
import type {
    UpdateNotificationPreferencesInput,
    UpdateProfileInput,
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

export async function getMyProfile(
    userId: string,
) {
    const user =
        await findPrivateProfile(
            userId,
        );

    if (!user) {
        throw new AppError(
            404,
            'The user profile was not found',
            'USER_PROFILE_NOT_FOUND',
        );
    }

    return user;
}

export async function updateMyProfile(
    userId: string,
    input: UpdateProfileInput,
    context: UserAuditContext,
) {
    const data:
        Prisma.UserProfileUpdateInput =
        {};

    if (
        input.displayName !==
        undefined
    ) {
        data.displayName =
            input.displayName;
    }

    if (input.bio !== undefined) {
        data.bio = input.bio;
    }

    if (
        input.phone !== undefined
    ) {
        data.phone = input.phone;
    }

    if (input.city !== undefined) {
        data.city = input.city;
    }

    if (
        input.countryCode !==
        undefined
    ) {
        data.countryCode =
            input.countryCode;
    }

    if (
        input.websiteUrl !==
        undefined
    ) {
        data.websiteUrl =
            input.websiteUrl;
    }

    if (
        input.timezone !==
        undefined
    ) {
        data.timezone =
            input.timezone;
    }

    const user =
        await prisma.$transaction(
            async (transaction) => {
                const existingProfile =
                    await transaction
                        .userProfile
                        .findUnique({
                            where: {
                                userId,
                            },

                            select: {
                                id: true,
                            },
                        });

                if (!existingProfile) {
                    throw new AppError(
                        404,
                        'The user profile was not found',
                        'USER_PROFILE_NOT_FOUND',
                    );
                }

                await transaction
                    .userProfile
                    .update({
                        where: {
                            userId,
                        },

                        data,
                    });

                await transaction
                    .auditLog
                    .create({
                        data: {
                            ...createAuditFields(
                                context,
                            ),

                            action:
                                'USER_PROFILE_UPDATED',

                            entityType:
                                'User',

                            entityId:
                                userId,

                            metadata: {
                                updatedFields:
                                    Object.keys(input),
                            },
                        },
                    });

                return transaction.user
                    .findUniqueOrThrow({
                        where: {
                            id: userId,
                        },

                        select:
                            privateProfileSelect,
                    });
            },
        );

    return user;
}

export async function updateMyNotificationPreferences(
    userId: string,
    input: UpdateNotificationPreferencesInput,
    context: UserAuditContext,
) {
    const preferences =
        await prisma.$transaction(
            async (transaction) => {
                const result =
                    await transaction
                        .notificationPreference
                        .upsert({
                            where: {
                                userId,
                            },

                            create: {
                                userId,
                                ...Object.fromEntries(
                                    Object.entries(input).filter(
                                        ([_, value]) =>
                                            value !==
                                            undefined,
                                    ),
                                ),
                            },

                            update: Object.fromEntries(
                                Object.entries(input).filter(
                                    ([_, value]) =>
                                        value !== undefined,
                                ),
                            ),

                            select: {
                                inAppEnabled: true,
                                emailInvitations: true,

                                emailRegistrationUpdates:
                                    true,

                                emailEventReminders:
                                    true,

                                emailMarketing: true,
                                updatedAt: true,
                            },
                        });

                await transaction
                    .auditLog
                    .create({
                        data: {
                            ...createAuditFields(
                                context,
                            ),

                            action:
                                'USER_NOTIFICATION_PREFERENCES_UPDATED',

                            entityType:
                                'User',

                            entityId:
                                userId,

                            metadata: {
                                updatedFields:
                                    Object.keys(input),
                            },
                        },
                    });

                return result;
            },
        );

    return preferences;
}

export async function replaceMyAvatar(
    userId: string,
    file: Express.Multer.File,
    context: UserAuditContext,
) {
    const detectedMime =
        detectAvatarMimeType(
            file.buffer,
        );

    if (!detectedMime) {
        throw new AppError(
            422,
            'The uploaded file is not a supported image',
            'INVALID_AVATAR_FILE',
        );
    }

    const profile =
        await prisma.userProfile
            .findUnique({
                where: {
                    userId,
                },

                select: {
                    avatarPublicId: true,
                },
            });

    if (!profile) {
        throw new AppError(
            404,
            'The user profile was not found',
            'USER_PROFILE_NOT_FOUND',
        );
    }

    const uploadedAvatar =
        await uploadAvatarImage(
            file.buffer,
            userId,
        );

    try {
        const updatedUser =
            await prisma.$transaction(
                async (transaction) => {
                    await transaction
                        .userProfile
                        .update({
                            where: {
                                userId,
                            },

                            data: {
                                avatarUrl:
                                    uploadedAvatar
                                        .secureUrl,

                                avatarPublicId:
                                    uploadedAvatar
                                        .publicId,
                            },
                        });

                    await transaction
                        .auditLog
                        .create({
                            data: {
                                ...createAuditFields(
                                    context,
                                ),

                                action:
                                    'USER_AVATAR_UPDATED',

                                entityType:
                                    'User',

                                entityId:
                                    userId,

                                metadata: {
                                    format:
                                        uploadedAvatar
                                            .format,

                                    bytes:
                                        uploadedAvatar
                                            .bytes,

                                    width:
                                        uploadedAvatar
                                            .width,

                                    height:
                                        uploadedAvatar
                                            .height,
                                },
                            },
                        });

                    return transaction.user
                        .findUniqueOrThrow({
                            where: {
                                id: userId,
                            },

                            select:
                                privateProfileSelect,
                        });
                },
            );

        if (profile.avatarPublicId) {
            await safelyDeleteCloudinaryImage(
                profile.avatarPublicId,
            );
        }

        return updatedUser;
    } catch (error) {
        await safelyDeleteCloudinaryImage(
            uploadedAvatar.publicId,
        );

        throw error;
    }
}

export async function removeMyAvatar(
    userId: string,
    context: UserAuditContext,
) {
    const profile =
        await prisma.userProfile
            .findUnique({
                where: {
                    userId,
                },

                select: {
                    avatarUrl: true,
                    avatarPublicId: true,
                },
            });

    if (!profile) {
        throw new AppError(
            404,
            'The user profile was not found',
            'USER_PROFILE_NOT_FOUND',
        );
    }

    if (
        !profile.avatarUrl &&
        !profile.avatarPublicId
    ) {
        return {
            alreadyRemoved: true,
        };
    }

    await prisma.$transaction(
        async (transaction) => {
            await transaction
                .userProfile
                .update({
                    where: {
                        userId,
                    },

                    data: {
                        avatarUrl: null,
                        avatarPublicId: null,
                    },
                });

            await transaction
                .auditLog
                .create({
                    data: {
                        ...createAuditFields(
                            context,
                        ),

                        action:
                            'USER_AVATAR_REMOVED',

                        entityType:
                            'User',

                        entityId:
                            userId,
                    },
                });
        },
    );

    if (profile.avatarPublicId) {
        await safelyDeleteCloudinaryImage(
            profile.avatarPublicId,
        );
    }

    return {
        alreadyRemoved: false,
    };
}

export async function getPublicOrganizerProfile(
    username: string,
) {
    const profile =
        await prisma.userProfile
            .findFirst({
                where: {
                    username,

                    user: {
                        status:
                            UserStatus.ACTIVE,

                        deletedAt: null,
                    },
                },

                select: {
                    username: true,
                    displayName: true,
                    bio: true,
                    avatarUrl: true,
                    city: true,
                    countryCode: true,
                    websiteUrl: true,

                    user: {
                        select: {
                            id: true,
                            createdAt: true,
                        },
                    },
                },
            });

    if (!profile) {
        throw new AppError(
            404,
            'The public profile was not found',
            'PUBLIC_PROFILE_NOT_FOUND',
        );
    }

    const now = new Date();

    const [
        upcomingEvents,
        publishedEventCount,
        completedEventCount,
        reviewStats,
    ] = await Promise.all([
        prisma.event.findMany({
            where: {
                organizerId:
                    profile.user.id,

                status:
                    EventStatus.PUBLISHED,

                visibility:
                    EventVisibility.PUBLIC,

                deletedAt: null,

                startAt: {
                    gt: now,
                },
            },

            orderBy: {
                startAt: 'asc',
            },

            take: 6,

            select: {
                id: true,
                title: true,
                slug: true,
                summary: true,
                startAt: true,
                endAt: true,
                format: true,
                pricingType: true,
                fee: true,
                currency: true,
                city: true,
                coverImageUrl: true,

                category: {
                    select: {
                        name: true,
                        slug: true,
                    },
                },
            },
        }),

        prisma.event.count({
            where: {
                organizerId:
                    profile.user.id,

                status:
                    EventStatus.PUBLISHED,

                visibility:
                    EventVisibility.PUBLIC,

                deletedAt: null,
            },
        }),

        prisma.event.count({
            where: {
                organizerId:
                    profile.user.id,

                status:
                    EventStatus.COMPLETED,

                visibility:
                    EventVisibility.PUBLIC,

                deletedAt: null,
            },
        }),

        prisma.review.aggregate({
            where: {
                status:
                    ReviewStatus.PUBLISHED,

                deletedAt: null,

                registration: {
                    event: {
                        organizerId:
                            profile.user.id,
                    },
                },
            },

            _avg: {
                rating: true,
            },

            _count: {
                rating: true,
            },
        }),
    ]);

    return {
        username:
            profile.username,

        displayName:
            profile.displayName,

        bio: profile.bio,
        avatarUrl:
            profile.avatarUrl,
        city: profile.city,

        countryCode:
            profile.countryCode,

        websiteUrl:
            profile.websiteUrl,

        memberSince:
            profile.user.createdAt,

        statistics: {
            publishedEvents:
                publishedEventCount,

            completedEvents:
                completedEventCount,

            totalReviews:
                reviewStats._count.rating,

            averageRating:
                reviewStats._avg.rating,
        },

        upcomingEvents,
    };
}