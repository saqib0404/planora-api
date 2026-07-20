import {
    randomBytes,
} from 'node:crypto';

import {
    EventStatus,
    EventVisibility,
    NotificationType,
    PricingType,
    Prisma,
    RegistrationSource,
    RegistrationStatus,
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
    prisma,
} from '../../lib/prisma.js';
import {
    requireEventManagerAccess,
} from '../event/permissions/event-permission.service.js';
import {
    createInAppNotification,
} from '../notification/notification.service.js';
import {
    ACTIVE_REGISTRATION_STATUSES,
    createPaymentExpiration,
    registrationConsumesSeat,
    REUSABLE_REGISTRATION_STATUSES,
} from './registration.constants.js';
import {
    getNextWaitlistPosition,
    getRemainingCapacity,
    lockEventRow,
    normalizeWaitlistPositions,
    promoteWaitlistInTransaction,
} from './registration-capacity.service.js';
import {
    attendeeRegistrationSelect,
    organizerRegistrationSelect,
} from './registration.select.js';
import type {
    AttendeeRegistrationQuery,
    OrganizerRegistrationQuery,
} from './registration.validation.js';

function createAuditFields(
    context: AuditRequestContext,
) {
    return {
        actorId:
            context.actorId,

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

function generateRegistrationCode():
    string {
    return `PLN-${randomBytes(6)
        .toString('hex')
        .toUpperCase()}`;
}

function validateRegistrationWindow(
    event: {
        status: EventStatus;
        registrationOpensAt:
        Date | null;

        registrationClosesAt:
        Date | null;

        startAt: Date;
    },
): void {
    const now = new Date();

    if (
        event.status !==
        EventStatus.PUBLISHED
    ) {
        throw new AppError(
            409,
            'Registration is unavailable because this event is not published',
            'EVENT_NOT_OPEN_FOR_REGISTRATION',
        );
    }

    if (
        event.startAt.getTime() <=
        now.getTime()
    ) {
        throw new AppError(
            409,
            'Registration is closed because the event has started',
            'EVENT_REGISTRATION_CLOSED',
        );
    }

    if (
        event.registrationOpensAt &&
        event.registrationOpensAt
            .getTime() >
        now.getTime()
    ) {
        throw new AppError(
            409,
            'Registration has not opened yet',
            'EVENT_REGISTRATION_NOT_OPEN',
        );
    }

    if (
        event.registrationClosesAt &&
        event.registrationClosesAt
            .getTime() <=
        now.getTime()
    ) {
        throw new AppError(
            409,
            'Registration is closed for this event',
            'EVENT_REGISTRATION_CLOSED',
        );
    }
}

function isActiveRegistration(
    status: RegistrationStatus,
): boolean {
    return ACTIVE_REGISTRATION_STATUSES
        .includes(status);
}

function canReuseRegistration(
    status: RegistrationStatus,
): boolean {
    return REUSABLE_REGISTRATION_STATUSES
        .includes(status);
}

export async function registerForEvent(
    eventId: string,
    userId: string,
    context: AuditRequestContext,
) {
    return prisma.$transaction(
        async (transaction) => {
            await lockEventRow(
                transaction,
                eventId,
            );

            const event =
                await transaction.event
                    .findUnique({
                        where: {
                            id: eventId,
                        },

                        select: {
                            id: true,
                            organizerId: true,
                            title: true,
                            slug: true,
                            status: true,
                            visibility: true,
                            pricingType: true,
                            capacity: true,
                            waitlistEnabled: true,
                            approvalRequired: true,
                            registrationOpensAt:
                                true,

                            registrationClosesAt:
                                true,

                            startAt: true,
                            deletedAt: true,
                        },
                    });

            if (
                !event ||
                event.deletedAt
            ) {
                throw new AppError(
                    404,
                    'The event was not found',
                    'EVENT_NOT_FOUND',
                );
            }

            validateRegistrationWindow(
                event,
            );

            if (
                event.organizerId ===
                userId
            ) {
                throw new AppError(
                    409,
                    'Event owners cannot register for their own event',
                    'EVENT_OWNER_CANNOT_REGISTER',
                );
            }

            if (
                event.visibility ===
                EventVisibility.PRIVATE
            ) {
                throw new AppError(
                    403,
                    'An invitation is required to register for this private event',
                    'EVENT_INVITATION_REQUIRED',
                );
            }

            const existingRegistration =
                await transaction
                    .eventRegistration
                    .findUnique({
                        where: {
                            eventId_userId: {
                                eventId,
                                userId,
                            },
                        },

                        select: {
                            id: true,
                            status: true,
                            registrationCode:
                                true,
                        },
                    });

            if (
                existingRegistration
                    ?.status ===
                RegistrationStatus.BANNED
            ) {
                throw new AppError(
                    403,
                    'You cannot register for this event',
                    'EVENT_REGISTRATION_BANNED',
                );
            }

            if (
                existingRegistration &&
                isActiveRegistration(
                    existingRegistration.status,
                )
            ) {
                throw new AppError(
                    409,
                    'You already have an active registration for this event',
                    'REGISTRATION_ALREADY_ACTIVE',
                );
            }

            if (
                existingRegistration &&
                !canReuseRegistration(
                    existingRegistration.status,
                )
            ) {
                throw new AppError(
                    409,
                    'The existing registration cannot be restarted',
                    'REGISTRATION_CANNOT_BE_REUSED',
                );
            }

            const now = new Date();

            let status:
                RegistrationStatus;

            let waitlistPosition:
                number | null = null;

            let paymentExpiresAt:
                Date | null = null;

            if (event.approvalRequired) {
                status =
                    RegistrationStatus
                        .PENDING_APPROVAL;
            } else {
                const remainingCapacity =
                    await getRemainingCapacity(
                        transaction,
                        event.id,
                        event.capacity,
                    );

                const hasAvailableSeat =
                    remainingCapacity === null ||
                    remainingCapacity > 0;

                if (hasAvailableSeat) {
                    if (
                        event.pricingType ===
                        PricingType.PAID
                    ) {
                        status =
                            RegistrationStatus
                                .PENDING_PAYMENT;

                        paymentExpiresAt =
                            createPaymentExpiration(
                                now,
                            );
                    } else {
                        status =
                            RegistrationStatus
                                .APPROVED;
                    }
                } else if (
                    event.waitlistEnabled
                ) {
                    status =
                        RegistrationStatus
                            .WAITLISTED;

                    waitlistPosition =
                        await getNextWaitlistPosition(
                            transaction,
                            event.id,
                        );
                } else {
                    throw new AppError(
                        409,
                        'The event has reached its capacity',
                        'EVENT_CAPACITY_REACHED',
                    );
                }
            }

            const resetData = {
                status,
                source:
                    RegistrationSource.SELF,

                invitationId: null,
                waitlistPosition,
                paymentExpiresAt,
                requestedAt: now,
                reviewedAt: null,
                reviewedById: null,
                reviewNote: null,
                cancelledAt: null,
                cancellationReason:
                    null,

                bannedAt: null,
                bannedById: null,
                banReason: null,
            };

            const registration =
                existingRegistration
                    ? await transaction
                        .eventRegistration
                        .update({
                            where: {
                                id:
                                    existingRegistration
                                        .id,
                            },

                            data: resetData,

                            select:
                                attendeeRegistrationSelect,
                        })
                    : await transaction
                        .eventRegistration
                        .create({
                            data: {
                                registrationCode:
                                    generateRegistrationCode(),

                                eventId,
                                userId,
                                ...resetData,
                            },

                            select:
                                attendeeRegistrationSelect,
                        });

            await createInAppNotification(
                transaction,
                {
                    userId:
                        event.organizerId,

                    type:
                        NotificationType
                            .REGISTRATION_SUBMITTED,

                    title:
                        'New event registration',

                    body:
                        `A participant registered for ${event.title}.`,

                    data: {
                        eventId:
                            event.id,

                        eventSlug:
                            event.slug,

                        registrationId:
                            registration.id,

                        status:
                            registration.status,
                    },
                },
            );

            if (
                status ===
                RegistrationStatus.APPROVED
            ) {
                await createInAppNotification(
                    transaction,
                    {
                        userId,

                        type:
                            NotificationType
                                .REGISTRATION_APPROVED,

                        title:
                            'Registration approved',

                        body:
                            `Your registration for ${event.title} is confirmed.`,

                        data: {
                            eventId:
                                event.id,

                            eventSlug:
                                event.slug,

                            registrationId:
                                registration.id,
                        },
                    },
                );
            }

            await transaction.auditLog
                .create({
                    data: {
                        ...createAuditFields(
                            context,
                        ),

                        action:
                            'EVENT_REGISTRATION_CREATED',

                        entityType:
                            'EventRegistration',

                        entityId:
                            registration.id,

                        metadata: {
                            eventId,
                            status,
                            source:
                                RegistrationSource.SELF,

                            waitlistPosition,
                        },
                    },
                });

            return registration;
        },
        {
            maxWait: 5000,
            timeout: 15000,
        },
    );
}

export async function getMyEventRegistration(
    eventId: string,
    userId: string,
) {
    const registration =
        await prisma
            .eventRegistration
            .findUnique({
                where: {
                    eventId_userId: {
                        eventId,
                        userId,
                    },
                },

                select:
                    attendeeRegistrationSelect,
            });

    return {
        registered:
            registration !== null,

        registration,
    };
}

export async function listMyRegistrations(
    userId: string,
    input:
        AttendeeRegistrationQuery,
) {
    const where:
        Prisma.EventRegistrationWhereInput =
    {
        userId,

        ...(input.status
            ? {
                status:
                    input.status,
            }
            : {}),

        ...(input.upcoming !==
            undefined
            ? {
                event: {
                    startAt:
                        input.upcoming
                            ? {
                                gt:
                                    new Date(),
                            }
                            : {
                                lte:
                                    new Date(),
                            },
                },
            }
            : {}),
    };

    const skip =
        (input.page - 1) *
        input.limit;

    const [
        registrations,
        totalItems,
    ] = await prisma.$transaction([
        prisma.eventRegistration
            .findMany({
                where,
                skip,
                take: input.limit,

                orderBy: {
                    requestedAt:
                        input.sortOrder,
                },

                select:
                    attendeeRegistrationSelect,
            }),

        prisma.eventRegistration
            .count({
                where,
            }),
    ]);

    return {
        registrations,

        pagination:
            createPaginationMetadata(
                input.page,
                input.limit,
                totalItems,
            ),
    };
}

export async function cancelMyRegistration(
    registrationId: string,
    userId: string,
    reason: string,
    context: AuditRequestContext,
) {
    const registrationReference =
        await prisma
            .eventRegistration
            .findFirst({
                where: {
                    id: registrationId,
                    userId,
                },

                select: {
                    eventId: true,
                },
            });

    if (!registrationReference) {
        throw new AppError(
            404,
            'The registration was not found',
            'REGISTRATION_NOT_FOUND',
        );
    }

    return prisma.$transaction(
        async (transaction) => {
            await lockEventRow(
                transaction,
                registrationReference
                    .eventId,
            );

            const registration =
                await transaction
                    .eventRegistration
                    .findFirst({
                        where: {
                            id: registrationId,
                            userId,
                        },

                        include: {
                            event: {
                                select: {
                                    id: true,
                                    organizerId: true,
                                    title: true,
                                    slug: true,
                                    status: true,
                                    pricingType: true,
                                    capacity: true,
                                    waitlistEnabled:
                                        true,

                                    startAt: true,
                                },
                            },
                        },
                    });

            if (!registration) {
                throw new AppError(
                    404,
                    'The registration was not found',
                    'REGISTRATION_NOT_FOUND',
                );
            }

            if (
                registration.event.startAt
                    .getTime() <= Date.now()
            ) {
                throw new AppError(
                    409,
                    'The registration cannot be cancelled after the event starts',
                    'REGISTRATION_CANCELLATION_CLOSED',
                );
            }

            if (
                !ACTIVE_REGISTRATION_STATUSES
                    .includes(
                        registration.status,
                    )
            ) {
                throw new AppError(
                    409,
                    'This registration is not active',
                    'REGISTRATION_NOT_ACTIVE',
                );
            }

            const releasedSeat =
                registrationConsumesSeat(
                    registration.status,
                );

            const wasWaitlisted =
                registration.status ===
                RegistrationStatus
                    .WAITLISTED;

            const updated =
                await transaction
                    .eventRegistration
                    .update({
                        where: {
                            id: registration.id,
                        },

                        data: {
                            status:
                                RegistrationStatus
                                    .CANCELLED,

                            waitlistPosition:
                                null,

                            paymentExpiresAt:
                                null,

                            cancelledAt:
                                new Date(),

                            cancellationReason:
                                reason,
                        },

                        select:
                            attendeeRegistrationSelect,
                    });

            if (wasWaitlisted) {
                await normalizeWaitlistPositions(
                    transaction,
                    registration.event.id,
                );
            }

            let promotedRegistrations:
                string[] = [];

            if (
                releasedSeat &&
                registration.event
                    .waitlistEnabled
            ) {
                promotedRegistrations =
                    await promoteWaitlistInTransaction(
                        transaction,
                        registration.event,
                    );
            }

            await createInAppNotification(
                transaction,
                {
                    userId:
                        registration.event
                            .organizerId,

                    type:
                        NotificationType.SYSTEM,

                    title:
                        'Registration cancelled',

                    body:
                        `A participant cancelled their registration for ${registration.event.title}.`,

                    data: {
                        eventId:
                            registration.event.id,

                        registrationId:
                            registration.id,

                        promotedRegistrations,
                    },
                },
            );

            await transaction.auditLog
                .create({
                    data: {
                        ...createAuditFields(
                            context,
                        ),

                        action:
                            'EVENT_REGISTRATION_CANCELLED',

                        entityType:
                            'EventRegistration',

                        entityId:
                            registration.id,

                        metadata: {
                            previousStatus:
                                registration.status,

                            reason,

                            promotedRegistrations,
                        },
                    },
                });

            return {
                registration: updated,
                promotedRegistrations,
            };
        },
        {
            maxWait: 5000,
            timeout: 15000,
        },
    );
}

export async function listEventRegistrations(
    eventId: string,
    requesterId: string,
    input:
        OrganizerRegistrationQuery,
) {
    await requireEventManagerAccess(
        eventId,
        requesterId,
    );

    const where:
        Prisma.EventRegistrationWhereInput =
    {
        eventId,

        ...(input.status
            ? {
                status:
                    input.status,
            }
            : {}),

        ...(input.source
            ? {
                source:
                    input.source,
            }
            : {}),

        ...(input.q
            ? {
                OR: [
                    {
                        registrationCode: {
                            contains:
                                input.q,

                            mode:
                                'insensitive',
                        },
                    },
                    {
                        user: {
                            email: {
                                contains:
                                    input.q,

                                mode:
                                    'insensitive',
                            },
                        },
                    },
                    {
                        user: {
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
                    {
                        user: {
                            profile: {
                                is: {
                                    username: {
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
    };

    const skip =
        (input.page - 1) *
        input.limit;

    const orderBy =
        {
            [input.sortBy]:
                input.sortOrder,
        } as
        Prisma.EventRegistrationOrderByWithRelationInput;

    const [
        registrations,
        totalItems,
        groupedStatuses,
    ] = await prisma.$transaction([
        prisma.eventRegistration
            .findMany({
                where,
                skip,
                take: input.limit,
                orderBy,

                select:
                    organizerRegistrationSelect,
            }),

        prisma.eventRegistration
            .count({
                where,
            }),

        prisma.eventRegistration
            .groupBy({
                by: ['status'],

                where: {
                    eventId,
                },

                _count: {
                    _all: true,
                },
            }),
    ]);

    const statusCounts =
        Object.fromEntries(
            groupedStatuses.map(
                (group) => [
                    group.status,
                    group._count._all,
                ],
            ),
        );

    return {
        registrations,
        statusCounts,

        pagination:
            createPaginationMetadata(
                input.page,
                input.limit,
                totalItems,
            ),
    };
}

export async function approveRegistration(
    eventId: string,
    registrationId: string,
    reviewerId: string,
    note: string | null,
    context: AuditRequestContext,
) {
    await requireEventManagerAccess(
        eventId,
        reviewerId,
    );

    return prisma.$transaction(
        async (transaction) => {
            await lockEventRow(
                transaction,
                eventId,
            );

            const registration =
                await transaction
                    .eventRegistration
                    .findFirst({
                        where: {
                            id: registrationId,
                            eventId,
                        },

                        include: {
                            event: {
                                select: {
                                    id: true,
                                    title: true,
                                    slug: true,
                                    status: true,
                                    pricingType: true,
                                    capacity: true,
                                    waitlistEnabled:
                                        true,

                                    startAt: true,
                                },
                            },
                        },
                    });

            if (!registration) {
                throw new AppError(
                    404,
                    'The registration was not found',
                    'REGISTRATION_NOT_FOUND',
                );
            }

            if (
                registration.status !==
                RegistrationStatus
                    .PENDING_APPROVAL
            ) {
                throw new AppError(
                    409,
                    'Only a pending registration can be approved',
                    'REGISTRATION_NOT_PENDING_APPROVAL',
                );
            }

            const remainingCapacity =
                await getRemainingCapacity(
                    transaction,
                    eventId,
                    registration.event
                        .capacity,
                );

            const hasAvailableSeat =
                remainingCapacity === null ||
                remainingCapacity > 0;

            let nextStatus:
                RegistrationStatus;

            let waitlistPosition:
                number | null = null;

            let paymentExpiresAt:
                Date | null = null;

            if (hasAvailableSeat) {
                if (
                    registration.event
                        .pricingType ===
                    PricingType.PAID
                ) {
                    nextStatus =
                        RegistrationStatus
                            .PENDING_PAYMENT;

                    paymentExpiresAt =
                        createPaymentExpiration();
                } else {
                    nextStatus =
                        RegistrationStatus
                            .APPROVED;
                }
            } else if (
                registration.event
                    .waitlistEnabled
            ) {
                nextStatus =
                    RegistrationStatus
                        .WAITLISTED;

                waitlistPosition =
                    await getNextWaitlistPosition(
                        transaction,
                        eventId,
                    );
            } else {
                throw new AppError(
                    409,
                    'The event has reached its capacity',
                    'EVENT_CAPACITY_REACHED',
                );
            }

            const updated =
                await transaction
                    .eventRegistration
                    .update({
                        where: {
                            id:
                                registration.id,
                        },

                        data: {
                            status:
                                nextStatus,

                            waitlistPosition,
                            paymentExpiresAt,

                            reviewedAt:
                                new Date(),

                            reviewedById:
                                reviewerId,

                            reviewNote:
                                note,
                        },

                        select:
                            organizerRegistrationSelect,
                    });

            await createInAppNotification(
                transaction,
                {
                    userId:
                        registration.userId,

                    type:
                        nextStatus ===
                            RegistrationStatus
                                .APPROVED
                            ? NotificationType
                                .REGISTRATION_APPROVED
                            : nextStatus ===
                                RegistrationStatus
                                    .WAITLISTED
                                ? NotificationType
                                    .REGISTRATION_SUBMITTED
                                : NotificationType
                                    .REGISTRATION_APPROVED,

                    title:
                        nextStatus ===
                            RegistrationStatus
                                .WAITLISTED
                            ? 'You joined the waitlist'
                            : nextStatus ===
                                RegistrationStatus
                                    .PENDING_PAYMENT
                                ? 'Registration approved — payment required'
                                : 'Registration approved',

                    body:
                        nextStatus ===
                            RegistrationStatus
                                .WAITLISTED
                            ? `Your request for ${registration.event.title} was approved, but the event is full. You are now on the waitlist.`
                            : nextStatus ===
                                RegistrationStatus
                                    .PENDING_PAYMENT
                                ? `Your request for ${registration.event.title} was approved. Complete payment before the reservation expires.`
                                : `Your registration for ${registration.event.title} is confirmed.`,

                    data: {
                        eventId,
                        registrationId:
                            registration.id,

                        status:
                            nextStatus,

                        waitlistPosition,
                    },
                },
            );

            await transaction.auditLog
                .create({
                    data: {
                        ...createAuditFields(
                            context,
                        ),

                        action:
                            'EVENT_REGISTRATION_APPROVED',

                        entityType:
                            'EventRegistration',

                        entityId:
                            registration.id,

                        metadata: {
                            previousStatus:
                                registration.status,

                            newStatus:
                                nextStatus,

                            waitlistPosition,
                            note,
                        },
                    },
                });

            return updated;
        },
        {
            maxWait: 5000,
            timeout: 15000,
        },
    );
}

export async function rejectRegistration(
    eventId: string,
    registrationId: string,
    reviewerId: string,
    reason: string,
    context: AuditRequestContext,
) {
    await requireEventManagerAccess(
        eventId,
        reviewerId,
    );

    return prisma.$transaction(
        async (transaction) => {
            await lockEventRow(
                transaction,
                eventId,
            );

            const registration =
                await transaction
                    .eventRegistration
                    .findFirst({
                        where: {
                            id: registrationId,
                            eventId,
                        },

                        include: {
                            event: {
                                select: {
                                    id: true,
                                    title: true,
                                },
                            },
                        },
                    });

            if (!registration) {
                throw new AppError(
                    404,
                    'The registration was not found',
                    'REGISTRATION_NOT_FOUND',
                );
            }

            if (
                ![
                    RegistrationStatus
                        .PENDING_APPROVAL,

                    RegistrationStatus
                        .WAITLISTED,
                ].includes(
                    registration.status as any,
                )
            ) {
                throw new AppError(
                    409,
                    'This registration cannot be rejected in its current state',
                    'REGISTRATION_CANNOT_BE_REJECTED',
                );
            }

            const wasWaitlisted =
                registration.status ===
                RegistrationStatus
                    .WAITLISTED;

            const updated =
                await transaction
                    .eventRegistration
                    .update({
                        where: {
                            id:
                                registration.id,
                        },

                        data: {
                            status:
                                RegistrationStatus
                                    .REJECTED,

                            waitlistPosition:
                                null,

                            paymentExpiresAt:
                                null,

                            reviewedAt:
                                new Date(),

                            reviewedById:
                                reviewerId,

                            reviewNote:
                                reason,
                        },

                        select:
                            organizerRegistrationSelect,
                    });

            if (wasWaitlisted) {
                await normalizeWaitlistPositions(
                    transaction,
                    eventId,
                );
            }

            await createInAppNotification(
                transaction,
                {
                    userId:
                        registration.userId,

                    type:
                        NotificationType
                            .REGISTRATION_REJECTED,

                    title:
                        'Registration not approved',

                    body:
                        `Your registration request for ${registration.event.title} was not approved.`,

                    data: {
                        eventId,
                        registrationId:
                            registration.id,
                    },
                },
            );

            await transaction.auditLog
                .create({
                    data: {
                        ...createAuditFields(
                            context,
                        ),

                        action:
                            'EVENT_REGISTRATION_REJECTED',

                        entityType:
                            'EventRegistration',

                        entityId:
                            registration.id,

                        metadata: {
                            previousStatus:
                                registration.status,

                            reason,
                        },
                    },
                });

            return updated;
        },
        {
            maxWait: 5000,
            timeout: 15000,
        },
    );
}

export async function banRegistration(
    eventId: string,
    registrationId: string,
    moderatorId: string,
    reason: string,
    context: AuditRequestContext,
) {
    await requireEventManagerAccess(
        eventId,
        moderatorId,
    );

    return prisma.$transaction(
        async (transaction) => {
            await lockEventRow(
                transaction,
                eventId,
            );

            const registration =
                await transaction
                    .eventRegistration
                    .findFirst({
                        where: {
                            id: registrationId,
                            eventId,
                        },

                        include: {
                            event: {
                                select: {
                                    id: true,
                                    title: true,
                                    slug: true,
                                    status: true,
                                    pricingType: true,
                                    capacity: true,
                                    waitlistEnabled:
                                        true,

                                    startAt: true,
                                },
                            },
                        },
                    });

            if (!registration) {
                throw new AppError(
                    404,
                    'The registration was not found',
                    'REGISTRATION_NOT_FOUND',
                );
            }

            if (
                registration.status ===
                RegistrationStatus.BANNED
            ) {
                throw new AppError(
                    409,
                    'The participant is already banned',
                    'REGISTRATION_ALREADY_BANNED',
                );
            }

            const releasedSeat =
                registrationConsumesSeat(
                    registration.status,
                );

            const wasWaitlisted =
                registration.status ===
                RegistrationStatus
                    .WAITLISTED;

            const updated =
                await transaction
                    .eventRegistration
                    .update({
                        where: {
                            id:
                                registration.id,
                        },

                        data: {
                            status:
                                RegistrationStatus
                                    .BANNED,

                            waitlistPosition:
                                null,

                            paymentExpiresAt:
                                null,

                            bannedAt:
                                new Date(),

                            bannedById:
                                moderatorId,

                            banReason:
                                reason,
                        },

                        select:
                            organizerRegistrationSelect,
                    });

            if (wasWaitlisted) {
                await normalizeWaitlistPositions(
                    transaction,
                    eventId,
                );
            }

            let promotedRegistrations:
                string[] = [];

            if (
                releasedSeat &&
                registration.event
                    .waitlistEnabled
            ) {
                promotedRegistrations =
                    await promoteWaitlistInTransaction(
                        transaction,
                        registration.event,
                    );
            }

            await createInAppNotification(
                transaction,
                {
                    userId:
                        registration.userId,

                    type:
                        NotificationType.SYSTEM,

                    title:
                        'Event registration restricted',

                    body:
                        `Your access to ${registration.event.title} has been restricted by the event team.`,

                    data: {
                        eventId,
                        registrationId:
                            registration.id,
                    },
                },
            );

            await transaction.auditLog
                .create({
                    data: {
                        ...createAuditFields(
                            context,
                        ),

                        action:
                            'EVENT_REGISTRATION_BANNED',

                        entityType:
                            'EventRegistration',

                        entityId:
                            registration.id,

                        metadata: {
                            previousStatus:
                                registration.status,

                            reason,

                            promotedRegistrations,
                        },
                    },
                });

            return {
                registration: updated,
                promotedRegistrations,
            };
        },
        {
            maxWait: 5000,
            timeout: 15000,
        },
    );
}

export async function unbanRegistration(
    eventId: string,
    registrationId: string,
    moderatorId: string,
    reason: string,
    context: AuditRequestContext,
) {
    await requireEventManagerAccess(
        eventId,
        moderatorId,
    );

    return prisma.$transaction(
        async (transaction) => {
            await lockEventRow(
                transaction,
                eventId,
            );

            const registration =
                await transaction
                    .eventRegistration
                    .findFirst({
                        where: {
                            id: registrationId,
                            eventId,
                        },
                    });

            if (!registration) {
                throw new AppError(
                    404,
                    'The registration was not found',
                    'REGISTRATION_NOT_FOUND',
                );
            }

            if (
                registration.status !==
                RegistrationStatus.BANNED
            ) {
                throw new AppError(
                    409,
                    'The participant is not currently banned',
                    'REGISTRATION_NOT_BANNED',
                );
            }

            const updated =
                await transaction
                    .eventRegistration
                    .update({
                        where: {
                            id:
                                registration.id,
                        },

                        data: {
                            status:
                                RegistrationStatus
                                    .CANCELLED,

                            bannedAt: null,
                            bannedById: null,
                            banReason: null,

                            cancellationReason:
                                'Ban removed. Participant may register again.',
                        },

                        select:
                            organizerRegistrationSelect,
                    });

            await transaction.auditLog
                .create({
                    data: {
                        ...createAuditFields(
                            context,
                        ),

                        action:
                            'EVENT_REGISTRATION_UNBANNED',

                        entityType:
                            'EventRegistration',

                        entityId:
                            registration.id,

                        metadata: {
                            reason,
                        },
                    },
                });

            return updated;
        },
        {
            maxWait: 5000,
            timeout: 15000,
        },
    );
}