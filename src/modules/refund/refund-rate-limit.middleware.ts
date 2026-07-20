import rateLimit from 'express-rate-limit';

export const refundRequestRateLimiter =
  rateLimit({
    windowMs:
      15 * 60 * 1000,

    limit: 10,

    standardHeaders: true,
    legacyHeaders: false,

    handler(
      request,
      response,
    ) {
      response.status(429).json({
        success: false,

        error: {
          code:
            'REFUND_RATE_LIMIT_EXCEEDED',

          message:
            'Too many refund requests. Please try again later.',
        },

        requestId:
          request.id,
      });
    },
  });

export const refundAdminRateLimiter =
  rateLimit({
    windowMs:
      60 * 1000,

    limit: 60,

    standardHeaders: true,
    legacyHeaders: false,
  });