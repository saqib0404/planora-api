import {
  AppError,
} from '../../../common/errors/app-error.js';
import {
  env,
} from '../../../config/env.js';
import type {
  SslCommerzRefundInitiationInput,
  SslCommerzRefundInitiationResult,
  SslCommerzRefundStatusResult,
} from './sslcommerz-refund.types.js';

function readString(
  value:
    Record<string, unknown>,
  ...keys: string[]
): string | null {
  for (const key of keys) {
    const candidate =
      value[key];

    if (
      typeof candidate ===
        'string' &&
      candidate.trim()
    ) {
      return candidate.trim();
    }

    if (
      typeof candidate ===
        'number'
    ) {
      return String(candidate);
    }
  }

  return null;
}

async function callRefundApi(
  parameters:
    Record<string, string>,
): Promise<
  Record<string, unknown>
> {
  const url =
    new URL(
      '/validator/api/merchantTransIDvalidationAPI.php',
      env.SSLCOMMERZ_BASE_URL,
    );

  for (
    const [
      key,
      value,
    ] of Object.entries(
      parameters,
    )
  ) {
    url.searchParams.set(
      key,
      value,
    );
  }

  url.searchParams.set(
    'store_id',
    env.SSLCOMMERZ_STORE_ID,
  );

  url.searchParams.set(
    'store_passwd',
    env.SSLCOMMERZ_STORE_PASSWORD,
  );

  url.searchParams.set(
    'format',
    'json',
  );

  try {
    const response =
      await fetch(
        url.toString(),
        {
          method: 'GET',

          signal:
            AbortSignal.timeout(
              env
                .SSLCOMMERZ_REQUEST_TIMEOUT_MS,
            ),
        },
      );

    const responseText =
      await response.text();

    if (!response.ok) {
      throw new AppError(
        502,
        'SSLCOMMERZ returned an unsuccessful refund response',
        'REFUND_PROVIDER_HTTP_ERROR',
      );
    }

    const parsed: unknown =
      JSON.parse(
        responseText,
      );

    if (
      !parsed ||
      typeof parsed !==
        'object' ||
      Array.isArray(parsed)
    ) {
      throw new Error(
        'Invalid refund response',
      );
    }

    return parsed as Record<
      string,
      unknown
    >;
  } catch (error) {
    if (
      error instanceof
      AppError
    ) {
      throw error;
    }

    throw new AppError(
      502,
      'Unable to connect to the SSLCOMMERZ refund service',
      'REFUND_PROVIDER_UNAVAILABLE',
    );
  }
}

export async function initiateSslCommerzRefund(
  input:
    SslCommerzRefundInitiationInput,
): Promise<
  SslCommerzRefundInitiationResult
> {
  const response =
    await callRefundApi({
      bank_tran_id:
        input.bankTransactionId,

      refund_trans_id:
        input.refundTransactionId,

      refund_amount:
        input.amount,

      refund_remarks:
        input.remarks.slice(
          0,
          255,
        ),

      refe_id:
        input.referenceId.slice(
          0,
          50,
        ),

      v: '1',
    });

  return {
    apiConnection:
      (
        readString(
          response,
          'APIConnect',
        ) ?? 'UNKNOWN'
      ).toUpperCase(),

    status:
      (
        readString(
          response,
          'status',
        ) ?? 'UNKNOWN'
      ).toLowerCase(),

    bankTransactionId:
      readString(
        response,
        'bank_tran_id',
      ),

    transactionId:
      readString(
        response,
        'trans_id',
        'tran_id',
      ),

    refundReferenceId:
      readString(
        response,
        'refund_ref_id',
      ),

    errorReason:
      readString(
        response,
        'errorReason',
        'error_reason',
      ),

    raw: response,
  };
}

export async function querySslCommerzRefundStatus(
  refundReferenceId: string,
): Promise<
  SslCommerzRefundStatusResult
> {
  const response =
    await callRefundApi({
      refund_ref_id:
        refundReferenceId,
    });

  return {
    apiConnection:
      (
        readString(
          response,
          'APIConnect',
        ) ?? 'UNKNOWN'
      ).toUpperCase(),

    status:
      (
        readString(
          response,
          'status',
        ) ?? 'UNKNOWN'
      ).toLowerCase(),

    bankTransactionId:
      readString(
        response,
        'bank_tran_id',
      ),

    transactionId:
      readString(
        response,
        'trans_id',
        'tran_id',
      ),

    refundReferenceId:
      readString(
        response,
        'refund_ref_id',
      ),

    initiatedOn:
      readString(
        response,
        'initiated_on',
      ),

    refundedOn:
      readString(
        response,
        'refunded_on',
      ),

    errorReason:
      readString(
        response,
        'errorReason',
        'error_reason',
      ),

    raw: response,
  };
}