export interface SslCommerzSessionInput {
  transactionId: string;
  paymentId: string;
  registrationId: string;
  userId: string;
  amount: string;
  currency: string;
  eventTitle: string;

  customer: {
    name: string;
    email: string;
    phone: string;
    address: string;
    city: string;
    postcode: string;
    country: string;
  };
}

export interface SslCommerzSessionResult {
  sessionKey: string;
  gatewayUrl: string;
  raw: Record<string, unknown>;
}

export interface SslCommerzProviderRecord {
  status: string;
  transactionId: string;
  validationId: string | null;
  amount: string | null;
  currency: string | null;
  bankTransactionId: string | null;

  cardType: string | null;
  riskLevel: number | null;
  riskTitle: string | null;
  apiConnection: string | null;

  paymentReference: string | null;

  registrationReference: string | null;

  userReference: string | null;

  raw: Record<string, unknown>;
}
