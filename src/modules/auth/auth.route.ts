import {
  Router,
} from 'express';

import {
  authenticate,
} from './auth.middleware.js';
import {
  loginRateLimiter,
  passwordRecoveryRateLimiter,
  passwordResetRateLimiter,
  refreshRateLimiter,
  registerRateLimiter,
  socialAuthRateLimiter,
  verificationRateLimiter,
} from './auth-rate-limit.middleware.js';
import {
  changePassword,
  connectGoogle,
  disconnectGoogle,
  forgotPassword,
  googleSignIn,
  login,
  logout,
  logoutAll,
  me,
  refresh,
  register,
  resendVerification,
  resetPassword,
  verifyEmail,
} from './auth.controller.js';
import {
  listSessions,
  revokeOtherSessions,
  revokeSession,
} from './auth-session.controller.js';
import {
  validateCsrfToken,
} from './csrf.middleware.js';

export const authRouter =
  Router();

authRouter.use(
  (
    _request,
    response,
    next,
  ) => {
    response.setHeader(
      'Cache-Control',
      'no-store',
    );

    response.setHeader(
      'Pragma',
      'no-cache',
    );

    next();
  },
);

authRouter.post(
  '/register',
  registerRateLimiter,
  register,
);

authRouter.post(
  '/login',
  loginRateLimiter,
  login,
);

authRouter.post(
  '/refresh',
  refreshRateLimiter,
  validateCsrfToken,
  refresh,
);

authRouter.post(
  '/logout',
  validateCsrfToken,
  logout,
);

authRouter.post(
  '/logout-all',
  authenticate,
  logoutAll,
);

authRouter.get(
  '/me',
  authenticate,
  me,
);

authRouter.get(
  '/sessions',
  authenticate,
  listSessions,
);

authRouter.delete(
  '/sessions/others',
  authenticate,
  revokeOtherSessions,
);

authRouter.delete(
  '/sessions/:sessionId',
  authenticate,
  revokeSession,
);

authRouter.post(
  '/email/verify',
  verificationRateLimiter,
  verifyEmail,
);

authRouter.post(
  '/email/resend',
  verificationRateLimiter,
  resendVerification,
);

authRouter.post(
  '/password/forgot',
  passwordRecoveryRateLimiter,
  forgotPassword,
);

authRouter.post(
  '/password/reset',
  passwordResetRateLimiter,
  resetPassword,
);

authRouter.post(
  '/password/change',
  authenticate,
  passwordResetRateLimiter,
  changePassword,
);

authRouter.post(
  '/google',
  socialAuthRateLimiter,
  googleSignIn,
);

authRouter.post(
  '/google/link',
  authenticate,
  socialAuthRateLimiter,
  connectGoogle,
);

authRouter.delete(
  '/google/link',
  authenticate,
  socialAuthRateLimiter,
  disconnectGoogle,
);