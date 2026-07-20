import {
    NotificationType,
    RegistrationStatus,
} from '../../generated/prisma/client.js';

import {
    env,
} from '../../config/env.js';
import {
    prisma,
} from '../../lib/prisma.js';
import {
    createInAppNotification,
} from '../notification/notification.service.js';
import {
    lockEventRow,
    promoteWaitlistInTransaction,
} from './registration-capacity.service.js';

export interface RegistrationCleanupResult {
    expiredRegistrations: number;
    promotedRegistrations: number;
    processedEvents: number;
}

export async function expireStalePaymentReservations():
    Promise<RegistrationCleanupResult> {
    const expiredReferences =
        await prisma
            .eventRegistration
            .findMany({
                where: {
                    status:
                        RegistrationStatus
                            .PENDING_PAYMENT,

                    paymentExpiresAt: {
                        lte: new Date(),
                    },
                },

                take:
                    env
                        .REGISTRATION_CLEANUP_BATCH_SIZE,

                orderBy: {
                    paymentExpiresAt:
                        'asc',
                },

                select: {
                    eventId: true,
                },
            });

    const eventIds = [
        ...new Set(
            expiredReferences.map(
                (registration) =>
                    registration.eventId,
            ),
        ),
    ];

    let expiredRegistrations = 0;
    let promotedRegistrations = 0;

    for (const eventId of eventIds) {
        const result =
            await prisma.$transaction(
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
                                    waitlistEnabled:
                                        true,

                                    startAt: true,
                                },
                            });

                    if (!event) {
                        return {
                            expired: 0,
                            promoted: 0,
                        };
                    }

                    const expired =
                        await transaction
                            .eventRegistration
                            .findMany({
                                where: {
                                    eventId,

                                    status:
                                        RegistrationStatus
                                            .PENDING_PAYMENT,

                                    paymentExpiresAt: {
                                        lte:
                                            new Date(),
                                    },
                                },

                                select: {
                                    id: true,
                                    userId: true,
                                },
                            });

                    if (
                        expired.length === 0
                    ) {
                        return {
                            expired: 0,
                            promoted: 0,
                        };
                    }

                    await transaction
                        .eventRegistration
                        .updateMany({
                            where: {
                                id: {
                                    in: expired.map(
                                        (registration) =>
                                            registration.id,
                                    ),
                                },
                            },

                            data: {
                                status:
                                    RegistrationStatus
                                        .EXPIRED,

                                paymentExpiresAt:
                                    null,
                            },
                        });

                    for (
                        const registration of
                        expired
                    ) {
                        await createInAppNotification(
                            transaction,
                            {
                                userId:
                                    registration.userId,

                                type:
                                    NotificationType
                                        .PAYMENT_FAILED,

                                title:
                                    'Payment reservation expired',

                                body:
                                    `Your reserved place for ${event.title} expired because payment was not completed in time.`,

                                data: {
                                    eventId,
                                    registrationId:
                                        registration.id,
                                },
                            },
                        );
                    }

                    const promoted =
                        event.waitlistEnabled
                            ? await promoteWaitlistInTransaction(
                                transaction,
                                event,
                            )
                            : [];

                    return {
                        expired:
                            expired.length,

                        promoted:
                            promoted.length,
                    };
                },
                {
                    maxWait: 5000,
                    timeout: 15000,
                },
            );

        expiredRegistrations +=
            result.expired;

        promotedRegistrations +=
            result.promoted;
    }

    return {
        expiredRegistrations,
        promotedRegistrations,

        processedEvents:
            eventIds.length,
    };
}