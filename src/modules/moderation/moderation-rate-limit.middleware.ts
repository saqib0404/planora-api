import rateLimit from 'express-rate-limit';

export const reportSubmissionRateLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,

  limit: 10,

  standardHeaders: true,
  legacyHeaders: false,

  handler(request, response) {
    response.status(429).json({
      success: false,

      error: {
        code: 'REPORT_RATE_LIMIT_EXCEEDED',

        message: 'Too many reports were submitted. Please try again later.',
      },

      requestId: request.id,
    });
  },
});

export const moderationOperationRateLimiter = rateLimit({
  windowMs: 60 * 1000,

  limit: 120,

  standardHeaders: true,
  legacyHeaders: false,
});
