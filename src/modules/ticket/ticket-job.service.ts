import { RegistrationStatus, TicketStatus } from '../../generated/prisma/client.js';

import { env } from '../../config/env.js';
import { prisma } from '../../lib/prisma.js';
import { issueTicketInTransaction } from './ticket-issuance.service.js';

export async function backfillApprovedRegistrationTickets() {
  const registrations = await prisma.eventRegistration.findMany({
    where: {
      status: RegistrationStatus.APPROVED,

      ticket: null,

      event: {
        endAt: {
          gt: new Date(),
        },
      },
    },

    take: env.TICKET_CLEANUP_BATCH_SIZE,

    orderBy: {
      requestedAt: 'asc',
    },

    select: {
      id: true,
    },
  });

  let issued = 0;
  let failed = 0;

  for (const registration of registrations) {
    try {
      const ticket = await prisma.$transaction((transaction) =>
        issueTicketInTransaction(transaction, registration.id, null),
      );

      if (ticket) {
        issued += 1;
      }
    } catch {
      failed += 1;
    }
  }

  return {
    selected: registrations.length,

    issued,
    failed,
  };
}

export async function expireOldTickets() {
  const result = await prisma.eventTicket.updateMany({
    where: {
      status: TicketStatus.ACTIVE,

      expiresAt: {
        lte: new Date(),
      },
    },

    data: {
      status: TicketStatus.EXPIRED,
    },
  });

  return {
    expired: result.count,
  };
}
