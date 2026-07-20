import { TicketStatus, UserRole, type Prisma } from '../../generated/prisma/client.js';

import { AppError } from '../../common/errors/app-error.js';
import { createPaginationMetadata } from '../../common/pagination/pagination.js';
import { prisma } from '../../lib/prisma.js';
import { createTicketQrPayload } from './ticket-issuance.service.js';
import { createTicketQrDataUrl } from './ticket-qr.service.js';
import type { TicketListQuery } from './ticket.validation.js';

const ticketListSelect = {
  id: true,
  ticketNumber: true,
  status: true,
  issuedAt: true,
  expiresAt: true,
  usedAt: true,
  invalidatedAt: true,
  invalidationReason: true,

  checkIn: {
    select: {
      id: true,
      checkedInAt: true,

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
  },

  registration: {
    select: {
      id: true,
      registrationCode: true,
      status: true,

      event: {
        select: {
          id: true,
          title: true,
          slug: true,
          summary: true,
          format: true,
          startAt: true,
          endAt: true,
          timezone: true,
          locationLabel: true,
          city: true,
          countryCode: true,
          coverImageUrl: true,
        },
      },
    },
  },
} satisfies Prisma.EventTicketSelect;

export async function listMyTickets(userId: string, input: TicketListQuery) {
  const where: Prisma.EventTicketWhereInput = {
    registration: {
      userId,

      ...(input.upcoming !== undefined
        ? {
            event: {
              startAt: input.upcoming
                ? {
                    gt: new Date(),
                  }
                : {
                    lte: new Date(),
                  },
            },
          }
        : {}),
    },

    ...(input.status
      ? {
          status: input.status,
        }
      : {}),
  };

  const skip = (input.page - 1) * input.limit;

  const [tickets, totalItems] = await prisma.$transaction([
    prisma.eventTicket.findMany({
      where,
      skip,
      take: input.limit,

      orderBy: {
        issuedAt: input.sortOrder,
      },

      select: ticketListSelect,
    }),

    prisma.eventTicket.count({
      where,
    }),
  ]);

  return {
    tickets,

    pagination: createPaginationMetadata(input.page, input.limit, totalItems),
  };
}

export async function getAccessibleTicket(ticketId: string, userId: string, globalRole: UserRole) {
  const ticket = await prisma.eventTicket.findUnique({
    where: {
      id: ticketId,
    },

    include: {
      checkIn: {
        include: {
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
      },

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
            include: {
              staff: {
                where: {
                  userId,
                },

                select: {
                  role: true,
                },
              },
            },
          },
        },
      },
    },
  });

  if (!ticket) {
    throw new AppError(404, 'The ticket was not found', 'TICKET_NOT_FOUND');
  }

  const isAttendee = ticket.registration.userId === userId;

  const isOwner = ticket.registration.event.organizerId === userId;

  const isStaff = ticket.registration.event.staff.length > 0;

  const isGlobalOperator = globalRole === UserRole.MODERATOR || globalRole === UserRole.ADMIN;

  if (!isAttendee && !isOwner && !isStaff && !isGlobalOperator) {
    throw new AppError(404, 'The ticket was not found', 'TICKET_NOT_FOUND');
  }

  if (ticket.status === TicketStatus.ACTIVE && ticket.expiresAt.getTime() <= Date.now()) {
    await prisma.eventTicket.updateMany({
      where: {
        id: ticket.id,

        status: TicketStatus.ACTIVE,

        expiresAt: {
          lte: new Date(),
        },
      },

      data: {
        status: TicketStatus.EXPIRED,
      },
    });

    ticket.status = TicketStatus.EXPIRED;
  }

  const {
    secretHash: _secretHash,

    qrNonce: _qrNonce,

    ...safeTicket
  } = ticket;

  if (!isAttendee) {
    return {
      ticket: safeTicket,
      qr: null,
      canDisplayQr: false,
    };
  }

  const qrPayload = createTicketQrPayload({
    id: ticket.id,
    qrNonce: ticket.qrNonce,
  });

  const qrCodeDataUrl = await createTicketQrDataUrl(qrPayload);

  return {
    ticket: safeTicket,

    qr: {
      payload: qrPayload,

      dataUrl: qrCodeDataUrl,
    },

    canDisplayQr: true,
  };
}
