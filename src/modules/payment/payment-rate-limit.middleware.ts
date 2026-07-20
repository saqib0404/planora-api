import rateLimit from 'express-rate-limit';

export const paymentInitiationRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,

  limit: 20,

  standardHeaders: true,
  legacyHeaders: false,

  handler(request, response) {
    response.status(429).json({
      success: false,

      error: {
        code: 'PAYMENT_RATE_LIMIT_EXCEEDED',

        message: 'Too many payment requests. Please try again later.',
      },

      requestId: request.id,
    });
  },
});

export const paymentCallbackRateLimiter = rateLimit({
  windowMs: 60 * 1000,

  limit: 300,

  standardHeaders: true,
  legacyHeaders: false,
});
