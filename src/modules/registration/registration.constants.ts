import {
    RegistrationStatus,
} from '../../generated/prisma/client.js';

import {
    env,
} from '../../config/env.js';

export const PAYMENT_HOLD_DURATION_MS =
    env.REGISTRATION_PAYMENT_HOLD_MINUTES *
    60 *
    1000;

export const SEAT_CONSUMING_STATUSES:
    readonly RegistrationStatus[] = [
        RegistrationStatus.APPROVED,
        RegistrationStatus.PENDING_PAYMENT,
    ];

export const ACTIVE_REGISTRATION_STATUSES:
    readonly RegistrationStatus[] = [
        RegistrationStatus.PENDING_PAYMENT,
        RegistrationStatus.PENDING_APPROVAL,
        RegistrationStatus.WAITLISTED,
        RegistrationStatus.APPROVED,
    ];

export const REUSABLE_REGISTRATION_STATUSES:
    readonly RegistrationStatus[] = [
        RegistrationStatus.CANCELLED,
        RegistrationStatus.REJECTED,
        RegistrationStatus.EXPIRED,
    ];

export function registrationConsumesSeat(
    status: RegistrationStatus,
): boolean {
    return SEAT_CONSUMING_STATUSES.includes(
        status,
    );
}

export function createPaymentExpiration(
    now = new Date(),
): Date {
    return new Date(
        now.getTime() +
        PAYMENT_HOLD_DURATION_MS,
    );
}