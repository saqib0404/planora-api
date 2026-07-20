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
    cancelOwnedEvent,
    createEvent,
    deleteOwnedDraftEvent,
    getOwnedEvent,
    getPublicEventBySlug,
    listOwnedEvents,
    listPublicEvents,
    publishOwnedEvent,
    updateOwnedEvent,
} from './event.service.js';
import {
    cancelEventSchema,
    createEventSchema,
    deleteEventQuerySchema,
    eventIdParamSchema,
    eventSlugParamSchema,
    ownerEventQuerySchema,
    publicEventQuerySchema,
    publishEventSchema,
    updateEventSchema,
} from './event.validation.js';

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

export const createNewEvent:
    RequestHandler =
    async (
        request,
        response,
    ) => {
        const auth =
            requireAuth(request);

        const input =
            createEventSchema.parse(
                request.body,
            );

        const event =
            await createEvent(
                auth.userId,
                input,

                createAuditRequestContext(
                    request,
                    auth.userId,
                ),
            );

        response.status(201).json({
            success: true,

            message:
                'Event draft created successfully',

            data: {
                event,
            },
        });
    };

export const updateEvent:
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
            eventIdParamSchema.parse(
                request.params,
            );

        const input =
            updateEventSchema.parse(
                request.body,
            );

        const event =
            await updateOwnedEvent(
                auth.userId,
                eventId,
                input,

                createAuditRequestContext(
                    request,
                    auth.userId,
                ),
            );

        response.status(200).json({
            success: true,

            message:
                'Event updated successfully',

            data: {
                event,
            },
        });
    };

export const publishEvent:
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
            eventIdParamSchema.parse(
                request.params,
            );

        const {
            version,
        } =
            publishEventSchema.parse(
                request.body,
            );

        const event =
            await publishOwnedEvent(
                auth.userId,
                eventId,
                version,

                createAuditRequestContext(
                    request,
                    auth.userId,
                ),
            );

        response.status(200).json({
            success: true,

            message:
                'Event published successfully',

            data: {
                event,
            },
        });
    };

export const cancelEvent:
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
            eventIdParamSchema.parse(
                request.params,
            );

        const input =
            cancelEventSchema.parse(
                request.body,
            );

        const event =
            await cancelOwnedEvent(
                auth.userId,
                eventId,
                input.version,
                input.reason,

                createAuditRequestContext(
                    request,
                    auth.userId,
                ),
            );

        response.status(200).json({
            success: true,

            message:
                'Event cancelled successfully',

            data: {
                event,
            },
        });
    };

export const deleteDraftEvent:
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
            eventIdParamSchema.parse(
                request.params,
            );

        const {
            version,
        } =
            deleteEventQuerySchema.parse(
                request.query,
            );

        const result =
            await deleteOwnedDraftEvent(
                auth.userId,
                eventId,
                version,

                createAuditRequestContext(
                    request,
                    auth.userId,
                ),
            );

        response.status(200).json({
            success: true,

            message:
                'Event draft deleted successfully',

            data: result,
        });
    };

export const getMyEvent:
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
            eventIdParamSchema.parse(
                request.params,
            );

        const event =
            await getOwnedEvent(
                auth.userId,
                eventId,
            );

        response.status(200).json({
            success: true,

            data: {
                event,
            },
        });
    };

export const getMyEvents:
    RequestHandler =
    async (
        request,
        response,
    ) => {
        const auth =
            requireAuth(request);

        const query =
            ownerEventQuerySchema.parse(
                request.query,
            );

        const result =
            await listOwnedEvents(
                auth.userId,
                query,
            );

        response.status(200).json({
            success: true,
            data: result,
        });
    };

export const exploreEvents:
    RequestHandler =
    async (
        request,
        response,
    ) => {
        const query =
            publicEventQuerySchema.parse(
                request.query,
            );

        const result =
            await listPublicEvents(
                query,
            );

        response.status(200).json({
            success: true,
            data: result,
        });
    };

export const getPublicEvent:
    RequestHandler =
    async (
        request,
        response,
    ) => {
        const {
            slug,
        } =
            eventSlugParamSchema.parse(
                request.params,
            );

        const event =
            await getPublicEventBySlug(
                slug,
            );

        response.status(200).json({
            success: true,

            data: {
                event,
            },
        });
    };