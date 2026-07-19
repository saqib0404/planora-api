import {
    z,
} from 'zod';

import {
    UserRole,
    UserStatus,
} from '../../generated/prisma/client.js';

function isValidTimezone(
    timezone: string,
): boolean {
    try {
        new Intl.DateTimeFormat(
            'en-US',
            {
                timeZone: timezone,
            },
        );

        return true;
    } catch {
        return false;
    }
}

const nullableText = (
    maximumLength: number,
) =>
    z
        .union([
            z
                .string()
                .trim()
                .max(maximumLength),
            z.null(),
        ])
        .optional();

export const updateProfileSchema =
    z
        .object({
            displayName: z
                .string()
                .trim()
                .min(
                    2,
                    'Display name must contain at least 2 characters',
                )
                .max(100)
                .optional(),

            bio: nullableText(500),

            phone: z
                .union([
                    z
                        .string()
                        .trim()
                        .min(7)
                        .max(30)
                        .regex(
                            /^\+?[0-9()\-\s]+$/,
                            'Enter a valid phone number',
                        ),
                    z.null(),
                ])
                .optional(),

            city: nullableText(100),

            countryCode: z
                .union([
                    z
                        .string()
                        .trim()
                        .length(2)
                        .transform(
                            (value) =>
                                value.toUpperCase(),
                        )
                        .refine(
                            (value) =>
                                /^[A-Z]{2}$/.test(
                                    value,
                                ),
                            {
                                message:
                                    'Country code must contain two letters',
                            },
                        ),
                    z.null(),
                ])
                .optional(),

            websiteUrl: z
                .union([
                    z
                        .string()
                        .trim()
                        .url(
                            'Enter a valid website URL',
                        )
                        .max(500),
                    z.null(),
                ])
                .optional(),

            timezone: z
                .string()
                .trim()
                .min(1)
                .max(64)
                .refine(
                    isValidTimezone,
                    {
                        message:
                            'Enter a valid IANA timezone',
                    },
                )
                .optional(),
        })
        .refine(
            (input) =>
                Object.keys(input).length >
                0,
            {
                message:
                    'Submit at least one profile field',
            },
        );

export const updateNotificationPreferencesSchema =
    z
        .object({
            inAppEnabled:
                z.boolean().optional(),

            emailInvitations:
                z.boolean().optional(),

            emailRegistrationUpdates:
                z.boolean().optional(),

            emailEventReminders:
                z.boolean().optional(),

            emailMarketing:
                z.boolean().optional(),
        })
        .refine(
            (input) =>
                Object.keys(input).length >
                0,
            {
                message:
                    'Submit at least one notification preference',
            },
        );

export const publicUsernameParamSchema =
    z.object({
        username: z
            .string()
            .trim()
            .min(3)
            .max(40)
            .transform(
                (value) =>
                    value.toLowerCase(),
            ),
    });

export const userIdParamSchema =
    z.object({
        userId: z
            .string()
            .uuid(
                'The user ID must be a valid UUID',
            ),
    });

const queryBooleanSchema =
    z
        .enum(['true', 'false'])
        .transform(
            (value) =>
                value === 'true',
        );

export const adminUserListQuerySchema =
    z.object({
        page: z.coerce
            .number()
            .int()
            .min(1)
            .default(1),

        limit: z.coerce
            .number()
            .int()
            .min(1)
            .max(100)
            .default(20),

        search: z
            .string()
            .trim()
            .max(100)
            .optional(),

        role: z
            .nativeEnum(UserRole)
            .optional(),

        status: z
            .nativeEnum(UserStatus)
            .optional(),

        includeDeleted:
            queryBooleanSchema
                .default(false),

        sortBy: z
            .enum([
                'createdAt',
                'email',
                'role',
                'status',
            ])
            .default('createdAt'),

        sortOrder: z
            .enum(['asc', 'desc'])
            .default('desc'),
    });

export const updateUserStatusSchema =
    z.object({
        status:
            z.nativeEnum(UserStatus),

        reason: z
            .string()
            .trim()
            .min(5)
            .max(500),
    });

export const updateUserRoleSchema =
    z.object({
        role:
            z.nativeEnum(UserRole),

        reason: z
            .string()
            .trim()
            .min(5)
            .max(500),
    });

export type UpdateProfileInput =
    z.infer<
        typeof updateProfileSchema
    >;

export type UpdateNotificationPreferencesInput =
    z.infer<
        typeof updateNotificationPreferencesSchema
    >;

export type AdminUserListQuery =
    z.infer<
        typeof adminUserListQuerySchema
    >;

export type UpdateUserStatusInput =
    z.infer<
        typeof updateUserStatusSchema
    >;

export type UpdateUserRoleInput =
    z.infer<
        typeof updateUserRoleSchema
    >;