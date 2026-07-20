import {
  RefundStatus,
} from '../../generated/prisma/client.js';

import {
  env,
} from '../../config/env.js';
import {
  prisma,
} from '../../lib/prisma.js';
import {
  initiateApprovedRefund,
  reconcileRefundRequest,
} from './refund.service.js';

export async function processApprovedRefunds() {
  const staleInitiatingAt =
    new Date(
      Date.now() -
        env
          .REFUND_INITIATION_STALE_MINUTES *
          60 *
          1000,
    );

  const refunds =
    await prisma.refundRequest
      .findMany({
        where: {
          OR: [
            {
              status: {
                in: [
                  RefundStatus
                    .APPROVED,

                  RefundStatus
                    .FAILED,
                ],
              },
            },
            {
              status:
                RefundStatus
                  .INITIATING,

              lastAttemptAt: {
                lte:
                  staleInitiatingAt,
              },
            },
          ],
        },

        take:
          env
            .REFUND_PROCESS_BATCH_SIZE,

        orderBy: {
          requestedAt: 'asc',
        },

        select: {
          id: true,
        },
      });

  let processed = 0;
  let failed = 0;

  for (const refund of refunds) {
    try {
      await initiateApprovedRefund(
        refund.id,
      );

      processed += 1;
    } catch {
      failed += 1;
    }
  }

  return {
    selected:
      refunds.length,

    processed,
    failed,
  };
}

export async function reconcileProcessingRefunds() {
  const refunds =
    await prisma.refundRequest
      .findMany({
        where: {
          status:
            RefundStatus
              .PROCESSING,

          providerRefundId: {
            not: null,
          },
        },

        take:
          env
            .REFUND_RECONCILIATION_BATCH_SIZE,

        orderBy: {
          initiatedAt: 'asc',
        },

        select: {
          id: true,
        },
      });

  let reconciled = 0;
  let failed = 0;

  for (const refund of refunds) {
    try {
      await reconcileRefundRequest(
        refund.id,
      );

      reconciled += 1;
    } catch {
      failed += 1;
    }
  }

  return {
    selected:
      refunds.length,

    reconciled,
    failed,
  };
}