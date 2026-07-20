import { randomUUID } from 'node:crypto';

import {
  NotificationType,
  Prisma,
  RegistrationStatus,
  TicketInvalidationReason,
  TicketStatus,
} from '../../generated/prisma/client.js';

import { env } from '../../config/env.js';
import { createInAppNotification } from '../notification/notification.service.js';
import { createTicketPayload, deriveTicketSecret, hashTicketSecret } from './ticket-crypto.js';
import { generateTicketNumber } from './ticket-reference.js';

function createTicketExpiration(eventEndAt: Date): Date {
  return new Date(eventEndAt.getTime() + env.CHECK_IN_CLOSES_MINUTES_AFTER * 60 * 1000);
}

export async function issueTicketInTransaction(
  transaction: Prisma.TransactionClient,
  registrationId: string,
  actorId: string | null = null,
) {
  const registration = await transaction.eventRegistration.findUnique({
    where: {
      id: registrationId,
    },

    select: {
      id: true,
      userId: true,
      registrationCode: true,

      status: true,

      event: {
        select: {
          id: true,
          title: true,
          slug: true,
          startAt: true,
          endAt: true,
        },
      },

      ticket: {
        select: {
          id: true,
          status: true,
          ticketNumber: true,
          qrNonce: true,
          secretHash: true,
          expiresAt: true,
        },
      },
    },
  });

  if (!registration || registration.status !== RegistrationStatus.APPROVED) {
    return null;
  }

  const existingTicket = registration.ticket;

  if (
    existingTicket &&
    (existingTicket.status === TicketStatus.ACTIVE || existingTicket.status === TicketStatus.USED)
  ) {
    return existingTicket;
  }

  const ticketId = existingTicket?.id ?? randomUUID();

  const qrNonce = randomUUID();

  const secret = deriveTicketSecret(ticketId, qrNonce);

  const secretHash = hashTicketSecret(secret);

  const ticketNumber = generateTicketNumber();

  const expiresAt = createTicketExpiration(registration.event.endAt);

  if (expiresAt.getTime() <= Date.now()) {
    return null;
  }

  const ticket = existingTicket
    ? await transaction.eventTicket.update({
        where: {
          id: existingTicket.id,
        },

        data: {
          ticketNumber,
          qrNonce,
          secretHash,

          status: TicketStatus.ACTIVE,

          issuedAt: new Date(),

          expiresAt,
          usedAt: null,
          invalidatedAt: null,
          invalidatedById: null,
          invalidationReason: null,

          invalidationNote: null,
        },
      })
    : await transaction.eventTicket.create({
        data: {
          id: ticketId,
          registrationId,

          ticketNumber,
          qrNonce,
          secretHash,
          expiresAt,
        },
      });

  await createInAppNotification(transaction, {
    userId: registration.userId,

    type: NotificationType.SYSTEM,

    title: existingTicket ? 'Event ticket reissued' : 'Your event ticket is ready',

    body: `Your ticket for ${registration.event.title} is ready.`,

    data: {
      ticketId: ticket.id,

      ticketNumber: ticket.ticketNumber,

      eventId: registration.event.id,

      eventSlug: registration.event.slug,

      registrationId: registration.id,
    },
  });

  await transaction.auditLog.create({
    data: {
      actorId,

      action: existingTicket ? 'EVENT_TICKET_REISSUED' : 'EVENT_TICKET_ISSUED',

      entityType: 'EventTicket',

      entityId: ticket.id,

      metadata: {
        eventId: registration.event.id,

        registrationId: registration.id,

        ticketNumber: ticket.ticketNumber,

        expiresAt,
      },
    },
  });

  return ticket;
}

export async function invalidateTicketInTransaction(
  transaction: Prisma.TransactionClient,
  registrationId: string,
  reason: TicketInvalidationReason,
  actorId: string | null,
  note: string | null = null,
): Promise<number> {
  const result = await transaction.eventTicket.updateMany({
    where: {
      registrationId,

      status: {
        in: [TicketStatus.ACTIVE, TicketStatus.USED],
      },
    },

    data: {
      status: TicketStatus.INVALIDATED,

      invalidatedAt: new Date(),

      invalidatedById: actorId,

      invalidationReason: reason,

      invalidationNote: note,
    },
  });

  return result.count;
}

export async function invalidateEventTicketsInTransaction(
  transaction: Prisma.TransactionClient,
  eventId: string,
  reason: TicketInvalidationReason,
  actorId: string | null,
  note: string | null = null,
): Promise<number> {
  const result = await transaction.eventTicket.updateMany({
    where: {
      registration: {
        eventId,
      },

      status: {
        in: [TicketStatus.ACTIVE, TicketStatus.USED],
      },
    },

    data: {
      status: TicketStatus.INVALIDATED,

      invalidatedAt: new Date(),

      invalidatedById: actorId,

      invalidationReason: reason,

      invalidationNote: note,
    },
  });

  return result.count;
}

export function createTicketQrPayload(ticket: { id: string; qrNonce: string }): string {
  const secret = deriveTicketSecret(ticket.id, ticket.qrNonce);

  return createTicketPayload(ticket.id, secret);
}
