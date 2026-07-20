import { AppError } from '../../../common/errors/app-error.js';
import { env } from '../../../config/env.js';
import type {
  SslCommerzProviderRecord,
  SslCommerzSessionInput,
  SslCommerzSessionResult,
} from './sslcommerz.types.js';

function joinUrl(baseUrl: string, path: string): string {
  return new URL(path, baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`).toString();
}

function readString(record: Record<string, unknown>, ...keys: string[]): string | null {
  for (const key of keys) {
    const value = record[key];

    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }

    if (typeof value === 'number') {
      return String(value);
    }
  }

  return null;
}

function parseRiskLevel(value: string | null): number | null {
  if (value === null) {
    return null;
  }

  const parsed = Number(value);

  return Number.isFinite(parsed) ? parsed : null;
}

async function parseJsonResponse(response: Response): Promise<Record<string, unknown>> {
  const responseText = await response.text();

  if (!response.ok) {
    throw new AppError(
      502,
      'SSLCOMMERZ returned an unsuccessful HTTP response',
      'PAYMENT_PROVIDER_HTTP_ERROR',
    );
  }

  try {
    const parsed: unknown = JSON.parse(responseText);

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Unexpected provider response');
    }

    return parsed as Record<string, unknown>;
  } catch {
    throw new AppError(
      502,
      'SSLCOMMERZ returned an invalid response',
      'INVALID_PAYMENT_PROVIDER_RESPONSE',
    );
  }
}

async function postForm(
  url: string,
  parameters: URLSearchParams,
): Promise<Record<string, unknown>> {
  try {
    const response = await fetch(url, {
      method: 'POST',

      headers: {
        'content-type': 'application/x-www-form-urlencoded',
      },

      body: parameters.toString(),

      signal: AbortSignal.timeout(env.SSLCOMMERZ_REQUEST_TIMEOUT_MS),
    });

    return parseJsonResponse(response);
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }

    throw new AppError(502, 'Unable to connect to SSLCOMMERZ', 'PAYMENT_PROVIDER_UNAVAILABLE');
  }
}

async function getJson(url: URL): Promise<Record<string, unknown>> {
  try {
    const response = await fetch(url.toString(), {
      method: 'GET',

      signal: AbortSignal.timeout(env.SSLCOMMERZ_REQUEST_TIMEOUT_MS),
    });

    return parseJsonResponse(response);
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }

    throw new AppError(502, 'Unable to connect to SSLCOMMERZ', 'PAYMENT_PROVIDER_UNAVAILABLE');
  }
}

function createCallbackUrl(route: string): string {
  return new URL(`/api/v1/payments/sslcommerz/${route}`, env.API_PUBLIC_URL).toString();
}

function extractTransactionRecord(response: Record<string, unknown>): Record<string, unknown> {
  const element = response.element;

  if (Array.isArray(element) && element.length > 0) {
    const first = element[0];

    if (first && typeof first === 'object' && !Array.isArray(first)) {
      return {
        ...response,

        ...(first as Record<string, unknown>),
      };
    }
  }

  return response;
}

export function normalizeProviderRecord(
  response: Record<string, unknown>,
): SslCommerzProviderRecord {
  const normalized = extractTransactionRecord(response);

  return {
    status: (readString(normalized, 'status', 'payment_status') ?? 'UNKNOWN').toUpperCase(),

    transactionId: readString(normalized, 'tran_id', 'trans_id') ?? '',

    validationId: readString(normalized, 'val_id'),

    amount: readString(normalized, 'amount', 'currency_amount'),

    currency: readString(normalized, 'currency', 'currency_type')?.toUpperCase() ?? null,

    bankTransactionId: readString(normalized, 'bank_tran_id'),

    cardType: readString(normalized, 'card_type'),

    riskLevel: parseRiskLevel(readString(normalized, 'risk_level')),

    riskTitle: readString(normalized, 'risk_title'),

    apiConnection: readString(normalized, 'APIConnect'),

    paymentReference: readString(normalized, 'value_a'),

    registrationReference: readString(normalized, 'value_b'),

    userReference: readString(normalized, 'value_c'),

    raw: normalized,
  };
}

export async function createSslCommerzSession(
  input: SslCommerzSessionInput,
): Promise<SslCommerzSessionResult> {
  const parameters = new URLSearchParams({
    store_id: env.SSLCOMMERZ_STORE_ID,

    store_passwd: env.SSLCOMMERZ_STORE_PASSWORD,

    total_amount: input.amount,

    currency: input.currency,

    tran_id: input.transactionId,

    success_url: createCallbackUrl('success'),

    fail_url: createCallbackUrl('fail'),

    cancel_url: createCallbackUrl('cancel'),

    ipn_url: createCallbackUrl('ipn'),

    product_name: input.eventTitle.slice(0, 255),

    product_category: 'event-ticket',

    product_profile: 'general',

    cus_name: input.customer.name,

    cus_email: input.customer.email,

    cus_add1: input.customer.address,

    cus_city: input.customer.city,

    cus_postcode: input.customer.postcode,

    cus_country: input.customer.country,

    cus_phone: input.customer.phone,

    shipping_method: 'NO',

    value_a: input.paymentId,

    value_b: input.registrationId,

    value_c: input.userId,

    value_d: 'planora-v1',
  });

  const response = await postForm(
    joinUrl(env.SSLCOMMERZ_BASE_URL, '/gwprocess/v4/api.php'),
    parameters,
  );

  const status = readString(response, 'status')?.toUpperCase();

  const sessionKey = readString(response, 'sessionkey');

  const gatewayUrl = readString(response, 'GatewayPageURL', 'gatewayPageURL');

  if (status !== 'SUCCESS' || !sessionKey || !gatewayUrl) {
    throw new AppError(
      502,
      readString(response, 'failedreason') ?? 'SSLCOMMERZ could not create a payment session',

      'PAYMENT_SESSION_CREATION_FAILED',
    );
  }

  return {
    sessionKey,
    gatewayUrl,
    raw: response,
  };
}

export async function validateSslCommerzPayment(
  validationId: string,
): Promise<SslCommerzProviderRecord> {
  const url = new URL('/validator/api/validationserverAPI.php', env.SSLCOMMERZ_BASE_URL);

  url.searchParams.set('val_id', validationId);

  url.searchParams.set('store_id', env.SSLCOMMERZ_STORE_ID);

  url.searchParams.set('store_passwd', env.SSLCOMMERZ_STORE_PASSWORD);

  url.searchParams.set('format', 'json');

  const response = await getJson(url);

  return normalizeProviderRecord(response);
}

export async function querySslCommerzTransaction(
  transactionId: string,
): Promise<SslCommerzProviderRecord> {
  const url = new URL('/validator/api/merchantTransIDvalidationAPI.php', env.SSLCOMMERZ_BASE_URL);

  url.searchParams.set('tran_id', transactionId);

  url.searchParams.set('store_id', env.SSLCOMMERZ_STORE_ID);

  url.searchParams.set('store_passwd', env.SSLCOMMERZ_STORE_PASSWORD);

  url.searchParams.set('v', '1');

  url.searchParams.set('format', 'json');

  const response = await getJson(url);

  return normalizeProviderRecord(response);
}
