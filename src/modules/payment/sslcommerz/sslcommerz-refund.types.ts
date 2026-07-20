export interface SslCommerzRefundInitiationInput {
  bankTransactionId: string;
  refundTransactionId: string;
  amount: string;
  remarks: string;
  referenceId: string;
}

export interface SslCommerzRefundInitiationResult {
  apiConnection: string;
  status: string;
  bankTransactionId:
    | string
    | null;

  transactionId:
    | string
    | null;

  refundReferenceId:
    | string
    | null;

  errorReason:
    | string
    | null;

  raw: Record<
    string,
    unknown
  >;
}

export interface SslCommerzRefundStatusResult {
  apiConnection: string;
  status: string;
  bankTransactionId:
    | string
    | null;

  transactionId:
    | string
    | null;

  refundReferenceId:
    | string
    | null;

  initiatedOn:
    | string
    | null;

  refundedOn:
    | string
    | null;

  errorReason:
    | string
    | null;

  raw: Record<
    string,
    unknown
  >;
}