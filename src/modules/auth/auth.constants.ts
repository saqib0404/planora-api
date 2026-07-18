import { env } from '../../config/env.js';

export const ACCESS_TOKEN_ALGORITHM = 'HS256';

export const REFRESH_TOKEN_SECRET_BYTES = 48;

export const CSRF_TOKEN_BYTES = 32;

export const REFRESH_TOKEN_TTL_MS =
    env.REFRESH_TOKEN_TTL_DAYS *
    24 *
    60 *
    60 *
    1000;

export const AUTH_COOKIE_PATH = '/api/v1/auth';

export const SESSION_REVOCATION_REASON = {
    LOGOUT: 'USER_LOGOUT',
    LOGOUT_ALL: 'USER_LOGOUT_ALL',
    ROTATED: 'TOKEN_ROTATED',
    EXPIRED: 'TOKEN_EXPIRED',
    REUSE_DETECTED: 'TOKEN_REUSE_DETECTED',
    ACCOUNT_INACTIVE: 'ACCOUNT_INACTIVE',
} as const;