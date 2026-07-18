import type {
    CookieOptions,
    Response,
} from 'express';

import { env } from '../../config/env.js';
import {
    AUTH_COOKIE_PATH,
} from './auth.constants.js';
import {
    getRefreshTokenCookieAge,
} from './session.service.js';

function getBaseCookieOptions(): CookieOptions {
    const options: CookieOptions = {
        path: AUTH_COOKIE_PATH,
        sameSite: env.COOKIE_SAME_SITE,
        secure:
            env.NODE_ENV === 'production' ||
            env.COOKIE_SAME_SITE === 'none',
    };

    if (env.COOKIE_DOMAIN) {
        options.domain = env.COOKIE_DOMAIN;
    }

    return options;
}

export function setAuthenticationCookies(
    response: Response,
    refreshToken: string,
    csrfToken: string,
): void {
    const baseOptions = getBaseCookieOptions();
    const maxAge = getRefreshTokenCookieAge();

    response.cookie(
        env.REFRESH_COOKIE_NAME,
        refreshToken,
        {
            ...baseOptions,
            httpOnly: true,
            maxAge,
        },
    );

    response.cookie(
        env.CSRF_COOKIE_NAME,
        csrfToken,
        {
            ...baseOptions,
            httpOnly: false,
            maxAge,
        },
    );
}

export function clearAuthenticationCookies(
    response: Response,
): void {
    const baseOptions = getBaseCookieOptions();

    response.clearCookie(
        env.REFRESH_COOKIE_NAME,
        {
            ...baseOptions,
            httpOnly: true,
        },
    );

    response.clearCookie(
        env.CSRF_COOKIE_NAME,
        {
            ...baseOptions,
            httpOnly: false,
        },
    );
}