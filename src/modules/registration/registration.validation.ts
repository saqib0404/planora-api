import {
    z,
} from 'zod';

import {
    RegistrationSource,
    RegistrationStatus,
} from '../../generated/prisma/client.js';

export const registrationEventParamSchema =
    z.object({
        eventId: z
            .string()
            .uuid(
                'The event ID must be a valid UUID',
            ),
    });

export const registrationIdParamSchema =
    z.object({
        registrationId: z
            .string()
            .uuid(
                'The registration ID must be a valid UUID',
            ),
    });

export const eventRegistrationParamSchema =
    z.object({
        eventId: z
            .string()
            .uuid(),

        registrationId: z
            .string()
            .uuid(),
    });

export const cancelRegistrationSchema =
    z.object({
        reason: z
            .string()
            .trim()
            .min(5)
            .max(500),
    });

export const approveRegistrationSchema =
    z.object({
        note: z
            .string()
            .trim()
            .max(500)
            .nullable()
            .default(null),
    });

export const rejectRegistrationSchema =
    z.object({
        reason: z
            .string()
            .trim()
            .min(5)
            .max(500),
    });

export const banRegistrationSchema =
    z.object({
        reason: z
            .string()
            .trim()
            .min(5)
            .max(500),
    });

export const unbanRegistrationSchema =
    z.object({
        reason: z
            .string()
            .trim()
            .min(5)
            .max(500),
    });

export const attendeeRegistrationQuerySchema =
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

        status: z
            .nativeEnum(
                RegistrationStatus,
            )
            .optional(),

        upcoming: z
            .enum([
                'true',
                'false',
            ])
            .transform(
                (value) =>
                    value === 'true',
            )
            .optional(),

        sortOrder: z
            .enum([
                'asc',
                'desc',
            ])
            .default('desc'),
    });

export const organizerRegistrationQuerySchema =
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

        q: z
            .string()
            .trim()
            .max(100)
            .optional(),

        status: z
            .nativeEnum(
                RegistrationStatus,
            )
            .optional(),

        source: z
            .nativeEnum(
                RegistrationSource,
            )
            .optional(),

        sortBy: z
            .enum([
                'requestedAt',
                'updatedAt',
                'registrationCode',
                'waitlistPosition',
            ])
            .default('requestedAt'),

        sortOrder: z
            .enum([
                'asc',
                'desc',
            ])
            .default('desc'),
    });

export type AttendeeRegistrationQuery =
    z.infer<
        typeof attendeeRegistrationQuerySchema
    >;

export type OrganizerRegistrationQuery =
    z.infer<
        typeof organizerRegistrationQuerySchema
    >;