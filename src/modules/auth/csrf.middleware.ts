import type {
    RequestHandler,
} from 'express';

import { AppError } from '../../common/errors/app-error.js';
import { env } from '../../config/env.js';
import {
    secureTokenEquals,
} from './token.service.js';

export const validateCsrfToken: RequestHandler = (
    request,
    _response,
    next,
) => {
    const refreshToken =
        request.cookies?.[
        env.REFRESH_COOKIE_NAME
        ];

    const csrfCookie =
        request.cookies?.[
        env.CSRF_COOKIE_NAME
        ];

    const csrfHeader = request.get(
        'x-csrf-token',
    );

    if (typeof refreshToken !== 'string') {
        next(
            new AppError(
                401,
                'A refresh session is required',
                'REFRESH_TOKEN_REQUIRED',
            ),
        );

        return;
    }

    if (
        typeof csrfCookie !== 'string' ||
        typeof csrfHeader !== 'string'
    ) {
        next(
            new AppError(
                403,
                'A valid CSRF token is required',
                'CSRF_TOKEN_REQUIRED',
            ),
        );

        return;
    }

    if (
        !secureTokenEquals(
            csrfCookie,
            csrfHeader,
        )
    ) {
        next(
            new AppError(
                403,
                'The CSRF token is invalid',
                'INVALID_CSRF_TOKEN',
            ),
        );

        return;
    }

    next();
};