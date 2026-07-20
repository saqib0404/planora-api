import rateLimit from 'express-rate-limit';

export const checkInScanRateLimiter = rateLimit({
  windowMs: 60 * 1000,

  limit: 120,

  standardHeaders: true,
  legacyHeaders: false,

  handler(request, response) {
    response.status(429).json({
      success: false,

      error: {
        code: 'CHECK_IN_RATE_LIMIT_EXCEEDED',

        message: 'Too many check-in scans. Please slow down and try again.',
      },

      requestId: request.id,
    });
  },
});
