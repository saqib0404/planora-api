import { Prisma } from '../../generated/prisma/client.js';

import { createPaginationMetadata } from '../../common/pagination/pagination.js';
import { prisma } from '../../lib/prisma.js';

const auditLogSelect = {
  id: true,
  actorId: true,
  action: true,
  entityType: true,
  entityId: true,
  requestId: true,
  ipAddress: true,
  userAgent: true,
  metadata: true,
  createdAt: true,

  actor: {
    select: {
      id: true,
      email: true,
      role: true,

      profile: {
        select: {
          displayName: true,
        },
      },
    },
  },
} satisfies Prisma.AuditLogSelect;

export async function searchAuditLogs(input: any) {
  const where: Prisma.AuditLogWhereInput = {
    ...(input.actorId
      ? {
          actorId: input.actorId,
        }
      : {}),

    ...(input.action
      ? {
          action: {
            contains: input.action,

            mode: 'insensitive',
          },
        }
      : {}),

    ...(input.entityType
      ? {
          entityType: {
            contains: input.entityType,

            mode: 'insensitive',
          },
        }
      : {}),

    ...(input.entityId
      ? {
          entityId: input.entityId,
        }
      : {}),

    ...(input.requestId
      ? {
          requestId: input.requestId,
        }
      : {}),

    ...(input.from || input.to
      ? {
          createdAt: {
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
              action: {
                contains: input.q,

                mode: 'insensitive',
              },
            },
            {
              entityType: {
                contains: input.q,

                mode: 'insensitive',
              },
            },
            {
              requestId: {
                contains: input.q,

                mode: 'insensitive',
              },
            },
            {
              actor: {
                email: {
                  contains: input.q,

                  mode: 'insensitive',
                },
              },
            },
          ],
        }
      : {}),
  };

  const skip = (input.page - 1) * input.limit;

  const [logs, totalItems] = await prisma.$transaction([
    prisma.auditLog.findMany({
      where,
      skip,
      take: input.limit,

      orderBy: {
        createdAt: input.sortOrder,
      },

      select: auditLogSelect,
    }),

    prisma.auditLog.count({
      where,
    }),
  ]);

  return {
    logs,

    pagination: createPaginationMetadata(input.page, input.limit, totalItems),
  };
}
