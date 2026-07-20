import { Prisma } from '../../generated/prisma/client.js';

export const paymentResponseSelect = {
  id: true,
  registrationId: true,
  provider: true,
  transactionId: true,
  sessionKey: true,
  amount: true,
  currency: true,
  status: true,
  gatewayUrl: true,
  riskLevel: true,
  riskTitle: true,
  bankTransactionId: true,
  cardType: true,
  expiresAt: true,
  validatedAt: true,
  failedAt: true,
  cancelledAt: true,
  createdAt: true,
  updatedAt: true,

  registration: {
    select: {
      id: true,
      registrationCode: true,
      status: true,
      source: true,
      paymentExpiresAt: true,

      event: {
        select: {
          id: true,
          title: true,
          slug: true,
          visibility: true,
          approvalRequired: true,
          pricingType: true,
          fee: true,
          currency: true,
          startAt: true,
        },
      },
    },
  },
} satisfies Prisma.PaymentSelect;
