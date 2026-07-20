import { Prisma, UserStatus } from '../../../generated/prisma/client.js';

import { AppError } from '../../../common/errors/app-error.js';
import type { AuditRequestContext } from '../../../common/http/request-context.js';
import { prisma } from '../../../lib/prisma.js';
import {
  requireEventManagerAccess,
  requireEventOwner,
} from '../permissions/event-permission.service.js';
import type { AddEventStaffInput } from './event-staff.validation.js';
import type { StaffRole } from '../../../generated/prisma/client.js';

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

export async function listEventStaff(eventId: string, requesterId: string) {
  await requireEventManagerAccess(eventId, requesterId);

  const event = await prisma.event.findUniqueOrThrow({
    where: {
      id: eventId,
    },

    select: {
      organizer: {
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

      staff: {
        orderBy: {
          createdAt: 'asc',
        },

        select: {
          id: true,
          role: true,
          createdAt: true,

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

          addedBy: {
            select: {
              id: true,

              profile: {
                select: {
                  displayName: true,
                },
              },
            },
          },
        },
      },
    },
  });

  return {
    owner: {
      ...event.organizer,
      role: 'OWNER' as const,
    },

    staff: event.staff,
  };
}

export async function addEventStaff(
  eventId: string,
  ownerId: string,
  input: AddEventStaffInput,
  context: AuditRequestContext,
) {
  const access = await requireEventOwner(eventId, ownerId);

  const targetUser = await prisma.user.findUnique({
    where: {
      email: input.email,
    },

    select: {
      id: true,
      email: true,
      status: true,
      deletedAt: true,
      emailVerifiedAt: true,

      profile: {
        select: {
          username: true,
          displayName: true,
          avatarUrl: true,
        },
      },
    },
  });

  if (!targetUser || targetUser.deletedAt || targetUser.status !== UserStatus.ACTIVE) {
    throw new AppError(
      404,
      'An active Planora user with this email was not found',
      'EVENT_STAFF_USER_NOT_FOUND',
    );
  }

  if (!targetUser.emailVerifiedAt) {
    throw new AppError(
      422,
      'The staff member must verify their email first',
      'EVENT_STAFF_EMAIL_NOT_VERIFIED',
    );
  }

  if (targetUser.id === access.event.organizerId) {
    throw new AppError(
      409,
      'The event owner cannot also be added as staff',
      'EVENT_OWNER_ALREADY_HAS_ACCESS',
    );
  }

  try {
    return await prisma.$transaction(async (transaction) => {
      const staff = await transaction.eventStaff.create({
        data: {
          eventId,
          userId: targetUser.id,

          role: input.role,

          addedById: ownerId,
        },

        select: {
          id: true,
          role: true,
          createdAt: true,

          user: {
            select: {
              id: true,
              email: true,
              profile: true,
            },
          },
        },
      });

      await transaction.auditLog.create({
        data: {
          ...createAuditFields(context),

          action: 'EVENT_STAFF_ADDED',

          entityType: 'Event',

          entityId: eventId,

          metadata: {
            staffAssignmentId: staff.id,

            staffUserId: targetUser.id,

            role: input.role,
          },
        },
      });

      return staff;
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new AppError(
        409,
        'This user is already assigned to the event',
        'EVENT_STAFF_ALREADY_ASSIGNED',
      );
    }

    throw error;
  }
}

export async function updateEventStaffRole(
  eventId: string,
  staffId: string,
  ownerId: string,
  role: StaffRole,
  context: AuditRequestContext,
) {
  await requireEventOwner(eventId, ownerId);

  const assignment = await prisma.eventStaff.findFirst({
    where: {
      id: staffId,
      eventId,
    },
  });

  if (!assignment) {
    throw new AppError(404, 'The event staff assignment was not found', 'EVENT_STAFF_NOT_FOUND');
  }

  return prisma.$transaction(async (transaction) => {
    const staff = await transaction.eventStaff.update({
      where: {
        id: assignment.id,
      },

      data: {
        role,
      },

      select: {
        id: true,
        role: true,
        updatedAt: true,

        user: {
          select: {
            id: true,
            email: true,
            profile: true,
          },
        },
      },
    });

    await transaction.auditLog.create({
      data: {
        ...createAuditFields(context),

        action: 'EVENT_STAFF_ROLE_CHANGED',

        entityType: 'Event',

        entityId: eventId,

        metadata: {
          staffAssignmentId: assignment.id,

          previousRole: assignment.role,

          newRole: role,
        },
      },
    });

    return staff;
  });
}

export async function removeEventStaff(
  eventId: string,
  staffId: string,
  ownerId: string,
  context: AuditRequestContext,
) {
  await requireEventOwner(eventId, ownerId);

  const assignment = await prisma.eventStaff.findFirst({
    where: {
      id: staffId,
      eventId,
    },

    select: {
      id: true,
      userId: true,
      role: true,
    },
  });

  if (!assignment) {
    throw new AppError(404, 'The event staff assignment was not found', 'EVENT_STAFF_NOT_FOUND');
  }

  await prisma.$transaction(async (transaction) => {
    await transaction.eventChecklistItem.updateMany({
      where: {
        eventId,

        assignedToId: assignment.userId,
      },

      data: {
        assignedToId: null,
      },
    });

    await transaction.eventStaff.delete({
      where: {
        id: assignment.id,
      },
    });

    await transaction.auditLog.create({
      data: {
        ...createAuditFields(context),

        action: 'EVENT_STAFF_REMOVED',

        entityType: 'Event',

        entityId: eventId,

        metadata: {
          staffAssignmentId: assignment.id,

          staffUserId: assignment.userId,

          role: assignment.role,
        },
      },
    });
  });

  return {
    staffId: assignment.id,
  };
}
