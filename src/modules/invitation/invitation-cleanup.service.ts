import { InvitationStatus } from '../../generated/prisma/client.js';

import { env } from '../../config/env.js';
import { prisma } from '../../lib/prisma.js';

export async function expirePendingInvitations(): Promise<number> {
  const expiredInvitations = await prisma.eventInvitation.findMany({
    where: {
      status: InvitationStatus.PENDING,

      expiresAt: {
        lte: new Date(),
      },
    },

    take: env.INVITATION_CLEANUP_BATCH_SIZE,

    orderBy: {
      expiresAt: 'asc',
    },

    select: {
      id: true,
    },
  });

  if (expiredInvitations.length === 0) {
    return 0;
  }

  const result = await prisma.eventInvitation.updateMany({
    where: {
      id: {
        in: expiredInvitations.map((invitation) => invitation.id),
      },

      status: InvitationStatus.PENDING,

      expiresAt: {
        lte: new Date(),
      },
    },

    data: {
      status: InvitationStatus.EXPIRED,
    },
  });

  return result.count;
}
