import rateLimit from 'express-rate-limit';

export const invitationResponseRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,

  limit: 30,

  standardHeaders: true,
  legacyHeaders: false,

  handler(request, response) {
    response.status(429).json({
      success: false,

      error: {
        code: 'INVITATION_RATE_LIMIT_EXCEEDED',

        message: 'Too many invitation requests. Please try again later.',
      },

      requestId: request.id,
    });
  },
});
