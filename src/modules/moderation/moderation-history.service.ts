import { Prisma } from '../../generated/prisma/client.js';

import { createPaginationMetadata } from '../../common/pagination/pagination.js';
import { prisma } from '../../lib/prisma.js';
import { moderationActionSelect } from './moderation.select.js';
import type { ModerationActionListQuery } from './moderation.validation.js';

export async function listModerationActions(input: ModerationActionListQuery) {
  const where: Prisma.ModerationActionWhereInput = {
    ...(input.actionType
      ? {
          actionType: input.actionType,
        }
      : {}),

    ...(input.moderatorId
      ? {
          moderatorId: input.moderatorId,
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
  };

  const skip = (input.page - 1) * input.limit;

  const [actions, totalItems] = await prisma.$transaction([
    prisma.moderationAction.findMany({
      where,
      skip,
      take: input.limit,

      orderBy: {
        createdAt: input.sortOrder,
      },

      select: moderationActionSelect,
    }),

    prisma.moderationAction.count({
      where,
    }),
  ]);

  return {
    actions,

    pagination: createPaginationMetadata(input.page, input.limit, totalItems),
  };
}
