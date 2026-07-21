import { Router } from 'express';

import { authRouter } from '../modules/auth/auth.route.js';
import { adminCategoryRouter, categoryRouter } from '../modules/category/category.route.js';
import { eventRouter } from '../modules/event/event.route.js';
import { healthRouter } from '../modules/health/health.route.js';
import { adminUserRouter } from '../modules/user/admin-user.route.js';
import { userRouter } from '../modules/user/user.route.js';
import { registrationRouter } from '../modules/registration/registration.route.js';
import { invitationRouter } from '../modules/invitation/invitation.route.js';
import { paymentRouter } from '../modules/payment/payment.route.js';
import { registrationPaymentRouter } from '../modules/payment/registration-payment.route.js';
import { adminRefundRouter } from '../modules/refund/admin-refund.route.js';
import { refundRouter } from '../modules/refund/refund.route.js';
import { paymentRefundRouter } from '../modules/refund/payment-refund.route.js';
import { ticketRouter } from '../modules/ticket/ticket.route.js';
import { reviewRouter } from '../modules/review/review.route.js';
import { adminReviewRouter } from '../modules/review/admin-review.route.js';
import { adminAuditRouter } from '../modules/audit/admin-audit.route.js';
import { moderationRouter } from '../modules/moderation/moderation.route.js';
import { reportRouter } from '../modules/moderation/report.route.js';

export const apiRouter = Router();

apiRouter.use('/health', healthRouter);

apiRouter.use('/auth', authRouter);

apiRouter.use('/users', userRouter);

apiRouter.use('/categories', categoryRouter);

apiRouter.use('/events', eventRouter);

apiRouter.use('/admin/users', adminUserRouter);

apiRouter.use('/admin/categories', adminCategoryRouter);

apiRouter.use('/registrations', registrationRouter);

apiRouter.use('/invitations', invitationRouter);

apiRouter.use('/payments', paymentRouter);

apiRouter.use('/registrations', registrationPaymentRouter);

apiRouter.use('/payments', paymentRefundRouter);

apiRouter.use('/refunds', refundRouter);

apiRouter.use('/admin/refunds', adminRefundRouter);

apiRouter.use('/tickets', ticketRouter);

apiRouter.use('/reviews', reviewRouter);

apiRouter.use('/admin/reviews', adminReviewRouter);

apiRouter.use('/reports', reportRouter);

apiRouter.use('/moderation', moderationRouter);

apiRouter.use('/admin/audit-logs', adminAuditRouter);
