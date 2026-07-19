import type {
    Request,
} from 'express';

export interface AuditRequestContext {
    actorId: string;
    requestId?: string;
    ipAddress?: string;
    userAgent?: string;
}

export function createAuditRequestContext(
    request: Request,
    actorId: string,
): AuditRequestContext {
    const context: AuditRequestContext = {
        actorId,
    };

    if (request.id !== undefined) {
        context.requestId =
            String(request.id);
    }

    if (request.ip) {
        context.ipAddress =
            request.ip;
    }

    const userAgent =
        request
            .get('user-agent')
            ?.slice(0, 1000);

    if (userAgent) {
        context.userAgent =
            userAgent;
    }

    return context;
}