import rateLimit from 'express-rate-limit';


export const socialAuthRateLimiter =
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    standardHeaders: true,
    legacyHeaders: false,

    handler(request, response) {
      response.status(429).json(
        createRateLimitResponse(
          request.id as string,
          'Too many Google authentication attempts. Please try again later.',
        ),
      );
    },
  });

export const verificationRateLimiter =
  rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: 5,
    standardHeaders: true,
    legacyHeaders: false,

    handler(request, response) {
      response.status(429).json(
        createRateLimitResponse(
          request.id as string,
          'Too many verification requests. Please try again later.',
        ),
      );
    },
  });

export const passwordRecoveryRateLimiter =
  rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: 5,
    standardHeaders: true,
    legacyHeaders: false,

    handler(request, response) {
      response.status(429).json(
        createRateLimitResponse(
          request.id as string,
          'Too many password-recovery requests. Please try again later.',
        ),
      );
    },
  });

export const passwordResetRateLimiter =
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: true,
    legacyHeaders: false,

    handler(request, response) {
      response.status(429).json(
        createRateLimitResponse(
          request.id as string,
          'Too many password-reset attempts. Please try again later.',
        ),
      );
    },
  });

function createRateLimitResponse(
    requestId: string | undefined,
    message: string,
) {
    return {
        success: false,

        error: {
            code: 'AUTH_RATE_LIMIT_EXCEEDED',
            message,
        },

        requestId,
    };
}

export const registerRateLimiter =
    rateLimit({
        windowMs: 60 * 60 * 1000,
        limit: 5,
        standardHeaders: true,
        legacyHeaders: false,

        handler(request, response) {
            response.status(429).json(
                createRateLimitResponse(
                    request.id as string,
                    'Too many registration attempts. Please try again later.',
                ),
            );
        },
    });

export const loginRateLimiter =
    rateLimit({
        windowMs: 15 * 60 * 1000,
        limit: 10,
        standardHeaders: true,
        legacyHeaders: false,
        skipSuccessfulRequests: true,

        handler(request, response) {
            response.status(429).json(
                createRateLimitResponse(
                    request.id as string,
                    'Too many unsuccessful login attempts. Please try again later.',
                ),
            );
        },
    });

export const refreshRateLimiter =
    rateLimit({
        windowMs: 15 * 60 * 1000,
        limit: 60,
        standardHeaders: true,
        legacyHeaders: false,

        handler(request, response) {
            response.status(429).json(
                createRateLimitResponse(
                    request.id as string,
                    'Too many session refresh requests. Please try again later.',
                ),
            );
        },
    });