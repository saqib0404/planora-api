import { Router } from 'express';

import {
  authenticate,
} from './auth.middleware.js';
import {
  loginRateLimiter,
  passwordRecoveryRateLimiter,
  passwordResetRateLimiter,
  refreshRateLimiter,
  registerRateLimiter,
  verificationRateLimiter,
} from './auth-rate-limit.middleware.js';
import {
  changePassword,
  forgotPassword,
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
  validateCsrfToken,
} from './csrf.middleware.js';

export const authRouter = Router();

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