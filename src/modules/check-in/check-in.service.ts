import {
  CheckInResult,
  EventStatus,
  NotificationType,
  RegistrationStatus,
  TicketStatus,
  UserRole,
  type Prisma,
} from '../../generated/prisma/client.js';

import { AppError } from '../../common/errors/app-error.js';
import type { AuditRequestContext } from '../../common/http/request-context.js';
import { createPaginationMetadata } from '../../common/pagination/pagination.js';
import { env } from '../../config/env.js';
import { logger } from '../../lib/logger.js';
import { prisma } from '../../lib/prisma.js';
import { requireEventCheckInAccess } from '../event/permissions/event-permission.service.js';
import { createInAppNotification } from '../notification/notification.service.js';
import {
  fingerprintTicketPayload,
  parseTicketPayload,
  verifyTicketSecret,
} from '../ticket/ticket-crypto.js';
import type { CheckInListQuery } from './check-in.validation.js';

interface ScannerContext {
  userId: string;
  role: UserRole;
}

function validateCheckInWindow(event: {
  status: EventStatus | string;
  startAt: Date;
  endAt: Date;
}): void {
  if (event.status !== EventStatus.PUBLISHED) {
    throw new AppError(
      409,
      'Check-in is unavailable because the event is not published',
      'EVENT_NOT_OPEN_FOR_CHECK_IN',
    );
  }

  const now = Date.now();

  const opensAt = event.startAt.getTime() - env.CHECK_IN_OPENS_MINUTES_BEFORE * 60 * 1000;

  const closesAt = event.endAt.getTime() + env.CHECK_IN_CLOSES_MINUTES_AFTER * 60 * 1000;

  if (now < opensAt) {
    throw new AppError(409, 'Event check-in has not opened yet', 'CHECK_IN_NOT_OPEN');
  }

  if (now > closesAt) {
    throw new AppError(409, 'Event check-in is closed', 'CHECK_IN_CLOSED');
  }
}

async function requireScannerAccess(eventId: string, scanner: ScannerContext) {
  if (([UserRole.MODERATOR, UserRole.ADMIN] as UserRole[]).includes(scanner.role)) {
    const event = await prisma.event.findFirst({
      where: {
        id: eventId,
        deletedAt: null,
      },

      select: {
        id: true,
        title: true,
        status: true,
        startAt: true,
        endAt: true,
      },
    });

    if (!event) {
      throw new AppError(404, 'The event was not found', 'EVENT_NOT_FOUND');
    }

    return {
      accessRole: scanner.role,

      event,
    };
  }

  const access = await requireEventCheckInAccess(eventId, scanner.userId);

  return {
    accessRole: access.role,

    event: access.event,
  };
}

async function recordRejectedScan(input: {
  eventId: string;
  ticketId: string | null;

  scannerId: string;
  payloadFingerprint: string;

  error: AppError;

  context: AuditRequestContext;
}): Promise<void> {
  try {
    await prisma.checkInScan.create({
      data: {
        eventId: input.eventId,

        ticketId: input.ticketId,

        scannerId: input.scannerId,

        result: CheckInResult.REJECTED,

        payloadFingerprint: input.payloadFingerprint,

        errorCode: input.error.code,

        message: input.error.message,

        requestId: input.context.requestId ?? null,

        ipAddress: input.context.ipAddress ?? null,

        userAgent: input.context.userAgent ?? null,
      },
    });
  } catch (error) {
    logger.warn(
      {
        err: error,
        eventId: input.eventId,

        scannerId: input.scannerId,
      },
      'Unable to persist rejected check-in scan',
    );
  }
}

export async function scanEventTicket(
  eventId: string,
  payload: string,
  scanner: ScannerContext,
  context: AuditRequestContext,
) {
  const payloadFingerprint = fingerprintTicketPayload(payload);

  const parsed = parseTicketPayload(payload);

  try {
    const access = await requireScannerAccess(eventId, scanner);

    validateCheckInWindow(access.event);

    if (!parsed) {
      throw new AppError(422, 'The ticket QR payload is invalid', 'INVALID_TICKET_PAYLOAD');
    }

    return await prisma.$transaction(
      async (transaction) => {
        const lockedTickets = await transaction.$queryRaw<
          Array<{
            id: string;
          }>
        >`
              SELECT "id"
              FROM "event_tickets"
              WHERE "id" = CAST(${parsed.ticketId} AS uuid)
              FOR UPDATE
            `;

        if (lockedTickets.length === 0) {
          throw new AppError(404, 'The ticket was not found', 'TICKET_NOT_FOUND');
        }

        const ticket = await transaction.eventTicket.findUnique({
          where: {
            id: parsed.ticketId,
          },

          include: {
            checkIn: true,

            registration: {
              include: {
                user: {
                  select: {
                    id: true,
                    email: true,

                    profile: {
                      select: {
                        username: true,

                        displayName: true,

                        avatarUrl: true,
                      },
                    },
                  },
                },

                event: {
                  select: {
                    id: true,
                    title: true,
                    slug: true,
                    status: true,
                    startAt: true,
                    endAt: true,
                  },
                },
              },
            },
          },
        });

        if (!ticket) {
          throw new AppError(404, 'The ticket was not found', 'TICKET_NOT_FOUND');
        }

        if (ticket.registration.event.id !== eventId) {
          throw new AppError(422, 'This ticket belongs to another event', 'TICKET_EVENT_MISMATCH');
        }

        validateCheckInWindow(ticket.registration.event);

        if (ticket.status === TicketStatus.INVALIDATED) {
          throw new AppError(409, 'The ticket has been invalidated', 'TICKET_INVALIDATED');
        }

        if (ticket.status === TicketStatus.EXPIRED || ticket.expiresAt.getTime() <= Date.now()) {
          if (ticket.status === TicketStatus.ACTIVE) {
            await transaction.eventTicket.update({
              where: {
                id: ticket.id,
              },

              data: {
                status: TicketStatus.EXPIRED,
              },
            });
          }

          throw new AppError(409, 'The ticket has expired', 'TICKET_EXPIRED');
        }

        if (!verifyTicketSecret(parsed.secret, ticket.secretHash)) {
          throw new AppError(422, 'The ticket QR secret is invalid', 'INVALID_TICKET_SECRET');
        }

        if (ticket.registration.status !== RegistrationStatus.APPROVED) {
          throw new AppError(
            409,
            'The registration is not approved for check-in',
            'REGISTRATION_NOT_APPROVED_FOR_CHECK_IN',
          );
        }

        if (ticket.checkIn) {
          await transaction.checkInScan.create({
            data: {
              ticketId: ticket.id,

              eventId,

              attendeeId: ticket.registration.userId,

              scannerId: scanner.userId,

              result: CheckInResult.DUPLICATE,

              payloadFingerprint,

              message: 'Ticket was already checked in',

              requestId: context.requestId ?? null,

              ipAddress: context.ipAddress ?? null,

              userAgent: context.userAgent ?? null,
            },
          });

          return {
            duplicate: true,

            checkIn: ticket.checkIn,

            ticket: {
              id: ticket.id,

              ticketNumber: ticket.ticketNumber,

              status: ticket.status,
            },

            attendee: ticket.registration.user,
          };
        }

        if (ticket.status !== TicketStatus.ACTIVE) {
          throw new AppError(409, 'The ticket is not active', 'TICKET_NOT_ACTIVE');
        }

        const checkedInAt = new Date();

        const checkIn = await transaction.checkInRecord.create({
          data: {
            ticketId: ticket.id,

            eventId,

            attendeeId: ticket.registration.userId,

            scannerId: scanner.userId,

            checkedInAt,

            requestId: context.requestId ?? null,

            ipAddress: context.ipAddress ?? null,

            userAgent: context.userAgent ?? null,
          },
        });

        await transaction.eventTicket.update({
          where: {
            id: ticket.id,
          },

          data: {
            status: TicketStatus.USED,

            usedAt: checkedInAt,
          },
        });

        await transaction.checkInScan.create({
          data: {
            ticketId: ticket.id,

            eventId,

            attendeeId: ticket.registration.userId,

            scannerId: scanner.userId,

            result: CheckInResult.SUCCESS,

            payloadFingerprint,

            message: 'Ticket check-in completed',

            requestId: context.requestId ?? null,

            ipAddress: context.ipAddress ?? null,

            userAgent: context.userAgent ?? null,
          },
        });

        await createInAppNotification(transaction, {
          userId: ticket.registration.userId,

          type: NotificationType.SYSTEM,

          title: 'Check-in completed',

          body: `You were checked in to ${ticket.registration.event.title}.`,

          data: {
            ticketId: ticket.id,

            eventId,

            checkInId: checkIn.id,

            checkedInAt,
          },
        });

        await transaction.auditLog.create({
          data: {
            actorId: scanner.userId,

            requestId: context.requestId ?? null,

            ipAddress: context.ipAddress ?? null,

            userAgent: context.userAgent ?? null,

            action: 'EVENT_TICKET_CHECKED_IN',

            entityType: 'CheckInRecord',

            entityId: checkIn.id,

            metadata: {
              eventId,
              ticketId: ticket.id,

              attendeeId: ticket.registration.userId,

              scannerRole: access.accessRole,

              checkedInAt,
            },
          },
        });

        return {
          duplicate: false,
          checkIn,

          ticket: {
            id: ticket.id,

            ticketNumber: ticket.ticketNumber,

            status: TicketStatus.USED,
          },

          attendee: ticket.registration.user,
        };
      },
      {
        maxWait: 5000,
        timeout: 15000,
      },
    );
  } catch (error) {
    if (error instanceof AppError) {
      await recordRejectedScan({
        eventId,

        ticketId: parsed?.ticketId ?? null,

        scannerId: scanner.userId,

        payloadFingerprint,
        error,
        context,
      });
    }

    throw error;
  }
}

export async function listEventCheckIns(
  eventId: string,
  scanner: ScannerContext,
  input: CheckInListQuery,
) {
  await requireScannerAccess(eventId, scanner);

  const where: Prisma.CheckInRecordWhereInput = {
    eventId,

    ...(input.from || input.to
      ? {
          checkedInAt: {
            ...(input.from
              ? {
                  gte: input.from,
                }
              : {}),

            ...(input.to
              ? {
                  lte: input.to,
                }
              : {}),
          },
        }
      : {}),

    ...(input.q
      ? {
          OR: [
            {
              ticket: {
                ticketNumber: {
                  contains: input.q,

                  mode: 'insensitive',
                },
              },
            },
            {
              ticket: {
                registration: {
                  registrationCode: {
                    contains: input.q,

                    mode: 'insensitive',
                  },
                },
              },
            },
            {
              attendee: {
                email: {
                  contains: input.q,

                  mode: 'insensitive',
                },
              },
            },
            {
              attendee: {
                profile: {
                  is: {
                    displayName: {
                      contains: input.q,

                      mode: 'insensitive',
                    },
                  },
                },
              },
            },
          ],
        }
      : {}),
  };

  const skip = (input.page - 1) * input.limit;

  const [
    checkIns,
    totalItems,
    approvedRegistrations,
    totalCheckedIn,
    duplicateScans,
    rejectedScans,
    recentScans,
  ] = await prisma.$transaction([
    prisma.checkInRecord.findMany({
      where,
      skip,
      take: input.limit,

      orderBy: {
        checkedInAt: input.sortOrder,
      },

      select: {
        id: true,
        checkedInAt: true,
        requestId: true,

        ticket: {
          select: {
            id: true,
            ticketNumber: true,
            status: true,

            registration: {
              select: {
                id: true,
                registrationCode: true,
              },
            },
          },
        },

        attendee: {
          select: {
            id: true,
            email: true,

            profile: {
              select: {
                username: true,
                displayName: true,

                avatarUrl: true,
              },
            },
          },
        },

        scanner: {
          select: {
            id: true,
            email: true,

            profile: {
              select: {
                displayName: true,
              },
            },
          },
        },
      },
    }),

    prisma.checkInRecord.count({
      where,
    }),

    prisma.eventRegistration.count({
      where: {
        eventId,

        status: RegistrationStatus.APPROVED,
      },
    }),

    prisma.checkInRecord.count({
      where: {
        eventId,
      },
    }),

    prisma.checkInScan.count({
      where: {
        eventId,

        result: CheckInResult.DUPLICATE,
      },
    }),

    prisma.checkInScan.count({
      where: {
        eventId,

        result: CheckInResult.REJECTED,
      },
    }),

    prisma.checkInScan.findMany({
      where: {
        eventId,
      },

      take: 20,

      orderBy: {
        scannedAt: 'desc',
      },

      select: {
        id: true,
        result: true,
        errorCode: true,
        message: true,
        scannedAt: true,

        ticket: {
          select: {
            ticketNumber: true,
          },
        },

        scanner: {
          select: {
            profile: {
              select: {
                displayName: true,
              },
            },
          },
        },
      },
    }),
  ]);

  const attendanceRate =
    approvedRegistrations > 0 ? Number((totalCheckedIn / approvedRegistrations).toFixed(4)) : 0;

  return {
    checkIns,

    summary: {
      approvedRegistrations,
      checkedIn: totalCheckedIn,

      notCheckedIn: Math.max(approvedRegistrations - totalCheckedIn, 0),

      attendanceRate,
      duplicateScans,
      rejectedScans,
    },

    recentScans,

    pagination: createPaginationMetadata(input.page, input.limit, totalItems),
  };
}
