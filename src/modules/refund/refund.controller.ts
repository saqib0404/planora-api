import type {
  Request,
  RequestHandler,
} from 'express';

import {
  AppError,
} from '../../common/errors/app-error.js';
import {
  createAuditRequestContext,
} from '../../common/http/request-context.js';
import {
  approveRefundRequest,
  getAccessibleRefund,
  initiateApprovedRefund,
  listAdministrativeRefunds,
  listMyRefunds,
  reconcileRefundRequest,
  rejectRefundRequest,
  requestRefund,
} from './refund.service.js';
import {
  approveRefundSchema,
  createRefundRequestSchema,
  paymentRefundParamSchema,
  refundIdParamSchema,
  refundListQuerySchema,
  rejectRefundSchema,
} from './refund.validation.js';
import {
  idempotencyKeySchema,
} from '../payment/payment.validation.js';

function requireAuth(
  request: Request,
) {
  if (!request.auth) {
    throw new AppError(
      401,
      'Authentication is required',
      'AUTHENTICATION_REQUIRED',
    );
  }

  return request.auth;
}

export const createRefund:
  RequestHandler =
  async (
    request,
    response,
  ) => {
    const auth =
      requireAuth(request);

    const {
      paymentId,
    } =
      paymentRefundParamSchema
        .parse(request.params);

    const idempotencyKey =
      idempotencyKeySchema
        .parse(
          request.get(
            'idempotency-key',
          ),
        );

    const input =
      createRefundRequestSchema
        .parse(request.body);

    const refund =
      await requestRefund(
        paymentId,
        auth.userId,
        idempotencyKey,
        input,

        createAuditRequestContext(
          request,
          auth.userId,
        ),
      );

    response.status(201).json({
      success: true,

      message:
        'Refund request submitted successfully',

      data: {
        refund,
      },
    });
  };

export const getRefund:
  RequestHandler =
  async (
    request,
    response,
  ) => {
    const auth =
      requireAuth(request);

    const {
      refundId,
    } =
      refundIdParamSchema
        .parse(request.params);

    const refund =
      await getAccessibleRefund(
        refundId,
        auth.userId,
      );

    response.status(200).json({
      success: true,

      data: {
        refund,
      },
    });
  };

export const getMyRefunds:
  RequestHandler =
  async (
    request,
    response,
  ) => {
    const auth =
      requireAuth(request);

    const query =
      refundListQuerySchema
        .parse(request.query);

    const result =
      await listMyRefunds(
        auth.userId,
        query,
      );

    response.status(200).json({
      success: true,
      data: result,
    });
  };

export const getAdminRefunds:
  RequestHandler =
  async (
    request,
    response,
  ) => {
    const query =
      refundListQuerySchema
        .parse(request.query);

    const result =
      await listAdministrativeRefunds(
        query,
      );

    response.status(200).json({
      success: true,
      data: result,
    });
  };

export const approveRefund:
  RequestHandler =
  async (
    request,
    response,
  ) => {
    const auth =
      requireAuth(request);

    const {
      refundId,
    } =
      refundIdParamSchema
        .parse(request.params);

    const input =
      approveRefundSchema
        .parse(request.body);

    const result =
      await approveRefundRequest(
        refundId,
        auth.userId,
        input,

        createAuditRequestContext(
          request,
          auth.userId,
        ),
      );

    response.status(202).json({
      success: true,

      message:
        result.providerInitiated
          ? 'Refund approved and submitted to SSLCOMMERZ'
          : 'Refund approved, but provider initiation requires retry',

      data: result,
    });
  };

export const rejectRefund:
  RequestHandler =
  async (
    request,
    response,
  ) => {
    const auth =
      requireAuth(request);

    const {
      refundId,
    } =
      refundIdParamSchema
        .parse(request.params);

    const input =
      rejectRefundSchema
        .parse(request.body);

    const refund =
      await rejectRefundRequest(
        refundId,
        auth.userId,
        input.reason,

        createAuditRequestContext(
          request,
          auth.userId,
        ),
      );

    response.status(200).json({
      success: true,
      message:
        'Refund request rejected',

      data: {
        refund,
      },
    });
  };

export const initiateRefund:
  RequestHandler =
  async (
    request,
    response,
  ) => {
    const {
      refundId,
    } =
      refundIdParamSchema
        .parse(request.params);

    const refund =
      await initiateApprovedRefund(
        refundId,
      );

    response.status(202).json({
      success: true,

      message:
        'Refund initiation completed',

      data: {
        refund,
      },
    });
  };

export const reconcileRefund:
  RequestHandler =
  async (
    request,
    response,
  ) => {
    const {
      refundId,
    } =
      refundIdParamSchema
        .parse(request.params);

    const result =
      await reconcileRefundRequest(
        refundId,
      );

    response.status(200).json({
      success: true,

      message:
        'Refund reconciliation completed',

      data: result,
    });
  };