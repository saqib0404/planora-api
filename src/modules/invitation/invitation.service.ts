import {
  EventStatus,
  InvitationStatus,
  NotificationType,
  PricingType,
  Prisma,
  RegistrationSource,
  RegistrationStatus,
  UserStatus,
} from '../../generated/prisma/client.js';

import { AppError } from '../../common/errors/app-error.js';
import type { AuditRequestContext } from '../../common/http/request-context.js';
import { createPaginationMetadata } from '../../common/pagination/pagination.js';
import { prisma } from '../../lib/prisma.js';
import {
  createOneTimeToken,
  createOneTimeTokenForId,
  parseOneTimeToken,
  verifyOneTimeTokenSecret,
} from '../auth/one-time-token.service.js';
import {
  requireEventManagerAccess,
  requireEventOwner,
} from '../event/permissions/event-permission.service.js';
import { createInAppNotification } from '../notification/notification.service.js';
import {
  ACTIVE_REGISTRATION_STATUSES,
  createPaymentExpiration,
  REUSABLE_REGISTRATION_STATUSES,
} from '../registration/registration.constants.js';
import {
  getNextWaitlistPosition,
  getRemainingCapacity,
  lockEventRow,
} from '../registration/registration-capacity.service.js';
import { generateRegistrationCode } from '../registration/registration-code.js';
import { EVENT_INVITATION_TTL_MS } from './invitation.constants.js';
import { sendEventInvitationEmail } from './invitation-email.service.js';
import { attendeeInvitationSelect, organizerInvitationSelect } from './invitation.select.js';
import type { EventInvitationQuery, MyInvitationQuery } from './invitation.validation.js';
import { env } from '../../config/env.js';
import { logger } from '../../lib/logger.js';
import { issueTicketInTransaction } from '../ticket/ticket-issuance.service.js';

function createAuditFields(context: AuditRequestContext) {
  return {
    actorId: context.actorId,

    ...(context.requestId
      ? {
          requestId: context.requestId,
        }
      : {}),

    ...(context.ipAddress
      ? {
          ipAddress: context.ipAddress,
        }
      : {}),

    ...(context.userAgent
      ? {
          userAgent: context.userAgent,
        }
      : {}),
  };
}

function maskEmail(email: string): string {
  const [localPart = '', domain = ''] = email.split('@');

  const visibleLocal = localPart.length <= 2 ? localPart.slice(0, 1) : localPart.slice(0, 2);

  return `${visibleLocal}${'*'.repeat(
    Math.max(localPart.length - visibleLocal.length, 2),
  )}@${domain}`;
}

async function deliverInvitationEmail(input: {
  invitationId: string;
  email: string;
  eventTitle: string;
  organizerName: string;
  startAt: Date;
  timezone: string;
  token: string;
}): Promise<boolean> {
  try {
    await sendEventInvitationEmail({
      email: input.email,
      eventTitle: input.eventTitle,

      organizerName: input.organizerName,

      startAt: input.startAt,

      timezone: input.timezone,

      token: input.token,
    });

    return true;
  } catch (error) {
    logger.error(
      {
        err: error,

        invitationId: input.invitationId,
      },
      'Event invitation email delivery failed',
    );

    return false;
  }
}

async function requireInvitableEvent(eventId: string, organizerId: string) {
  await requireEventOwner(eventId, organizerId);

  const event = await prisma.event.findFirst({
    where: {
      id: eventId,
      organizerId,
      deletedAt: null,
    },

    select: {
      id: true,
      organizerId: true,
      title: true,
      slug: true,
      status: true,
      visibility: true,
      pricingType: true,
      approvalRequired: true,
      capacity: true,
      waitlistEnabled: true,
      registrationOpensAt: true,

      registrationClosesAt: true,

      startAt: true,
      endAt: true,
      timezone: true,

      organizer: {
        select: {
          email: true,

          profile: {
            select: {
              displayName: true,
            },
          },
        },
      },
    },
  });

  if (!event) {
    throw new AppError(404, 'The event was not found', 'EVENT_NOT_FOUND');
  }

  if (event.status !== EventStatus.PUBLISHED) {
    throw new AppError(
      409,
      'Invitations can only be sent for published events',
      'EVENT_NOT_PUBLISHED',
    );
  }

  if (event.startAt.getTime() <= Date.now()) {
    throw new AppError(
      409,
      'Invitations cannot be sent after the event starts',
      'EVENT_INVITATIONS_CLOSED',
    );
  }

  return event;
}

export async function createEventInvitation(
  eventId: string,
  organizerId: string,
  inviteeEmail: string,
  context: AuditRequestContext,
) {
  const event = await requireInvitableEvent(eventId, organizerId);

  if (inviteeEmail === event.organizer.email.toLowerCase()) {
    throw new AppError(
      409,
      'Event owners cannot invite themselves',
      'EVENT_OWNER_CANNOT_BE_INVITED',
    );
  }

  const invitee = await prisma.user.findUnique({
    where: {
      email: inviteeEmail,
    },

    select: {
      id: true,
      status: true,
      deletedAt: true,
      emailVerifiedAt: true,
    },
  });

  if (invitee && (invitee.status !== UserStatus.ACTIVE || invitee.deletedAt)) {
    throw new AppError(409, 'This Planora account is not active', 'INVITEE_ACCOUNT_INACTIVE');
  }

  const existingRegistration = await prisma.eventRegistration.findFirst({
    where: {
      eventId,

      OR: [
        ...(invitee
          ? [
              {
                userId: invitee.id,
              },
            ]
          : []),

        {
          user: {
            email: inviteeEmail,
          },
        },
      ],
    },

    select: {
      id: true,
      status: true,
    },
  });

  if (existingRegistration?.status === RegistrationStatus.BANNED) {
    throw new AppError(
      403,
      'A banned participant cannot be invited until their ban is removed',
      'BANNED_PARTICIPANT_CANNOT_BE_INVITED',
    );
  }

  if (existingRegistration && ACTIVE_REGISTRATION_STATUSES.includes(existingRegistration.status)) {
    throw new AppError(
      409,
      'This participant already has an active event registration',
      'INVITEE_ALREADY_REGISTERED',
    );
  }

  const existingInvitation = await prisma.eventInvitation.findUnique({
    where: {
      eventId_inviteeEmail: {
        eventId,
        inviteeEmail,
      },
    },

    select: {
      id: true,
      status: true,
      expiresAt: true,
    },
  });

  if (existingInvitation?.status === InvitationStatus.ACCEPTED) {
    throw new AppError(
      409,
      'This invitation has already been accepted',
      'INVITATION_ALREADY_ACCEPTED',
    );
  }

  if (
    existingInvitation?.status === InvitationStatus.PENDING &&
    existingInvitation.expiresAt.getTime() > Date.now()
  ) {
    throw new AppError(
      409,
      'A pending invitation already exists for this email address',
      'INVITATION_ALREADY_PENDING',
    );
  }

  const tokenMaterial = existingInvitation
    ? createOneTimeTokenForId(existingInvitation.id, EVENT_INVITATION_TTL_MS)
    : createOneTimeToken(EVENT_INVITATION_TTL_MS);

  const invitation = await prisma.$transaction(async (transaction) => {
    const savedInvitation = existingInvitation
      ? await transaction.eventInvitation.update({
          where: {
            id: existingInvitation.id,
          },

          data: {
            inviterId: organizerId,

            inviteeId: invitee?.id ?? null,

            tokenHash: tokenMaterial.tokenHash,

            status: InvitationStatus.PENDING,

            expiresAt: tokenMaterial.expiresAt,

            respondedAt: null,
          },

          select: organizerInvitationSelect,
        })
      : await transaction.eventInvitation.create({
          data: {
            id: tokenMaterial.id,

            eventId,
            inviterId: organizerId,

            inviteeEmail,
            inviteeId: invitee?.id ?? null,

            tokenHash: tokenMaterial.tokenHash,

            expiresAt: tokenMaterial.expiresAt,
          },

          select: organizerInvitationSelect,
        });

    if (invitee) {
      await createInAppNotification(transaction, {
        userId: invitee.id,

        type: NotificationType.INVITATION_RECEIVED,

        title: 'You received an event invitation',

        body: `You have been invited to ${event.title}.`,

        data: {
          invitationId: savedInvitation.id,

          eventId: event.id,

          eventSlug: event.slug,
        },
      });
    }

    await transaction.auditLog.create({
      data: {
        ...createAuditFields(context),

        action: existingInvitation ? 'EVENT_INVITATION_REISSUED' : 'EVENT_INVITATION_CREATED',

        entityType: 'EventInvitation',

        entityId: savedInvitation.id,

        metadata: {
          eventId,
          inviteeEmail,
          inviteeId: invitee?.id ?? null,

          expiresAt: tokenMaterial.expiresAt,
        },
      },
    });

    return savedInvitation;
  });

  const emailSent = await deliverInvitationEmail({
    invitationId: invitation.id,

    email: inviteeEmail,

    eventTitle: event.title,

    organizerName: event.organizer.profile?.displayName ?? event.organizer.email,

    startAt: event.startAt,

    timezone: event.timezone,

    token: tokenMaterial.token,
  });

  return {
    invitation,
    emailSent,

    ...(env.NODE_ENV !== 'production' && env.EMAIL_PROVIDER === 'console'
      ? {
          developmentToken: tokenMaterial.token,
        }
      : {}),
  };
}

export async function resendEventInvitation(
  eventId: string,
  invitationId: string,
  organizerId: string,
  context: AuditRequestContext,
) {
  const event = await requireInvitableEvent(eventId, organizerId);

  const invitation = await prisma.eventInvitation.findFirst({
    where: {
      id: invitationId,
      eventId,
    },

    select: {
      id: true,
      inviteeEmail: true,
      inviteeId: true,
      status: true,
    },
  });

  if (!invitation) {
    throw new AppError(404, 'The invitation was not found', 'INVITATION_NOT_FOUND');
  }

  if (![InvitationStatus.PENDING, InvitationStatus.EXPIRED].includes(invitation.status as any)) {
    throw new AppError(
      409,
      'Only pending or expired invitations can be resent',
      'INVITATION_CANNOT_BE_RESENT',
    );
  }

  const tokenMaterial = createOneTimeTokenForId(invitation.id, EVENT_INVITATION_TTL_MS);

  const updated = await prisma.$transaction(async (transaction) => {
    const saved = await transaction.eventInvitation.update({
      where: {
        id: invitation.id,
      },

      data: {
        inviterId: organizerId,

        tokenHash: tokenMaterial.tokenHash,

        status: InvitationStatus.PENDING,

        expiresAt: tokenMaterial.expiresAt,

        respondedAt: null,
      },

      select: organizerInvitationSelect,
    });

    if (invitation.inviteeId) {
      await createInAppNotification(transaction, {
        userId: invitation.inviteeId,

        type: NotificationType.INVITATION_RECEIVED,

        title: 'Event invitation resent',

        body: `Your invitation to ${event.title} was resent.`,

        data: {
          invitationId: invitation.id,

          eventId: event.id,
        },
      });
    }

    await transaction.auditLog.create({
      data: {
        ...createAuditFields(context),

        action: 'EVENT_INVITATION_RESENT',

        entityType: 'EventInvitation',

        entityId: invitation.id,

        metadata: {
          eventId,
          expiresAt: tokenMaterial.expiresAt,
        },
      },
    });

    return saved;
  });

  const emailSent = await deliverInvitationEmail({
    invitationId: updated.id,

    email: updated.inviteeEmail,

    eventTitle: event.title,

    organizerName: event.organizer.profile?.displayName ?? event.organizer.email,

    startAt: event.startAt,

    timezone: event.timezone,

    token: tokenMaterial.token,
  });

  return {
    invitation: updated,
    emailSent,

    ...(env.NODE_ENV !== 'production' && env.EMAIL_PROVIDER === 'console'
      ? {
          developmentToken: tokenMaterial.token,
        }
      : {}),
  };
}

export async function inspectInvitation(rawToken: string) {
  const parsed = parseOneTimeToken(rawToken);

  if (!parsed) {
    throw new AppError(400, 'The invitation link is invalid', 'INVALID_INVITATION_TOKEN');
  }

  const invitation = await prisma.eventInvitation.findUnique({
    where: {
      id: parsed.id,
    },

    select: {
      id: true,
      inviteeEmail: true,
      tokenHash: true,
      status: true,
      expiresAt: true,
      respondedAt: true,

      event: {
        select: {
          id: true,
          title: true,
          slug: true,
          summary: true,
          status: true,
          visibility: true,
          format: true,
          pricingType: true,
          fee: true,
          currency: true,
          startAt: true,
          endAt: true,
          timezone: true,
          locationLabel: true,
          city: true,
          countryCode: true,
          coverImageUrl: true,
          deletedAt: true,

          organizer: {
            select: {
              profile: {
                select: {
                  username: true,
                  displayName: true,
                  avatarUrl: true,
                },
              },
            },
          },
        },
      },
    },
  });

  if (!invitation || !verifyOneTimeTokenSecret(parsed.secret, invitation.tokenHash)) {
    throw new AppError(400, 'The invitation link is invalid', 'INVALID_INVITATION_TOKEN');
  }

  let status = invitation.status;

  if (status === InvitationStatus.PENDING && invitation.expiresAt.getTime() <= Date.now()) {
    await prisma.eventInvitation.updateMany({
      where: {
        id: invitation.id,

        status: InvitationStatus.PENDING,

        expiresAt: {
          lte: new Date(),
        },
      },

      data: {
        status: InvitationStatus.EXPIRED,
      },
    });

    status = InvitationStatus.EXPIRED;
  }

  return {
    id: invitation.id,

    inviteeEmail: maskEmail(invitation.inviteeEmail),

    status,

    expiresAt: invitation.expiresAt,

    respondedAt: invitation.respondedAt,

    actionable:
      status === InvitationStatus.PENDING &&
      invitation.event.status === EventStatus.PUBLISHED &&
      !invitation.event.deletedAt &&
      invitation.event.startAt.getTime() > Date.now(),

    event: {
      id: invitation.event.id,

      title: invitation.event.title,

      slug: invitation.event.slug,

      summary: invitation.event.summary,

      status: invitation.event.status,

      visibility: invitation.event.visibility,

      format: invitation.event.format,

      pricingType: invitation.event.pricingType,

      fee: invitation.event.fee,

      currency: invitation.event.currency,

      startAt: invitation.event.startAt,

      endAt: invitation.event.endAt,

      timezone: invitation.event.timezone,

      locationLabel: invitation.event.locationLabel,

      city: invitation.event.city,

      countryCode: invitation.event.countryCode,

      coverImageUrl: invitation.event.coverImageUrl,

      organizer: invitation.event.organizer,
    },
  };
}

export async function acceptEventInvitation(
  rawToken: string,
  userId: string,
  context: AuditRequestContext,
) {
  const parsed = parseOneTimeToken(rawToken);

  if (!parsed) {
    throw new AppError(
      400,
      'The invitation link is invalid or expired',
      'INVALID_OR_EXPIRED_INVITATION',
    );
  }

  return prisma.$transaction(
    async (transaction) => {
      const invitationReference = await transaction.eventInvitation.findUnique({
        where: {
          id: parsed.id,
        },
        select: {
          eventId: true,
        },
      });

      if (!invitationReference) {
        throw new AppError(
          400,
          'The invitation link is invalid or expired',
          'INVALID_OR_EXPIRED_INVITATION',
        );
      }

      await lockEventRow(transaction, invitationReference.eventId);

      const invitation = await transaction.eventInvitation.findUnique({
        where: {
          id: parsed.id,
        },
        include: {
          event: {
            select: {
              id: true,
              organizerId: true,
              title: true,
              slug: true,
              status: true,
              visibility: true,
              pricingType: true,
              approvalRequired: true,
              capacity: true,
              waitlistEnabled: true,
              registrationOpensAt: true,
              registrationClosesAt: true,
              startAt: true,
              deletedAt: true,
            },
          },
        },
      });

      if (!invitation || !verifyOneTimeTokenSecret(parsed.secret, invitation.tokenHash)) {
        throw new AppError(
          400,
          'The invitation link is invalid or expired',
          'INVALID_OR_EXPIRED_INVITATION',
        );
      }

      const now = new Date();

      if (
        invitation.status !== InvitationStatus.PENDING ||
        invitation.expiresAt.getTime() <= now.getTime()
      ) {
        if (invitation.status === InvitationStatus.PENDING) {
          await transaction.eventInvitation.update({
            where: {
              id: invitation.id,
            },
            data: {
              status: InvitationStatus.EXPIRED,
            },
          });
        }

        throw new AppError(409, 'This invitation is no longer active', 'INVITATION_NOT_ACTIVE');
      }

      if (
        invitation.event.deletedAt ||
        invitation.event.status !== EventStatus.PUBLISHED ||
        invitation.event.startAt.getTime() <= now.getTime()
      ) {
        throw new AppError(
          409,
          'The event is no longer accepting invitation responses',
          'EVENT_INVITATION_RESPONSE_CLOSED',
        );
      }

      if (
        invitation.event.registrationOpensAt &&
        invitation.event.registrationOpensAt.getTime() > now.getTime()
      ) {
        throw new AppError(409, 'Registration has not opened yet', 'EVENT_REGISTRATION_NOT_OPEN');
      }

      if (
        invitation.event.registrationClosesAt &&
        invitation.event.registrationClosesAt.getTime() <= now.getTime()
      ) {
        throw new AppError(
          409,
          'Registration is closed for this event',
          'EVENT_REGISTRATION_CLOSED',
        );
      }

      const user = await transaction.user.findUnique({
        where: {
          id: userId,
        },
        select: {
          id: true,
          email: true,
          status: true,
          deletedAt: true,
          emailVerifiedAt: true,
        },
      });

      if (!user || user.status !== UserStatus.ACTIVE || user.deletedAt) {
        throw new AppError(403, 'This account is not active', 'ACCOUNT_INACTIVE');
      }

      if (!user.emailVerifiedAt) {
        throw new AppError(
          403,
          'Verify your email address before accepting an invitation',
          'EMAIL_VERIFICATION_REQUIRED',
        );
      }

      if (user.email !== invitation.inviteeEmail) {
        throw new AppError(
          403,
          'This invitation belongs to another email address',
          'INVITATION_EMAIL_MISMATCH',
        );
      }

      if (invitation.inviteeId && invitation.inviteeId !== user.id) {
        throw new AppError(
          403,
          'This invitation belongs to another Planora account',
          'INVITATION_ACCOUNT_MISMATCH',
        );
      }

      const existingRegistration = await transaction.eventRegistration.findUnique({
        where: {
          eventId_userId: {
            eventId: invitation.eventId,
            userId: user.id,
          },
        },
      });

      if (existingRegistration?.status === RegistrationStatus.BANNED) {
        throw new AppError(403, 'You cannot register for this event', 'EVENT_REGISTRATION_BANNED');
      }

      if (
        existingRegistration &&
        ACTIVE_REGISTRATION_STATUSES.includes(existingRegistration.status)
      ) {
        throw new AppError(
          409,
          'You already have an active registration for this event',
          'REGISTRATION_ALREADY_ACTIVE',
        );
      }

      if (
        existingRegistration &&
        !REUSABLE_REGISTRATION_STATUSES.includes(existingRegistration.status)
      ) {
        throw new AppError(
          409,
          'The existing registration cannot be restarted',
          'REGISTRATION_CANNOT_BE_REUSED',
        );
      }

      const remainingCapacity = await getRemainingCapacity(
        transaction,
        invitation.event.id,
        invitation.event.capacity,
      );

      const hasAvailableSeat = remainingCapacity === null || remainingCapacity > 0;

      let status: RegistrationStatus;
      let waitlistPosition: number | null = null;
      let paymentExpiresAt: Date | null = null;

      if (!hasAvailableSeat) {
        if (!invitation.event.waitlistEnabled) {
          throw new AppError(409, 'The event has reached its capacity', 'EVENT_CAPACITY_REACHED');
        }

        status = RegistrationStatus.WAITLISTED;
        waitlistPosition = await getNextWaitlistPosition(transaction, invitation.event.id);
      } else if (invitation.event.pricingType === PricingType.PAID) {
        status = RegistrationStatus.PENDING_PAYMENT;
        paymentExpiresAt = createPaymentExpiration(now);
      } else if (invitation.event.approvalRequired) {
        status = RegistrationStatus.PENDING_APPROVAL;
      } else {
        status = RegistrationStatus.APPROVED;
      }

      const resetData = {
        invitationId: invitation.id,
        status,
        source: RegistrationSource.INVITATION,
        waitlistPosition,
        paymentExpiresAt,
        requestedAt: now,
        reviewedAt: null,
        reviewedById: null,
        reviewNote: null,
        cancelledAt: null,
        cancellationReason: null,
        bannedAt: null,
        bannedById: null,
        banReason: null,
      };

      const registration = existingRegistration
        ? await transaction.eventRegistration.update({
            where: {
              id: existingRegistration.id,
            },
            data: resetData,
          })
        : await transaction.eventRegistration.create({
            data: {
              registrationCode: generateRegistrationCode(),
              eventId: invitation.event.id,
              userId: user.id,
              ...resetData,
            },
          });

      // --- New Ticket Issuance Update Added Here ---
      if (registration.status === RegistrationStatus.APPROVED) {
        await issueTicketInTransaction(transaction, registration.id, user.id);
      }
      // --------------------------------------------

      const claimedInvitation = await transaction.eventInvitation.updateMany({
        where: {
          id: invitation.id,
          status: InvitationStatus.PENDING,
          expiresAt: {
            gt: now,
          },
        },
        data: {
          status: InvitationStatus.ACCEPTED,
          inviteeId: user.id,
          respondedAt: now,
        },
      });

      if (claimedInvitation.count !== 1) {
        throw new AppError(
          409,
          'The invitation was already processed',
          'INVITATION_ALREADY_PROCESSED',
        );
      }

      await createInAppNotification(transaction, {
        userId: invitation.event.organizerId,
        type: NotificationType.SYSTEM,
        title: 'Invitation accepted',
        body: `${user.email} accepted the invitation to ${invitation.event.title}.`,
        data: {
          invitationId: invitation.id,
          eventId: invitation.event.id,
          registrationId: registration.id,
          status: registration.status,
        },
      });

      await createInAppNotification(transaction, {
        userId: user.id,
        type: NotificationType.REGISTRATION_SUBMITTED,
        title:
          status === RegistrationStatus.PENDING_PAYMENT
            ? 'Invitation accepted — payment required'
            : status === RegistrationStatus.PENDING_APPROVAL
              ? 'Invitation accepted — awaiting approval'
              : status === RegistrationStatus.WAITLISTED
                ? 'Invitation accepted — waitlisted'
                : 'Invitation accepted',
        body: `Your response for ${invitation.event.title} was recorded.`,
        data: {
          invitationId: invitation.id,
          eventId: invitation.event.id,
          eventSlug: invitation.event.slug,
          registrationId: registration.id,
          status,
        },
      });

      await transaction.auditLog.create({
        data: {
          ...createAuditFields(context),
          action: 'EVENT_INVITATION_ACCEPTED',
          entityType: 'EventInvitation',
          entityId: invitation.id,
          metadata: {
            eventId: invitation.event.id,
            registrationId: registration.id,
            registrationStatus: status,
          },
        },
      });

      return {
        invitation: {
          id: invitation.id,
          status: InvitationStatus.ACCEPTED,
          respondedAt: now,
        },
        registration,
      };
    },
    {
      maxWait: 5000,
      timeout: 15000,
    },
  );
}

export async function declineEventInvitation(
  rawToken: string,
  userId: string,
  context: AuditRequestContext,
) {
  const parsed = parseOneTimeToken(rawToken);

  if (!parsed) {
    throw new AppError(
      400,
      'The invitation link is invalid or expired',
      'INVALID_OR_EXPIRED_INVITATION',
    );
  }

  return prisma.$transaction(async (transaction) => {
    const invitation = await transaction.eventInvitation.findUnique({
      where: {
        id: parsed.id,
      },

      include: {
        event: {
          select: {
            id: true,
            organizerId: true,
            title: true,
          },
        },
      },
    });

    if (!invitation || !verifyOneTimeTokenSecret(parsed.secret, invitation.tokenHash)) {
      throw new AppError(
        400,
        'The invitation link is invalid or expired',
        'INVALID_OR_EXPIRED_INVITATION',
      );
    }

    const user = await transaction.user.findUnique({
      where: {
        id: userId,
      },

      select: {
        id: true,
        email: true,
      },
    });

    if (!user || user.email !== invitation.inviteeEmail) {
      throw new AppError(
        403,
        'This invitation belongs to another email address',
        'INVITATION_EMAIL_MISMATCH',
      );
    }

    if (
      invitation.status !== InvitationStatus.PENDING ||
      invitation.expiresAt.getTime() <= Date.now()
    ) {
      throw new AppError(409, 'This invitation is no longer active', 'INVITATION_NOT_ACTIVE');
    }

    const now = new Date();

    await transaction.eventInvitation.update({
      where: {
        id: invitation.id,
      },

      data: {
        status: InvitationStatus.DECLINED,

        inviteeId: user.id,

        respondedAt: now,
      },
    });

    await createInAppNotification(transaction, {
      userId: invitation.event.organizerId,

      type: NotificationType.SYSTEM,

      title: 'Invitation declined',

      body: `${user.email} declined the invitation to ${invitation.event.title}.`,

      data: {
        invitationId: invitation.id,

        eventId: invitation.event.id,
      },
    });

    await transaction.auditLog.create({
      data: {
        ...createAuditFields(context),

        action: 'EVENT_INVITATION_DECLINED',

        entityType: 'EventInvitation',

        entityId: invitation.id,

        metadata: {
          eventId: invitation.event.id,
        },
      },
    });

    return {
      id: invitation.id,

      status: InvitationStatus.DECLINED,

      respondedAt: now,
    };
  });
}

export async function revokeEventInvitation(
  eventId: string,
  invitationId: string,
  organizerId: string,
  reason: string,
  context: AuditRequestContext,
) {
  await requireEventOwner(eventId, organizerId);

  const invitation = await prisma.eventInvitation.findFirst({
    where: {
      id: invitationId,
      eventId,
    },

    select: {
      id: true,
      inviteeId: true,
      inviteeEmail: true,
      status: true,
    },
  });

  if (!invitation) {
    throw new AppError(404, 'The invitation was not found', 'INVITATION_NOT_FOUND');
  }

  if (invitation.status === InvitationStatus.ACCEPTED) {
    throw new AppError(
      409,
      'An accepted invitation cannot be revoked. Manage the registration separately.',
      'ACCEPTED_INVITATION_CANNOT_BE_REVOKED',
    );
  }

  if (invitation.status === InvitationStatus.REVOKED) {
    return {
      invitation,
      alreadyRevoked: true,
    };
  }

  if (
    invitation.status !== InvitationStatus.PENDING &&
    invitation.status !== InvitationStatus.EXPIRED
  ) {
    throw new AppError(
      409,
      'This invitation cannot be revoked in its current state',
      'INVITATION_CANNOT_BE_REVOKED',
    );
  }

  const updated = await prisma.$transaction(async (transaction) => {
    const saved = await transaction.eventInvitation.update({
      where: {
        id: invitation.id,
      },

      data: {
        status: InvitationStatus.REVOKED,

        respondedAt: new Date(),
      },

      select: organizerInvitationSelect,
    });

    if (invitation.inviteeId) {
      await createInAppNotification(transaction, {
        userId: invitation.inviteeId,

        type: NotificationType.SYSTEM,

        title: 'Event invitation revoked',

        body: 'An event invitation was revoked by the organizer.',

        data: {
          invitationId: invitation.id,

          eventId,
        },
      });
    }

    await transaction.auditLog.create({
      data: {
        ...createAuditFields(context),

        action: 'EVENT_INVITATION_REVOKED',

        entityType: 'EventInvitation',

        entityId: invitation.id,

        metadata: {
          eventId,
          reason,
        },
      },
    });

    return saved;
  });

  return {
    invitation: updated,
    alreadyRevoked: false,
  };
}

export async function listEventInvitations(
  eventId: string,
  requesterId: string,
  input: EventInvitationQuery,
) {
  await requireEventManagerAccess(eventId, requesterId);

  const where: Prisma.EventInvitationWhereInput = {
    eventId,

    ...(input.status
      ? {
          status: input.status,
        }
      : {}),

    ...(input.q
      ? {
          OR: [
            {
              inviteeEmail: {
                contains: input.q,

                mode: 'insensitive',
              },
            },
            {
              invitee: {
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

  const [invitations, totalItems, groupedStatuses] = await prisma.$transaction([
    prisma.eventInvitation.findMany({
      where,
      skip,
      take: input.limit,

      orderBy: {
        createdAt: input.sortOrder,
      },

      select: organizerInvitationSelect,
    }),

    prisma.eventInvitation.count({
      where,
    }),

    prisma.eventInvitation.groupBy({
      by: ['status'],

      where: {
        eventId,
      },

      _count: {
        _all: true,
      },
    }),
  ]);

  return {
    invitations,

    statusCounts: Object.fromEntries(
      groupedStatuses.map((group) => [group.status, group._count._all]),
    ),

    pagination: createPaginationMetadata(input.page, input.limit, totalItems),
  };
}

export async function listMyInvitations(userId: string, input: MyInvitationQuery) {
  const user = await prisma.user.findUnique({
    where: {
      id: userId,
    },

    select: {
      email: true,
    },
  });

  if (!user) {
    throw new AppError(404, 'The user was not found', 'USER_NOT_FOUND');
  }

  const where: Prisma.EventInvitationWhereInput = {
    OR: [
      {
        inviteeId: userId,
      },
      {
        inviteeEmail: user.email,
      },
    ],

    ...(input.status
      ? {
          status: input.status,
        }
      : {}),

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
  };

  const skip = (input.page - 1) * input.limit;

  const [invitations, totalItems] = await prisma.$transaction([
    prisma.eventInvitation.findMany({
      where,
      skip,
      take: input.limit,

      orderBy: {
        createdAt: 'desc',
      },

      select: attendeeInvitationSelect,
    }),

    prisma.eventInvitation.count({
      where,
    }),
  ]);

  return {
    invitations,

    pagination: createPaginationMetadata(input.page, input.limit, totalItems),
  };
}
