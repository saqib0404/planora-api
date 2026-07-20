import {
    EventStatus,
    NotificationType,
    PricingType,
    Prisma,
    RegistrationStatus,
} from '../../generated/prisma/client.js';

import {
    AppError,
} from '../../common/errors/app-error.js';
import {
    prisma,
} from '../../lib/prisma.js';
import {
    createInAppNotification,
} from '../notification/notification.service.js';
import {
    createPaymentExpiration,
    SEAT_CONSUMING_STATUSES,
} from './registration.constants.js';

interface CapacityEvent {
    id: string;
    title: string;
    slug: string;
    status: EventStatus;
    pricingType: PricingType;
    capacity: number | null;
    waitlistEnabled: boolean;
    startAt: Date;
}

export async function lockEventRow(
    transaction: Prisma.TransactionClient,
    eventId: string,
): Promise<void> {
    const lockedRows =
        await transaction.$queryRaw<
            Array<{
                id: string;
            }>
        >`
      SELECT "id"
      FROM "events"
      WHERE "id" = CAST(${eventId} AS uuid)
      FOR UPDATE
    `;

    if (lockedRows.length === 0) {
        throw new AppError(
            404,
            'The event was not found',
            'EVENT_NOT_FOUND',
        );
    }
}

export async function countReservedSeats(
    transaction: Prisma.TransactionClient,
    eventId: string,
): Promise<number> {
    return transaction
        .eventRegistration
        .count({
            where: {
                eventId,

                status: {
                    in: [
                        ...SEAT_CONSUMING_STATUSES,
                    ],
                },
            },
        });
}

export async function getRemainingCapacity(
    transaction: Prisma.TransactionClient,
    eventId: string,
    capacity: number | null,
): Promise<number | null> {
    if (capacity === null) {
        return null;
    }

    const reservedSeats =
        await countReservedSeats(
            transaction,
            eventId,
        );

    return Math.max(
        capacity - reservedSeats,
        0,
    );
}

export async function getNextWaitlistPosition(
    transaction: Prisma.TransactionClient,
    eventId: string,
): Promise<number> {
    const result =
        await transaction
            .eventRegistration
            .aggregate({
                where: {
                    eventId,
                    status:
                        RegistrationStatus.WAITLISTED,
                },

                _max: {
                    waitlistPosition: true,
                },
            });

    return (
        result._max.waitlistPosition ??
        0
    ) + 1;
}

export async function normalizeWaitlistPositions(
    transaction: Prisma.TransactionClient,
    eventId: string,
): Promise<void> {
    const registrations =
        await transaction
            .eventRegistration
            .findMany({
                where: {
                    eventId,

                    status:
                        RegistrationStatus.WAITLISTED,
                },

                orderBy: [
                    {
                        waitlistPosition:
                            'asc',
                    },
                    {
                        requestedAt: 'asc',
                    },
                    {
                        id: 'asc',
                    },
                ],

                select: {
                    id: true,
                    waitlistPosition: true,
                },
            });

    if (registrations.length === 0) {
        return;
    }

    const maximumPosition =
        registrations.reduce(
            (
                maximum,
                registration,
            ) =>
                Math.max(
                    maximum,
                    registration
                        .waitlistPosition ??
                    0,
                ),
            0,
        );

    const temporaryOffset =
        maximumPosition +
        registrations.length +
        1000;

    for (
        let index = 0;
        index < registrations.length;
        index += 1
    ) {
        const registration =
            registrations[index];

        if (!registration) {
            continue;
        }

        await transaction
            .eventRegistration
            .update({
                where: {
                    id: registration.id,
                },

                data: {
                    waitlistPosition:
                        temporaryOffset +
                        index,
                },
            });
    }

    for (
        let index = 0;
        index < registrations.length;
        index += 1
    ) {
        const registration =
            registrations[index];

        if (!registration) {
            continue;
        }

        await transaction
            .eventRegistration
            .update({
                where: {
                    id: registration.id,
                },

                data: {
                    waitlistPosition:
                        index + 1,
                },
            });
    }
}

export async function promoteWaitlistInTransaction(
    transaction: Prisma.TransactionClient,
    event: CapacityEvent,
): Promise<string[]> {
    if (
        event.status !==
        EventStatus.PUBLISHED ||
        event.startAt.getTime() <=
        Date.now()
    ) {
        return [];
    }

    const remainingCapacity =
        await getRemainingCapacity(
            transaction,
            event.id,
            event.capacity,
        );

    if (
        remainingCapacity !== null &&
        remainingCapacity <= 0
    ) {
        return [];
    }

    const waitingRegistrations =
        await transaction
            .eventRegistration
            .findMany({
                where: {
                    eventId: event.id,

                    status:
                        RegistrationStatus.WAITLISTED,
                },

                orderBy: [
                    {
                        waitlistPosition:
                            'asc',
                    },
                    {
                        requestedAt: 'asc',
                    },
                ],

                ...(remainingCapacity === null
                    ? {}
                    : {
                        take:
                            remainingCapacity,
                    }),

                select: {
                    id: true,
                    userId: true,
                    registrationCode: true,
                },
            });

    if (
        waitingRegistrations.length ===
        0
    ) {
        return [];
    }

    const nextStatus =
        event.pricingType ===
            PricingType.PAID
            ? RegistrationStatus.PENDING_PAYMENT
            : RegistrationStatus.APPROVED;

    const paymentExpiresAt =
        nextStatus ===
            RegistrationStatus.PENDING_PAYMENT
            ? createPaymentExpiration()
            : null;

    for (
        const registration of
        waitingRegistrations
    ) {
        await transaction
            .eventRegistration
            .update({
                where: {
                    id: registration.id,
                },

                data: {
                    status: nextStatus,
                    waitlistPosition: null,
                    paymentExpiresAt,
                    updatedAt: new Date(),
                },
            });

        await createInAppNotification(
            transaction,
            {
                userId:
                    registration.userId,

                type:
                    NotificationType
                        .WAITLIST_PROMOTED,

                title:
                    'You moved off the waitlist',

                body:
                    nextStatus ===
                        RegistrationStatus
                            .PENDING_PAYMENT
                        ? `A place is available for ${event.title}. Complete payment before the reservation expires.`
                        : `Your registration for ${event.title} has been approved.`,

                data: {
                    eventId:
                        event.id,

                    eventSlug:
                        event.slug,

                    registrationId:
                        registration.id,

                    registrationCode:
                        registration
                            .registrationCode,

                    status:
                        nextStatus,
                },
            },
        );
    }

    await normalizeWaitlistPositions(
        transaction,
        event.id,
    );

    return waitingRegistrations.map(
        (registration) =>
            registration.id,
    );
}

export async function promoteWaitlistForEvent(
    eventId: string,
): Promise<string[]> {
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
                            title: true,
                            slug: true,
                            status: true,
                            pricingType: true,
                            capacity: true,
                            waitlistEnabled: true,
                            startAt: true,
                        },
                    });

            if (
                !event ||
                !event.waitlistEnabled
            ) {
                return [];
            }

            return promoteWaitlistInTransaction(
                transaction,
                event,
            );
        },
        {
            maxWait: 5000,
            timeout: 15000,
        },
    );
}

export async function assertEventCapacityCanBeChanged(
    eventId: string,
    newCapacity: number | null,
): Promise<void> {
    if (newCapacity === null) {
        return;
    }

    const reservedSeats =
        await prisma
            .eventRegistration
            .count({
                where: {
                    eventId,

                    status: {
                        in: [
                            ...SEAT_CONSUMING_STATUSES,
                        ],
                    },
                },
            });

    if (
        newCapacity <
        reservedSeats
    ) {
        throw new AppError(
            409,
            `Capacity cannot be reduced below the ${reservedSeats} currently reserved places`,
            'CAPACITY_BELOW_RESERVED_SEATS',
        );
    }
}