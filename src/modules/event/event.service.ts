import {
    randomBytes,
} from 'node:crypto';

import {
    EventStatus,
    EventVisibility,
    Prisma,
    PricingType,
} from '../../generated/prisma/client.js';

import {
    AppError,
} from '../../common/errors/app-error.js';
import type {
    AuditRequestContext,
} from '../../common/http/request-context.js';
import {
    createPaginationMetadata,
} from '../../common/pagination/pagination.js';
import {
    createSlug,
} from '../../common/text/slug.js';
import {
    prisma,
} from '../../lib/prisma.js';
import {
    eventCardSelect,
    ownerEventSelect,
    publicEventDetailSelect,
} from './event.select.js';
import {
    eventStateSchema,
    type CreateEventInput,
    type OwnerEventQuery,
    type PublicEventQuery,
    type UpdateEventInput,
} from './event.validation.js';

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

async function requireActiveCategory(
    categoryId: string,
): Promise<void> {
    const category =
        await prisma.category.findFirst({
            where: {
                id: categoryId,
                isActive: true,
            },

            select: {
                id: true,
            },
        });

    if (!category) {
        throw new AppError(
            422,
            'Select an active event category',
            'ACTIVE_CATEGORY_REQUIRED',
        );
    }
}

async function createUniqueEventSlug(
    title: string,
): Promise<string> {
    const baseSlug =
        createSlug(
            title,
            170,
        );

    const existing =
        await prisma.event.findUnique({
            where: {
                slug: baseSlug,
            },

            select: {
                id: true,
            },
        });

    if (!existing) {
        return baseSlug;
    }

    for (
        let attempt = 0;
        attempt < 5;
        attempt += 1
    ) {
        const suffix =
            randomBytes(4)
                .toString('hex');

        const candidate =
            `${baseSlug.slice(0, 180)}-${suffix}`;

        const conflict =
            await prisma.event.findUnique({
                where: {
                    slug: candidate,
                },

                select: {
                    id: true,
                },
            });

        if (!conflict) {
            return candidate;
        }
    }

    throw new AppError(
        500,
        'A unique event address could not be generated',
        'EVENT_SLUG_GENERATION_FAILED',
    );
}

function requireFutureStart(
    startAt: Date,
): void {
    if (
        startAt.getTime() <=
        Date.now()
    ) {
        throw new AppError(
            422,
            'The event must start in the future',
            'EVENT_START_MUST_BE_FUTURE',
        );
    }
}

function normalizeApprovalRequirement(
    visibility:
        EventVisibility,
    approvalRequired: boolean,
): boolean {
    if (
        visibility ===
        EventVisibility.PRIVATE
    ) {
        return true;
    }

    return approvalRequired;
}

async function findOwnedEventState(
    eventId: string,
    organizerId: string,
) {
    const event =
        await prisma.event.findFirst({
            where: {
                id: eventId,
                organizerId,
                deletedAt: null,
            },

            include: {
                accessDetail: true,
                category: true,
            },
        });

    if (!event) {
        throw new AppError(
            404,
            'The event was not found',
            'EVENT_NOT_FOUND',
        );
    }

    return event;
}

function assertEditableStatus(
    status: EventStatus,
): void {
    if (
        status !==
        EventStatus.DRAFT &&
        status !==
        EventStatus.PUBLISHED
    ) {
        throw new AppError(
            409,
            'This event can no longer be edited',
            'EVENT_NOT_EDITABLE',
        );
    }
}

function createMergedEventState(
    current:
        Awaited<
            ReturnType<
                typeof findOwnedEventState
            >
        >,

    input:
        UpdateEventInput,
) {
    return eventStateSchema.parse({
        categoryId:
            input.categoryId ??
            current.categoryId,

        title:
            input.title ??
            current.title,

        summary:
            input.summary ??
            current.summary,

        description:
            input.description ??
            current.description,

        visibility:
            input.visibility ??
            current.visibility,

        format:
            input.format ??
            current.format,

        pricingType:
            input.pricingType ??
            current.pricingType,

        fee:
            input.fee ??
            Number(current.fee),

        currency:
            input.currency ??
            current.currency,

        capacity:
            input.capacity ===
                undefined
                ? current.capacity
                : input.capacity,

        waitlistEnabled:
            input.waitlistEnabled ??
            current.waitlistEnabled,

        approvalRequired:
            input.approvalRequired ??
            current.approvalRequired,

        registrationOpensAt:
            input.registrationOpensAt ===
                undefined
                ? current.registrationOpensAt
                : input
                    .registrationOpensAt,

        registrationClosesAt:
            input.registrationClosesAt ===
                undefined
                ? current
                    .registrationClosesAt
                : input
                    .registrationClosesAt,

        startAt:
            input.startAt ??
            current.startAt,

        endAt:
            input.endAt ??
            current.endAt,

        timezone:
            input.timezone ??
            current.timezone,

        locationLabel:
            input.locationLabel ===
                undefined
                ? current.locationLabel
                : input.locationLabel,

        city:
            input.city === undefined
                ? current.city
                : input.city,

        countryCode:
            input.countryCode ===
                undefined
                ? current.countryCode
                : input.countryCode,

        latitude:
            input.latitude ===
                undefined
                ? current.latitude ===
                    null
                    ? null
                    : Number(
                        current.latitude,
                    )
                : input.latitude,

        longitude:
            input.longitude ===
                undefined
                ? current.longitude ===
                    null
                    ? null
                    : Number(
                        current.longitude,
                    )
                : input.longitude,

        access: {
            exactVenueAddress:
                input.access
                    ?.exactVenueAddress ===
                    undefined
                    ? current.accessDetail
                        ?.exactVenueAddress ??
                    null
                    : input.access
                        .exactVenueAddress,

            meetingUrl:
                input.access
                    ?.meetingUrl ===
                    undefined
                    ? current.accessDetail
                        ?.meetingUrl ??
                    null
                    : input.access
                        .meetingUrl,

            accessInstructions:
                input.access
                    ?.accessInstructions ===
                    undefined
                    ? current.accessDetail
                        ?.accessInstructions ??
                    null
                    : input.access
                        .accessInstructions,

            contactPhone:
                input.access
                    ?.contactPhone ===
                    undefined
                    ? current.accessDetail
                        ?.contactPhone ??
                    null
                    : input.access
                        .contactPhone,
        },
    });
}

export async function createEvent(
    organizerId: string,
    input: CreateEventInput,
    context: AuditRequestContext,
) {
    requireFutureStart(
        input.startAt,
    );

    await requireActiveCategory(
        input.categoryId,
    );

    const slug =
        await createUniqueEventSlug(
            input.title,
        );

    const approvalRequired =
        normalizeApprovalRequirement(
            input.visibility,
            input.approvalRequired,
        );

    return prisma.$transaction(
        async (transaction) => {
            const event =
                await transaction.event.create({
                    data: {
                        organizerId,
                        categoryId:
                            input.categoryId,

                        title: input.title,
                        slug,
                        summary: input.summary,

                        description:
                            input.description,

                        visibility:
                            input.visibility,

                        format:
                            input.format,

                        pricingType:
                            input.pricingType,

                        fee: input.fee,

                        currency:
                            input.currency,

                        capacity:
                            input.capacity,

                        waitlistEnabled:
                            input.waitlistEnabled,

                        approvalRequired,

                        registrationOpensAt:
                            input
                                .registrationOpensAt,

                        registrationClosesAt:
                            input
                                .registrationClosesAt,

                        startAt:
                            input.startAt,

                        endAt:
                            input.endAt,

                        timezone:
                            input.timezone,

                        locationLabel:
                            input.locationLabel,

                        city:
                            input.city,

                        countryCode:
                            input.countryCode,

                        latitude:
                            input.latitude,

                        longitude:
                            input.longitude,

                        accessDetail: {
                            create: {
                                exactVenueAddress:
                                    input.access
                                        .exactVenueAddress,

                                meetingUrl:
                                    input.access
                                        .meetingUrl,

                                accessInstructions:
                                    input.access
                                        .accessInstructions,

                                contactPhone:
                                    input.access
                                        .contactPhone,
                            },
                        },
                    },

                    select:
                        ownerEventSelect,
                });

            await transaction.auditLog
                .create({
                    data: {
                        ...createAuditFields(
                            context,
                        ),

                        action:
                            'EVENT_CREATED',

                        entityType:
                            'Event',

                        entityId:
                            event.id,

                        metadata: {
                            slug:
                                event.slug,

                            status:
                                event.status,
                        },
                    },
                });

            return event;
        },
    );
}

export async function updateOwnedEvent(
    organizerId: string,
    eventId: string,
    input: UpdateEventInput,
    context: AuditRequestContext,
) {
    const current =
        await findOwnedEventState(
            eventId,
            organizerId,
        );

    assertEditableStatus(
        current.status,
    );

    const merged =
        createMergedEventState(
            current,
            input,
        );

    requireFutureStart(
        merged.startAt,
    );

    await requireActiveCategory(
        merged.categoryId,
    );

    const approvalRequired =
        normalizeApprovalRequirement(
            merged.visibility,
            merged.approvalRequired,
        );

    return prisma.$transaction(
        async (transaction) => {
            const claimed =
                await transaction.event
                    .updateMany({
                        where: {
                            id: eventId,
                            organizerId,
                            version:
                                input.version,

                            deletedAt: null,

                            status: {
                                in: [
                                    EventStatus.DRAFT,
                                    EventStatus.PUBLISHED,
                                ],
                            },
                        },

                        data: {
                            version: {
                                increment: 1,
                            },
                        },
                    });

            if (
                claimed.count !== 1
            ) {
                throw new AppError(
                    409,
                    'The event has changed since it was loaded. Refresh it and try again.',
                    'EVENT_VERSION_CONFLICT',
                );
            }

            const event =
                await transaction.event.update({
                    where: {
                        id: eventId,
                    },

                    data: {
                        categoryId:
                            merged.categoryId,

                        title:
                            merged.title,

                        summary:
                            merged.summary,

                        description:
                            merged.description,

                        visibility:
                            merged.visibility,

                        format:
                            merged.format,

                        pricingType:
                            merged.pricingType,

                        fee:
                            merged.fee,

                        currency:
                            merged.currency,

                        capacity:
                            merged.capacity,

                        waitlistEnabled:
                            merged
                                .waitlistEnabled,

                        approvalRequired,

                        registrationOpensAt:
                            merged
                                .registrationOpensAt,

                        registrationClosesAt:
                            merged
                                .registrationClosesAt,

                        startAt:
                            merged.startAt,

                        endAt:
                            merged.endAt,

                        timezone:
                            merged.timezone,

                        locationLabel:
                            merged.locationLabel,

                        city:
                            merged.city,

                        countryCode:
                            merged.countryCode,

                        latitude:
                            merged.latitude,

                        longitude:
                            merged.longitude,

                        accessDetail: {
                            upsert: {
                                create: {
                                    exactVenueAddress:
                                        merged.access
                                            .exactVenueAddress,

                                    meetingUrl:
                                        merged.access
                                            .meetingUrl,

                                    accessInstructions:
                                        merged.access
                                            .accessInstructions,

                                    contactPhone:
                                        merged.access
                                            .contactPhone,
                                },

                                update: {
                                    exactVenueAddress:
                                        merged.access
                                            .exactVenueAddress,

                                    meetingUrl:
                                        merged.access
                                            .meetingUrl,

                                    accessInstructions:
                                        merged.access
                                            .accessInstructions,

                                    contactPhone:
                                        merged.access
                                            .contactPhone,
                                },
                            },
                        },
                    },

                    select:
                        ownerEventSelect,
                });

            await transaction.auditLog
                .create({
                    data: {
                        ...createAuditFields(
                            context,
                        ),

                        action:
                            'EVENT_UPDATED',

                        entityType:
                            'Event',

                        entityId:
                            event.id,

                        metadata: {
                            previousVersion:
                                input.version,

                            newVersion:
                                event.version,

                            updatedFields:
                                Object.keys(input)
                                    .filter(
                                        (field) =>
                                            field !==
                                            'version',
                                    ),
                        },
                    },
                });

            return event;
        },
    );
}

export async function publishOwnedEvent(
    organizerId: string,
    eventId: string,
    version: number,
    context: AuditRequestContext,
) {
    const current =
        await findOwnedEventState(
            eventId,
            organizerId,
        );

    if (
        current.status !==
        EventStatus.DRAFT
    ) {
        throw new AppError(
            409,
            'Only a draft event can be published',
            'EVENT_NOT_DRAFT',
        );
    }

    const validated =
        eventStateSchema.parse({
            categoryId:
                current.categoryId,

            title:
                current.title,

            summary:
                current.summary,

            description:
                current.description,

            visibility:
                current.visibility,

            format:
                current.format,

            pricingType:
                current.pricingType,

            fee:
                Number(current.fee),

            currency:
                current.currency,

            capacity:
                current.capacity,

            waitlistEnabled:
                current.waitlistEnabled,

            approvalRequired:
                current
                    .approvalRequired,

            registrationOpensAt:
                current
                    .registrationOpensAt,

            registrationClosesAt:
                current
                    .registrationClosesAt,

            startAt:
                current.startAt,

            endAt:
                current.endAt,

            timezone:
                current.timezone,

            locationLabel:
                current.locationLabel,

            city:
                current.city,

            countryCode:
                current.countryCode,

            latitude:
                current.latitude ===
                    null
                    ? null
                    : Number(
                        current.latitude,
                    ),

            longitude:
                current.longitude ===
                    null
                    ? null
                    : Number(
                        current.longitude,
                    ),

            access: {
                exactVenueAddress:
                    current.accessDetail
                        ?.exactVenueAddress ??
                    null,

                meetingUrl:
                    current.accessDetail
                        ?.meetingUrl ??
                    null,

                accessInstructions:
                    current.accessDetail
                        ?.accessInstructions ??
                    null,

                contactPhone:
                    current.accessDetail
                        ?.contactPhone ??
                    null,
            },
        });

    requireFutureStart(
        validated.startAt,
    );

    await requireActiveCategory(
        validated.categoryId,
    );

    return prisma.$transaction(
        async (transaction) => {
            const now = new Date();

            const claimed =
                await transaction.event
                    .updateMany({
                        where: {
                            id: eventId,
                            organizerId,
                            version,
                            status:
                                EventStatus.DRAFT,

                            deletedAt: null,
                        },

                        data: {
                            status:
                                EventStatus.PUBLISHED,

                            publishedAt: now,

                            version: {
                                increment: 1,
                            },
                        },
                    });

            if (
                claimed.count !== 1
            ) {
                throw new AppError(
                    409,
                    'The event has changed since it was loaded. Refresh it and try again.',
                    'EVENT_VERSION_CONFLICT',
                );
            }

            const event =
                await transaction.event
                    .findUniqueOrThrow({
                        where: {
                            id: eventId,
                        },

                        select:
                            ownerEventSelect,
                    });

            await transaction.auditLog
                .create({
                    data: {
                        ...createAuditFields(
                            context,
                        ),

                        action:
                            'EVENT_PUBLISHED',

                        entityType:
                            'Event',

                        entityId:
                            event.id,

                        metadata: {
                            slug:
                                event.slug,

                            previousVersion:
                                version,

                            newVersion:
                                event.version,
                        },
                    },
                });

            return event;
        },
    );
}

export async function cancelOwnedEvent(
    organizerId: string,
    eventId: string,
    version: number,
    reason: string,
    context: AuditRequestContext,
) {
    const current =
        await findOwnedEventState(
            eventId,
            organizerId,
        );

    if (
        current.status !==
        EventStatus.PUBLISHED
    ) {
        throw new AppError(
            409,
            'Only a published event can be cancelled',
            'EVENT_NOT_PUBLISHED',
        );
    }

    return prisma.$transaction(
        async (transaction) => {
            const now = new Date();

            const claimed =
                await transaction.event
                    .updateMany({
                        where: {
                            id: eventId,
                            organizerId,
                            version,
                            status:
                                EventStatus.PUBLISHED,

                            deletedAt: null,
                        },

                        data: {
                            status:
                                EventStatus.CANCELLED,

                            cancelledAt: now,

                            cancellationReason:
                                reason,

                            version: {
                                increment: 1,
                            },
                        },
                    });

            if (
                claimed.count !== 1
            ) {
                throw new AppError(
                    409,
                    'The event has changed since it was loaded. Refresh it and try again.',
                    'EVENT_VERSION_CONFLICT',
                );
            }

            const event =
                await transaction.event
                    .findUniqueOrThrow({
                        where: {
                            id: eventId,
                        },

                        select:
                            ownerEventSelect,
                    });

            await transaction.auditLog
                .create({
                    data: {
                        ...createAuditFields(
                            context,
                        ),

                        action:
                            'EVENT_CANCELLED',

                        entityType:
                            'Event',

                        entityId:
                            event.id,

                        metadata: {
                            reason,

                            previousVersion:
                                version,

                            newVersion:
                                event.version,
                        },
                    },
                });

            return event;
        },
    );
}

export async function deleteOwnedDraftEvent(
    organizerId: string,
    eventId: string,
    version: number,
    context: AuditRequestContext,
) {
    const current =
        await findOwnedEventState(
            eventId,
            organizerId,
        );

    if (
        current.status !==
        EventStatus.DRAFT
    ) {
        throw new AppError(
            409,
            'Only a draft event can be deleted. Published events must be cancelled.',
            'ONLY_DRAFT_EVENT_CAN_BE_DELETED',
        );
    }

    return prisma.$transaction(
        async (transaction) => {
            const deletedAt =
                new Date();

            const claimed =
                await transaction.event
                    .updateMany({
                        where: {
                            id: eventId,
                            organizerId,
                            version,
                            status:
                                EventStatus.DRAFT,

                            deletedAt: null,
                        },

                        data: {
                            status:
                                EventStatus.ARCHIVED,

                            deletedAt,

                            version: {
                                increment: 1,
                            },
                        },
                    });

            if (
                claimed.count !== 1
            ) {
                throw new AppError(
                    409,
                    'The event has changed since it was loaded. Refresh it and try again.',
                    'EVENT_VERSION_CONFLICT',
                );
            }

            await transaction.auditLog
                .create({
                    data: {
                        ...createAuditFields(
                            context,
                        ),

                        action:
                            'EVENT_DRAFT_DELETED',

                        entityType:
                            'Event',

                        entityId:
                            eventId,
                    },
                });

            return {
                eventId,
                deletedAt,
            };
        },
    );
}

export async function getOwnedEvent(
    organizerId: string,
    eventId: string,
) {
    const event =
        await prisma.event.findFirst({
            where: {
                id: eventId,
                organizerId,
                deletedAt: null,
            },

            select:
                ownerEventSelect,
        });

    if (!event) {
        throw new AppError(
            404,
            'The event was not found',
            'EVENT_NOT_FOUND',
        );
    }

    return event;
}

export async function listOwnedEvents(
    organizerId: string,
    input: OwnerEventQuery,
) {
    const where:
        Prisma.EventWhereInput =
    {
        organizerId,
        deletedAt: null,

        ...(input.status
            ? {
                status:
                    input.status,
            }
            : {}),

        ...(input.q
            ? {
                OR: [
                    {
                        title: {
                            contains:
                                input.q,

                            mode:
                                'insensitive',
                        },
                    },
                    {
                        summary: {
                            contains:
                                input.q,

                            mode:
                                'insensitive',
                        },
                    },
                ],
            }
            : {}),
    };

    const skip =
        (input.page - 1) *
        input.limit;

    const [
        events,
        totalItems,
    ] = await prisma.$transaction([
        prisma.event.findMany({
            where,
            skip,
            take: input.limit,

            orderBy: {
                createdAt:
                    input.sortOrder,
            },

            select:
                ownerEventSelect,
        }),

        prisma.event.count({
            where,
        }),
    ]);

    return {
        events,

        pagination:
            createPaginationMetadata(
                input.page,
                input.limit,
                totalItems,
            ),
    };
}

export async function listPublicEvents(
    input: PublicEventQuery,
) {
    const startFrom =
        input.startFrom ??
        new Date();

    const where:
        Prisma.EventWhereInput =
    {
        status:
            EventStatus.PUBLISHED,

        visibility:
            EventVisibility.PUBLIC,

        deletedAt: null,

        startAt: {
            gte: startFrom,

            ...(input.startTo
                ? {
                    lte:
                        input.startTo,
                }
                : {}),
        },

        ...(input.q
            ? {
                OR: [
                    {
                        title: {
                            contains:
                                input.q,

                            mode:
                                'insensitive',
                        },
                    },
                    {
                        summary: {
                            contains:
                                input.q,

                            mode:
                                'insensitive',
                        },
                    },
                    {
                        description: {
                            contains:
                                input.q,

                            mode:
                                'insensitive',
                        },
                    },
                    {
                        organizer: {
                            profile: {
                                is: {
                                    displayName: {
                                        contains:
                                            input.q,

                                        mode:
                                            'insensitive',
                                    },
                                },
                            },
                        },
                    },
                ],
            }
            : {}),

        ...(input.category
            ? {
                category: {
                    is: {
                        slug:
                            input.category,

                        isActive: true,
                    },
                },
            }
            : {}),

        ...(input.format
            ? {
                format:
                    input.format,
            }
            : {}),

        ...(input.pricingType
            ? {
                pricingType:
                    input.pricingType,
            }
            : {}),

        ...(input.city
            ? {
                city: {
                    contains:
                        input.city,

                    mode:
                        'insensitive',
                },
            }
            : {}),

        ...(input.feeMin !==
            undefined ||
            input.feeMax !==
            undefined
            ? {
                fee: {
                    ...(input.feeMin !==
                        undefined
                        ? {
                            gte:
                                input.feeMin,
                        }
                        : {}),

                    ...(input.feeMax !==
                        undefined
                        ? {
                            lte:
                                input.feeMax,
                        }
                        : {}),
                },
            }
            : {}),
    };

    const skip =
        (input.page - 1) *
        input.limit;

    const orderBy =
        {
            [input.sortBy]:
                input.sortOrder,
        } as
        Prisma.EventOrderByWithRelationInput;

    const [
        events,
        totalItems,
    ] = await prisma.$transaction([
        prisma.event.findMany({
            where,
            skip,
            take: input.limit,
            orderBy,

            select:
                eventCardSelect,
        }),

        prisma.event.count({
            where,
        }),
    ]);

    return {
        events,

        pagination:
            createPaginationMetadata(
                input.page,
                input.limit,
                totalItems,
            ),

        filters: {
            q:
                input.q ?? null,

            category:
                input.category ?? null,

            format:
                input.format ?? null,

            pricingType:
                input.pricingType ??
                null,

            city:
                input.city ?? null,

            feeMin:
                input.feeMin ?? null,

            feeMax:
                input.feeMax ?? null,

            startFrom,
            startTo:
                input.startTo ?? null,

            sortBy:
                input.sortBy,

            sortOrder:
                input.sortOrder,
        },
    };
}

export async function getPublicEventBySlug(
    slug: string,
) {
    const event =
        await prisma.event.findFirst({
            where: {
                slug,

                status:
                    EventStatus.PUBLISHED,

                visibility: {
                    in: [
                        EventVisibility.PUBLIC,
                        EventVisibility.UNLISTED,
                    ],
                },

                deletedAt: null,
            },

            select:
                publicEventDetailSelect,
        });

    if (!event) {
        throw new AppError(
            404,
            'The public event was not found',
            'PUBLIC_EVENT_NOT_FOUND',
        );
    }

    const relatedEvents =
        event.category
            ? await prisma.event
                .findMany({
                    where: {
                        id: {
                            not: event.id,
                        },

                        categoryId:
                            event.category.id,

                        status:
                            EventStatus.PUBLISHED,

                        visibility:
                            EventVisibility.PUBLIC,

                        deletedAt: null,

                        startAt: {
                            gt: new Date(),
                        },
                    },

                    orderBy: {
                        startAt: 'asc',
                    },

                    take: 4,

                    select:
                        eventCardSelect,
                })
            : [];

    const approvedParticipants =
        event._count.registrations;

    const remainingCapacity =
        event.capacity === null
            ? null
            : Math.max(
                event.capacity -
                approvedParticipants,
                0,
            );

    return {
        ...event,

        availability: {
            approvedParticipants,
            remainingCapacity,

            isFull:
                remainingCapacity === 0,
        },

        relatedEvents,
    };
}