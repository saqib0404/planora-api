import { StaffRole } from '../../../generated/prisma/client.js';

import { AppError } from '../../../common/errors/app-error.js';
import { prisma } from '../../../lib/prisma.js';

export type EventAccessRole = 'OWNER' | StaffRole;

export interface EventAccessDecision {
  role: EventAccessRole;

  staffAssignmentId: string | null;

  event: {
    id: string;
    organizerId: string;
    title: string;
    status: string;
    startAt: Date;
    endAt: Date;
  };
}

async function requireEventAccess(
  eventId: string,
  userId: string,
  allowedRoles: readonly EventAccessRole[],
): Promise<EventAccessDecision> {
  const event = await prisma.event.findFirst({
    where: {
      id: eventId,
      deletedAt: null,
    },

    select: {
      id: true,
      organizerId: true,
      title: true,
      status: true,
      startAt: true,
      endAt: true,

      staff: {
        where: {
          userId,
        },

        take: 1,

        select: {
          id: true,
          role: true,
        },
      },
    },
  });

  if (!event) {
    throw new AppError(404, 'The event was not found', 'EVENT_NOT_FOUND');
  }

  if (event.organizerId === userId) {
    if (!allowedRoles.includes('OWNER')) {
      throw new AppError(
        403,
        'You do not have permission to perform this event action',
        'EVENT_PERMISSION_DENIED',
      );
    }

    return {
      role: 'OWNER',
      staffAssignmentId: null,

      event: {
        id: event.id,
        organizerId: event.organizerId,
        title: event.title,
        status: event.status,
        startAt: event.startAt,
        endAt: event.endAt,
      },
    };
  }

  const staffAssignment = event.staff[0];

  if (!staffAssignment || !allowedRoles.includes(staffAssignment.role)) {
    throw new AppError(
      403,
      'You do not have permission to manage this event',
      'EVENT_PERMISSION_DENIED',
    );
  }

  return {
    role: staffAssignment.role,

    staffAssignmentId: staffAssignment.id,

    event: {
      id: event.id,
      organizerId: event.organizerId,
      title: event.title,
      status: event.status,
      startAt: event.startAt,
      endAt: event.endAt,
    },
  };
}

export function requireEventOwner(eventId: string, userId: string): Promise<EventAccessDecision> {
  return requireEventAccess(eventId, userId, ['OWNER']);
}

export function requireEventManagerAccess(
  eventId: string,
  userId: string,
): Promise<EventAccessDecision> {
  return requireEventAccess(eventId, userId, ['OWNER', StaffRole.MANAGER]);
}

export function requireEventCheckInAccess(
  eventId: string,
  userId: string,
): Promise<EventAccessDecision> {
  return requireEventAccess(eventId, userId, [
    'OWNER',
    StaffRole.MANAGER,
    StaffRole.CHECK_IN_STAFF,
  ]);
}
