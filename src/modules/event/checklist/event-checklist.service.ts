import { Prisma } from '../../../generated/prisma/client.js';

import { AppError } from '../../../common/errors/app-error.js';
import type { AuditRequestContext } from '../../../common/http/request-context.js';
import { prisma } from '../../../lib/prisma.js';
import { requireEventManagerAccess } from '../permissions/event-permission.service.js';
import type {
  CreateChecklistItemInput,
  ReorderChecklistInput,
  UpdateChecklistItemInput,
} from './event-checklist.validation.js';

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

async function validateAssignee(eventId: string, assignedToId: string | null): Promise<void> {
  if (!assignedToId) {
    return;
  }

  const event = await prisma.event.findFirst({
    where: {
      id: eventId,

      OR: [
        {
          organizerId: assignedToId,
        },
        {
          staff: {
            some: {
              userId: assignedToId,
            },
          },
        },
      ],
    },

    select: {
      id: true,
    },
  });

  if (!event) {
    throw new AppError(
      422,
      'Checklist items can only be assigned to the event owner or event staff',
      'INVALID_CHECKLIST_ASSIGNEE',
    );
  }
}

function validateDueDate(dueAt: Date | null, eventEndAt: Date): void {
  if (dueAt && dueAt.getTime() > eventEndAt.getTime()) {
    throw new AppError(
      422,
      'Checklist due time cannot be after the event ends',
      'CHECKLIST_DUE_AFTER_EVENT',
    );
  }
}

export async function listChecklist(eventId: string, requesterId: string) {
  await requireEventManagerAccess(eventId, requesterId);

  return prisma.eventChecklistItem.findMany({
    where: {
      eventId,
    },

    orderBy: {
      sortOrder: 'asc',
    },

    include: {
      assignedTo: {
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
    },
  });
}

export async function createChecklistItem(
  eventId: string,
  requesterId: string,
  input: CreateChecklistItemInput,
  context: AuditRequestContext,
) {
  const access = await requireEventManagerAccess(eventId, requesterId);

  validateDueDate(input.dueAt, access.event.endAt);

  await validateAssignee(eventId, input.assignedToId);

  const maximumPosition = await prisma.eventChecklistItem.aggregate({
    where: {
      eventId,
    },

    _max: {
      sortOrder: true,
    },
  });

  return prisma.$transaction(async (transaction) => {
    const item = await transaction.eventChecklistItem.create({
      data: {
        eventId,
        title: input.title,

        description: input.description,

        dueAt: input.dueAt,

        assignedToId: input.assignedToId,

        sortOrder: (maximumPosition._max.sortOrder ?? -1) + 1,
      },

      include: {
        assignedTo: {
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

        action: 'EVENT_CHECKLIST_ITEM_CREATED',

        entityType: 'Event',

        entityId: eventId,

        metadata: {
          checklistItemId: item.id,

          assignedToId: item.assignedToId,
        },
      },
    });

    return item;
  });
}

export async function updateChecklistItem(
  eventId: string,
  itemId: string,
  requesterId: string,
  input: UpdateChecklistItemInput,
  context: AuditRequestContext,
) {
  const access = await requireEventManagerAccess(eventId, requesterId);

  const currentItem = await prisma.eventChecklistItem.findFirst({
    where: {
      id: itemId,
      eventId,
    },
  });

  if (!currentItem) {
    throw new AppError(404, 'The checklist item was not found', 'CHECKLIST_ITEM_NOT_FOUND');
  }

  const dueAt = input.dueAt === undefined ? currentItem.dueAt : input.dueAt;

  validateDueDate(dueAt, access.event.endAt);

  if (input.assignedToId !== undefined) {
    await validateAssignee(eventId, input.assignedToId);
  }

  const data: Prisma.EventChecklistItemUncheckedUpdateInput = {};

  if (input.title !== undefined) {
    data.title = input.title;
  }

  if (input.description !== undefined) {
    data.description = input.description;
  }

  if (input.dueAt !== undefined) {
    data.dueAt = input.dueAt;
  }

  if (input.assignedToId !== undefined) {
    data.assignedToId = input.assignedToId;
  }

  if (input.completed !== undefined) {
    data.completedAt = input.completed ? new Date() : null;
  }

  return prisma.$transaction(async (transaction) => {
    const item = await transaction.eventChecklistItem.update({
      where: {
        id: currentItem.id,
      },

      data,

      include: {
        assignedTo: {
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

        action: 'EVENT_CHECKLIST_ITEM_UPDATED',

        entityType: 'Event',

        entityId: eventId,

        metadata: {
          checklistItemId: item.id,

          updatedFields: Object.keys(input),
        },
      },
    });

    return item;
  });
}

export async function reorderChecklist(
  eventId: string,
  requesterId: string,
  input: ReorderChecklistInput,
  context: AuditRequestContext,
) {
  await requireEventManagerAccess(eventId, requesterId);

  const existingItems = await prisma.eventChecklistItem.findMany({
    where: {
      eventId,
    },

    select: {
      id: true,
    },
  });

  const existingIds = new Set(existingItems.map((item) => item.id));

  const submittedIds = new Set(input.items.map((item) => item.itemId));

  if (
    existingIds.size !== submittedIds.size ||
    [...existingIds].some((id) => !submittedIds.has(id))
  ) {
    throw new AppError(
      422,
      'Checklist ordering must contain every checklist item exactly once',
      'INCOMPLETE_CHECKLIST_ORDER',
    );
  }

  return prisma.$transaction(async (transaction) => {
    for (const item of input.items) {
      await transaction.eventChecklistItem.update({
        where: {
          id: item.itemId,
        },

        data: {
          sortOrder: item.sortOrder,
        },
      });
    }

    await transaction.auditLog.create({
      data: {
        ...createAuditFields(context),

        action: 'EVENT_CHECKLIST_REORDERED',

        entityType: 'Event',

        entityId: eventId,

        metadata: {
          order: input.items,
        },
      },
    });

    return transaction.eventChecklistItem.findMany({
      where: {
        eventId,
      },

      orderBy: {
        sortOrder: 'asc',
      },

      include: {
        assignedTo: {
          select: {
            id: true,
            email: true,
            profile: true,
          },
        },
      },
    });
  });
}

export async function deleteChecklistItem(
  eventId: string,
  itemId: string,
  requesterId: string,
  context: AuditRequestContext,
) {
  await requireEventManagerAccess(eventId, requesterId);

  const item = await prisma.eventChecklistItem.findFirst({
    where: {
      id: itemId,
      eventId,
    },

    select: {
      id: true,
    },
  });

  if (!item) {
    throw new AppError(404, 'The checklist item was not found', 'CHECKLIST_ITEM_NOT_FOUND');
  }

  await prisma.$transaction(async (transaction) => {
    await transaction.eventChecklistItem.delete({
      where: {
        id: item.id,
      },
    });

    await transaction.auditLog.create({
      data: {
        ...createAuditFields(context),

        action: 'EVENT_CHECKLIST_ITEM_DELETED',

        entityType: 'Event',

        entityId: eventId,

        metadata: {
          checklistItemId: item.id,
        },
      },
    });
  });

  return {
    itemId: item.id,
  };
}
