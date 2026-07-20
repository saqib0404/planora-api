import type {
    Request,
    RequestHandler,
} from 'express';

import {
    AppError,
} from '../../common/errors/app-error.js';
import {
    createAuditRequestContext,
} from '../../common/http/request-context.js';
import {
    approveRegistration,
    banRegistration,
    cancelMyRegistration,
    getMyEventRegistration,
    listEventRegistrations,
    listMyRegistrations,
    registerForEvent,
    rejectRegistration,
    unbanRegistration,
} from './registration.service.js';
import {
    approveRegistrationSchema,
    attendeeRegistrationQuerySchema,
    banRegistrationSchema,
    cancelRegistrationSchema,
    eventRegistrationParamSchema,
    organizerRegistrationQuerySchema,
    registrationEventParamSchema,
    registrationIdParamSchema,
    rejectRegistrationSchema,
    unbanRegistrationSchema,
} from './registration.validation.js';

function requireAuth(
    request: Request,
) {
    if (!request.auth) {
        throw new AppError(
            401,
            'Authentication is required',
            'AUTHENTICATION_REQUIRED',
        );
    }

    return request.auth;
}

export const createRegistration:
    RequestHandler =
    async (
        request,
        response,
    ) => {
        const auth =
            requireAuth(request);

        const {
            eventId,
        } =
            registrationEventParamSchema
                .parse(request.params);

        const registration =
            await registerForEvent(
                eventId,
                auth.userId,

                createAuditRequestContext(
                    request,
                    auth.userId,
                ),
            );

        response.status(201).json({
            success: true,

            message:
                registration.status ===
                    'WAITLISTED'
                    ? 'You joined the event waitlist'
                    : registration.status ===
                        'PENDING_APPROVAL'
                        ? 'Registration submitted for approval'
                        : registration.status ===
                            'PENDING_PAYMENT'
                            ? 'A place is reserved pending payment'
                            : 'Registration confirmed',

            data: {
                registration,
            },
        });
    };

export const getRegistrationState:
    RequestHandler =
    async (
        request,
        response,
    ) => {
        const auth =
            requireAuth(request);

        const {
            eventId,
        } =
            registrationEventParamSchema
                .parse(request.params);

        const result =
            await getMyEventRegistration(
                eventId,
                auth.userId,
            );

        response.status(200).json({
            success: true,
            data: result,
        });
    };

export const getCurrentUserRegistrations:
    RequestHandler =
    async (
        request,
        response,
    ) => {
        const auth =
            requireAuth(request);

        const query =
            attendeeRegistrationQuerySchema
                .parse(request.query);

        const result =
            await listMyRegistrations(
                auth.userId,
                query,
            );

        response.status(200).json({
            success: true,
            data: result,
        });
    };

export const cancelRegistration:
    RequestHandler =
    async (
        request,
        response,
    ) => {
        const auth =
            requireAuth(request);

        const {
            registrationId,
        } =
            registrationIdParamSchema
                .parse(request.params);

        const input =
            cancelRegistrationSchema
                .parse(request.body);

        const result =
            await cancelMyRegistration(
                registrationId,
                auth.userId,
                input.reason,

                createAuditRequestContext(
                    request,
                    auth.userId,
                ),
            );

        response.status(200).json({
            success: true,

            message:
                'Registration cancelled successfully',

            data: result,
        });
    };

export const getOrganizerRegistrations:
    RequestHandler =
    async (
        request,
        response,
    ) => {
        const auth =
            requireAuth(request);

        const {
            eventId,
        } =
            registrationEventParamSchema
                .parse(request.params);

        const query =
            organizerRegistrationQuerySchema
                .parse(request.query);

        const result =
            await listEventRegistrations(
                eventId,
                auth.userId,
                query,
            );

        response.status(200).json({
            success: true,
            data: result,
        });
    };

export const approveParticipant:
    RequestHandler =
    async (
        request,
        response,
    ) => {
        const auth =
            requireAuth(request);

        const {
            eventId,
            registrationId,
        } =
            eventRegistrationParamSchema
                .parse(request.params);

        const input =
            approveRegistrationSchema
                .parse(request.body);

        const registration =
            await approveRegistration(
                eventId,
                registrationId,
                auth.userId,
                input.note,

                createAuditRequestContext(
                    request,
                    auth.userId,
                ),
            );

        response.status(200).json({
            success: true,

            message:
                registration.status ===
                    'WAITLISTED'
                    ? 'Registration approved and placed on the waitlist'
                    : registration.status ===
                        'PENDING_PAYMENT'
                        ? 'Registration approved pending payment'
                        : 'Registration approved successfully',

            data: {
                registration,
            },
        });
    };

export const rejectParticipant:
    RequestHandler =
    async (
        request,
        response,
    ) => {
        const auth =
            requireAuth(request);

        const {
            eventId,
            registrationId,
        } =
            eventRegistrationParamSchema
                .parse(request.params);

        const input =
            rejectRegistrationSchema
                .parse(request.body);

        const registration =
            await rejectRegistration(
                eventId,
                registrationId,
                auth.userId,
                input.reason,

                createAuditRequestContext(
                    request,
                    auth.userId,
                ),
            );

        response.status(200).json({
            success: true,
            message:
                'Registration rejected successfully',

            data: {
                registration,
            },
        });
    };

export const banParticipant:
    RequestHandler =
    async (
        request,
        response,
    ) => {
        const auth =
            requireAuth(request);

        const {
            eventId,
            registrationId,
        } =
            eventRegistrationParamSchema
                .parse(request.params);

        const input =
            banRegistrationSchema
                .parse(request.body);

        const result =
            await banRegistration(
                eventId,
                registrationId,
                auth.userId,
                input.reason,

                createAuditRequestContext(
                    request,
                    auth.userId,
                ),
            );

        response.status(200).json({
            success: true,
            message:
                'Participant banned successfully',

            data: result,
        });
    };

export const unbanParticipant:
    RequestHandler =
    async (
        request,
        response,
    ) => {
        const auth =
            requireAuth(request);

        const {
            eventId,
            registrationId,
        } =
            eventRegistrationParamSchema
                .parse(request.params);

        const input =
            unbanRegistrationSchema
                .parse(request.body);

        const registration =
            await unbanRegistration(
                eventId,
                registrationId,
                auth.userId,
                input.reason,

                createAuditRequestContext(
                    request,
                    auth.userId,
                ),
            );

        response.status(200).json({
            success: true,
            message:
                'Participant ban removed successfully',

            data: {
                registration,
            },
        });
    };