import {
    z,
} from 'zod';

import {
    EventFormat,
    EventStatus,
    EventVisibility,
    PricingType,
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

const nullableShortText = (
    maximumLength: number,
) =>
    z
        .union([
            z
                .string()
                .trim()
                .max(maximumLength),
            z.null(),
        ]);

const moneySchema =
    z.coerce
        .number()
        .finite()
        .min(0)
        .max(1_000_000)
        .refine(
            (value) =>
                Math.abs(
                    value * 100 -
                    Math.round(
                        value * 100,
                    ),
                ) < 0.000001,
            {
                message:
                    'Fee can contain no more than two decimal places',
            },
        );

const eventAccessCreateSchema =
    z.object({
        exactVenueAddress:
            nullableShortText(1000)
                .default(null),

        meetingUrl: z
            .union([
                z
                    .string()
                    .trim()
                    .url()
                    .max(1000),
                z.null(),
            ])
            .default(null),

        accessInstructions:
            nullableShortText(3000)
                .default(null),

        contactPhone:
            nullableShortText(30)
                .default(null),
    });

const eventAccessUpdateSchema =
    z.object({
        exactVenueAddress:
            nullableShortText(1000)
                .optional(),

        meetingUrl: z
            .union([
                z
                    .string()
                    .trim()
                    .url()
                    .max(1000),
                z.null(),
            ])
            .optional(),

        accessInstructions:
            nullableShortText(3000)
                .optional(),

        contactPhone:
            nullableShortText(30)
                .optional(),
    });

const eventStateFields = {
    categoryId: z
        .string()
        .uuid(
            'Select a valid category',
        ),

    title: z
        .string()
        .trim()
        .min(5)
        .max(160),

    summary: z
        .string()
        .trim()
        .min(20)
        .max(300),

    description: z
        .string()
        .trim()
        .min(100)
        .max(20_000),

    visibility:
        z.nativeEnum(
            EventVisibility,
        ),

    format:
        z.nativeEnum(
            EventFormat,
        ),

    pricingType:
        z.nativeEnum(
            PricingType,
        ),

    fee: moneySchema,

    currency: z
        .string()
        .trim()
        .length(3)
        .transform(
            (value) =>
                value.toUpperCase(),
        ),

    capacity: z
        .number()
        .int()
        .min(1)
        .max(100_000)
        .nullable(),

    waitlistEnabled:
        z.boolean(),

    approvalRequired:
        z.boolean(),

    registrationOpensAt:
        z.date().nullable(),

    registrationClosesAt:
        z.date().nullable(),

    startAt: z.date(),

    endAt: z.date(),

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
        ),

    locationLabel:
        nullableShortText(160),

    city:
        nullableShortText(100),

    countryCode: z
        .union([
            z
                .string()
                .trim()
                .length(2)
                .transform(
                    (value) =>
                        value.toUpperCase(),
                ),
            z.null(),
        ]),

    latitude: z
        .number()
        .min(-90)
        .max(90)
        .nullable(),

    longitude: z
        .number()
        .min(-180)
        .max(180)
        .nullable(),

    access:
        eventAccessCreateSchema,
};

function validateEventState(
    input: {
        pricingType:
        PricingType;

        fee: number;

        format:
        EventFormat;

        startAt: Date;
        endAt: Date;

        registrationOpensAt:
        Date | null;

        registrationClosesAt:
        Date | null;

        latitude:
        number | null;

        longitude:
        number | null;

        access: {
            exactVenueAddress:
            string | null;

            meetingUrl:
            string | null;
        };
    },

    context:
        z.RefinementCtx,
): void {
    if (
        input.endAt.getTime() <=
        input.startAt.getTime()
    ) {
        context.addIssue({
            code:
                z.ZodIssueCode.custom,

            path: ['endAt'],

            message:
                'Event end time must be after the start time',
        });
    }

    if (
        input.registrationOpensAt &&
        input.registrationClosesAt &&
        input.registrationOpensAt
            .getTime() >=
        input.registrationClosesAt
            .getTime()
    ) {
        context.addIssue({
            code:
                z.ZodIssueCode.custom,

            path: [
                'registrationClosesAt',
            ],

            message:
                'Registration closing time must be after its opening time',
        });
    }

    if (
        input.registrationClosesAt &&
        input.registrationClosesAt
            .getTime() >
        input.startAt.getTime()
    ) {
        context.addIssue({
            code:
                z.ZodIssueCode.custom,

            path: [
                'registrationClosesAt',
            ],

            message:
                'Registration must close before the event starts',
        });
    }

    if (
        input.pricingType ===
        PricingType.FREE &&
        input.fee !== 0
    ) {
        context.addIssue({
            code:
                z.ZodIssueCode.custom,

            path: ['fee'],

            message:
                'A free event must have a zero fee',
        });
    }

    if (
        input.pricingType ===
        PricingType.PAID &&
        input.fee <= 0
    ) {
        context.addIssue({
            code:
                z.ZodIssueCode.custom,

            path: ['fee'],

            message:
                'A paid event must have a positive fee',
        });
    }

    if (
        (input.latitude === null) !==
        (input.longitude === null)
    ) {
        context.addIssue({
            code:
                z.ZodIssueCode.custom,

            path: ['latitude'],

            message:
                'Latitude and longitude must be submitted together',
        });
    }

    if (
        (
            input.format ===
            EventFormat.IN_PERSON ||
            input.format ===
            EventFormat.HYBRID
        ) &&
        !input.access
            .exactVenueAddress
    ) {
        context.addIssue({
            code:
                z.ZodIssueCode.custom,

            path: [
                'access',
                'exactVenueAddress',
            ],

            message:
                'An exact venue address is required for an in-person event',
        });
    }

    if (
        (
            input.format ===
            EventFormat.ONLINE ||
            input.format ===
            EventFormat.HYBRID
        ) &&
        !input.access.meetingUrl
    ) {
        context.addIssue({
            code:
                z.ZodIssueCode.custom,

            path: [
                'access',
                'meetingUrl',
            ],

            message:
                'A meeting URL is required for an online event',
        });
    }
}

export const eventStateSchema =
    z
        .object(eventStateFields)
        .superRefine(
            validateEventState,
        );

export const createEventSchema =
    z
        .object({
            categoryId:
                eventStateFields
                    .categoryId,

            title:
                eventStateFields.title,

            summary:
                eventStateFields
                    .summary,

            description:
                eventStateFields
                    .description,

            visibility:
                eventStateFields
                    .visibility
                    .default(
                        EventVisibility.PUBLIC,
                    ),

            format:
                eventStateFields.format,

            pricingType:
                eventStateFields
                    .pricingType
                    .default(
                        PricingType.FREE,
                    ),

            fee:
                eventStateFields.fee
                    .default(0),

            currency:
                eventStateFields
                    .currency
                    .default('BDT'),

            capacity:
                eventStateFields
                    .capacity
                    .default(null),

            waitlistEnabled:
                eventStateFields
                    .waitlistEnabled
                    .default(true),

            approvalRequired:
                eventStateFields
                    .approvalRequired
                    .default(false),

            registrationOpensAt:
                z.coerce
                    .date()
                    .nullable()
                    .default(null),

            registrationClosesAt:
                z.coerce
                    .date()
                    .nullable()
                    .default(null),

            startAt:
                z.coerce.date(),

            endAt:
                z.coerce.date(),

            timezone:
                eventStateFields
                    .timezone
                    .default(
                        'Asia/Dhaka',
                    ),

            locationLabel:
                eventStateFields
                    .locationLabel
                    .default(null),

            city:
                eventStateFields.city
                    .default(null),

            countryCode:
                eventStateFields
                    .countryCode
                    .default(null),

            latitude:
                eventStateFields
                    .latitude
                    .default(null),

            longitude:
                eventStateFields
                    .longitude
                    .default(null),

            access:
                eventAccessCreateSchema
                    .default({
                        exactVenueAddress: null,
                        meetingUrl: null,
                        accessInstructions: null,
                        contactPhone: null,
                    }),
        })
        .superRefine(
            validateEventState,
        );

export const updateEventSchema =
    z
        .object({
            version: z
                .number()
                .int()
                .min(1),

            categoryId:
                eventStateFields
                    .categoryId
                    .optional(),

            title:
                eventStateFields
                    .title
                    .optional(),

            summary:
                eventStateFields
                    .summary
                    .optional(),

            description:
                eventStateFields
                    .description
                    .optional(),

            visibility:
                eventStateFields
                    .visibility
                    .optional(),

            format:
                eventStateFields
                    .format
                    .optional(),

            pricingType:
                eventStateFields
                    .pricingType
                    .optional(),

            fee:
                eventStateFields.fee
                    .optional(),

            currency:
                eventStateFields
                    .currency
                    .optional(),

            capacity:
                eventStateFields
                    .capacity
                    .optional(),

            waitlistEnabled:
                eventStateFields
                    .waitlistEnabled
                    .optional(),

            approvalRequired:
                eventStateFields
                    .approvalRequired
                    .optional(),

            registrationOpensAt:
                z.coerce
                    .date()
                    .nullable()
                    .optional(),

            registrationClosesAt:
                z.coerce
                    .date()
                    .nullable()
                    .optional(),

            startAt:
                z.coerce
                    .date()
                    .optional(),

            endAt:
                z.coerce
                    .date()
                    .optional(),

            timezone:
                eventStateFields
                    .timezone
                    .optional(),

            locationLabel:
                eventStateFields
                    .locationLabel
                    .optional(),

            city:
                eventStateFields.city
                    .optional(),

            countryCode:
                eventStateFields
                    .countryCode
                    .optional(),

            latitude:
                eventStateFields
                    .latitude
                    .optional(),

            longitude:
                eventStateFields
                    .longitude
                    .optional(),

            access:
                eventAccessUpdateSchema
                    .optional(),
        })
        .refine(
            (input) =>
                Object.keys(input)
                    .some(
                        (key) =>
                            key !== 'version',
                    ),
            {
                message:
                    'Submit at least one event field',
            },
        );

export const eventIdParamSchema =
    z.object({
        eventId: z
            .string()
            .uuid(
                'The event ID must be a valid UUID',
            ),
    });

export const eventSlugParamSchema =
    z.object({
        slug: z
            .string()
            .trim()
            .min(3)
            .max(190),
    });

export const publishEventSchema =
    z.object({
        version: z
            .number()
            .int()
            .min(1),
    });

export const cancelEventSchema =
    z.object({
        version: z
            .number()
            .int()
            .min(1),

        reason: z
            .string()
            .trim()
            .min(10)
            .max(500),
    });

export const deleteEventQuerySchema =
    z.object({
        version: z.coerce
            .number()
            .int()
            .min(1),
    });

export const publicEventQuerySchema =
    z
        .object({
            page: z.coerce
                .number()
                .int()
                .min(1)
                .default(1),

            limit: z.coerce
                .number()
                .int()
                .min(1)
                .max(48)
                .default(12),

            q: z
                .string()
                .trim()
                .max(100)
                .optional(),

            category: z
                .string()
                .trim()
                .max(100)
                .optional(),

            format: z
                .nativeEnum(
                    EventFormat,
                )
                .optional(),

            pricingType: z
                .nativeEnum(
                    PricingType,
                )
                .optional(),

            city: z
                .string()
                .trim()
                .max(100)
                .optional(),

            feeMin:
                moneySchema.optional(),

            feeMax:
                moneySchema.optional(),

            startFrom:
                z.coerce
                    .date()
                    .optional(),

            startTo:
                z.coerce
                    .date()
                    .optional(),

            sortBy: z
                .enum([
                    'startAt',
                    'createdAt',
                    'fee',
                ])
                .default('startAt'),

            sortOrder: z
                .enum([
                    'asc',
                    'desc',
                ])
                .default('asc'),
        })
        .refine(
            (input) =>
                input.feeMin ===
                undefined ||
                input.feeMax ===
                undefined ||
                input.feeMin <=
                input.feeMax,
            {
                path: ['feeMax'],

                message:
                    'Maximum fee must be greater than or equal to minimum fee',
            },
        )
        .refine(
            (input) =>
                input.startFrom ===
                undefined ||
                input.startTo ===
                undefined ||
                input.startFrom
                    .getTime() <=
                input.startTo
                    .getTime(),
            {
                path: ['startTo'],

                message:
                    'End date must be after the start date',
            },
        );

export const ownerEventQuerySchema =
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
                EventStatus,
            )
            .optional(),

        sortOrder: z
            .enum([
                'asc',
                'desc',
            ])
            .default('desc'),
    });

export type CreateEventInput =
    z.infer<
        typeof createEventSchema
    >;

export type UpdateEventInput =
    z.infer<
        typeof updateEventSchema
    >;

export type PublicEventQuery =
    z.infer<
        typeof publicEventQuerySchema
    >;

export type OwnerEventQuery =
    z.infer<
        typeof ownerEventQuerySchema
    >;