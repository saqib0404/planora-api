import {
  randomUUID,
} from 'node:crypto';

import {
  Prisma,
  UserStatus,
} from '../../generated/prisma/client.js';

import {
  AppError,
} from '../../common/errors/app-error.js';
import {
  env,
} from '../../config/env.js';
import {
  prisma,
} from '../../lib/prisma.js';
import {
  REFRESH_TOKEN_TTL_MS,
  SESSION_REVOCATION_REASON,
} from './auth.constants.js';
import {
  authUserSelect,
  type AuthUserRecord,
} from './auth.repository.js';
import type {
  SessionMetadata,
} from './auth.types.js';
import {
  createRefreshTokenValue,
  generateOpaqueToken,
  hashOpaqueToken,
  parseRefreshTokenValue,
  verifyOpaqueToken,
} from './token.service.js';

export interface CreatedRefreshSession {
  sessionId: string;
  familyId: string;
  refreshToken: string;
  expiresAt: Date;
}

export interface RotatedRefreshSession
  extends CreatedRefreshSession {
  user: AuthUserRecord;
}

export interface UserSessionResponse {
  id: string;
  userAgent: string | null;
  ipAddress: string | null;
  createdAt: Date;
  lastUsedAt: Date | null;
  expiresAt: Date;
  isCurrent: boolean;
}

interface RefreshSessionMaterial {
  id: string;
  familyId: string;
  tokenHash: string;
  refreshToken: string;
  expiresAt: Date;
}

function createSessionMaterial(
  familyId = randomUUID(),
): RefreshSessionMaterial {
  const id = randomUUID();
  const secret = generateOpaqueToken();

  return {
    id,
    familyId,

    tokenHash:
      hashOpaqueToken(secret),

    refreshToken:
      createRefreshTokenValue(
        id,
        secret,
      ),

    expiresAt: new Date(
      Date.now() +
        REFRESH_TOKEN_TTL_MS,
    ),
  };
}

function createSessionData(
  userId: string,
  material: RefreshSessionMaterial,
  metadata: SessionMetadata,
): Prisma.RefreshSessionUncheckedCreateInput {
  return {
    id: material.id,
    userId,
    familyId: material.familyId,
    tokenHash: material.tokenHash,
    expiresAt: material.expiresAt,

    ...(metadata.ipAddress
      ? {
          ipAddress:
            metadata.ipAddress,
        }
      : {}),

    ...(metadata.userAgent
      ? {
          userAgent:
            metadata.userAgent,
        }
      : {}),
  };
}

export async function createRefreshSession(
  transaction: Prisma.TransactionClient,
  userId: string,
  metadata: SessionMetadata,
  familyId?: string,
): Promise<CreatedRefreshSession> {
  const material =
    createSessionMaterial(familyId as any);

  await transaction.refreshSession.create({
    data: createSessionData(
      userId,
      material,
      metadata,
    ),
  });

  return {
    sessionId: material.id,
    familyId: material.familyId,
    refreshToken:
      material.refreshToken,
    expiresAt: material.expiresAt,
  };
}

type RotationResult =
  | {
      kind: 'success';
      session: RotatedRefreshSession;
    }
  | {
      kind:
        | 'invalid'
        | 'expired'
        | 'reused'
        | 'inactive';
    };

export async function rotateRefreshSession(
  rawRefreshToken: string,
  metadata: SessionMetadata,
): Promise<RotatedRefreshSession> {
  const parsedToken =
    parseRefreshTokenValue(
      rawRefreshToken,
    );

  if (!parsedToken) {
    throw new AppError(
      401,
      'The refresh token is invalid',
      'INVALID_REFRESH_TOKEN',
    );
  }

  const result =
    await prisma.$transaction<RotationResult>(
      async (transaction) => {
        const currentSession =
          await transaction
            .refreshSession
            .findUnique({
              where: {
                id: parsedToken.sessionId,
              },

              select: {
                id: true,
                userId: true,
                familyId: true,
                tokenHash: true,
                expiresAt: true,
                revokedAt: true,

                user: {
                  select: {
                    ...authUserSelect,
                    deletedAt: true,
                  },
                },
              },
            });

        if (!currentSession) {
          return {
            kind: 'invalid',
          };
        }

        if (
          !verifyOpaqueToken(
            parsedToken.secret,
            currentSession.tokenHash,
          )
        ) {
          return {
            kind: 'invalid',
          };
        }

        const now = new Date();

        if (currentSession.revokedAt) {
          await transaction
            .refreshSession
            .updateMany({
              where: {
                familyId:
                  currentSession
                    .familyId,

                revokedAt: null,
              },

              data: {
                revokedAt: now,

                revokedReason:
                  SESSION_REVOCATION_REASON
                    .REUSE_DETECTED,
              },
            });

          return {
            kind: 'reused',
          };
        }

        if (
          currentSession.expiresAt
            .getTime() <=
          now.getTime()
        ) {
          await transaction
            .refreshSession
            .updateMany({
              where: {
                id:
                  currentSession.id,

                revokedAt: null,
              },

              data: {
                revokedAt: now,

                revokedReason:
                  SESSION_REVOCATION_REASON
                    .EXPIRED,
              },
            });

          return {
            kind: 'expired',
          };
        }

        if (
          currentSession.user.status !==
            UserStatus.ACTIVE ||
          currentSession.user.deletedAt
        ) {
          await transaction
            .refreshSession
            .updateMany({
              where: {
                familyId:
                  currentSession
                    .familyId,

                revokedAt: null,
              },

              data: {
                revokedAt: now,

                revokedReason:
                  SESSION_REVOCATION_REASON
                    .ACCOUNT_INACTIVE,
              },
            });

          return {
            kind: 'inactive',
          };
        }

        const replacementMaterial =
          createSessionMaterial(
            currentSession.familyId as any,
          );

        await transaction
          .refreshSession
          .create({
            data: createSessionData(
              currentSession.userId,
              replacementMaterial,
              metadata,
            ),
          });

        const claimedSession =
          await transaction
            .refreshSession
            .updateMany({
              where: {
                id:
                  currentSession.id,

                revokedAt: null,

                expiresAt: {
                  gt: now,
                },
              },

              data: {
                lastUsedAt: now,
                revokedAt: now,

                revokedReason:
                  SESSION_REVOCATION_REASON
                    .ROTATED,

                replacedBySessionId:
                  replacementMaterial.id,
              },
            });

        if (
          claimedSession.count !== 1
        ) {
          await transaction
            .refreshSession
            .delete({
              where: {
                id:
                  replacementMaterial.id,
              },
            });

          await transaction
            .refreshSession
            .updateMany({
              where: {
                familyId:
                  currentSession
                    .familyId,

                revokedAt: null,
              },

              data: {
                revokedAt: now,

                revokedReason:
                  SESSION_REVOCATION_REASON
                    .REUSE_DETECTED,
              },
            });

          return {
            kind: 'reused',
          };
        }

        return {
          kind: 'success',

          session: {
            sessionId:
              replacementMaterial.id,

            familyId:
              replacementMaterial
                .familyId,

            refreshToken:
              replacementMaterial
                .refreshToken,

            expiresAt:
              replacementMaterial
                .expiresAt,

            user:
              currentSession.user,
          },
        };
      },
    );

  switch (result.kind) {
    case 'success':
      return result.session;

    case 'reused':
      throw new AppError(
        401,
        'Refresh-token reuse was detected. The session family was revoked.',
        'REFRESH_TOKEN_REUSE_DETECTED',
      );

    case 'expired':
      throw new AppError(
        401,
        'The refresh token has expired',
        'REFRESH_TOKEN_EXPIRED',
      );

    case 'inactive':
      throw new AppError(
        403,
        'This account is not active',
        'ACCOUNT_INACTIVE',
      );

    default:
      throw new AppError(
        401,
        'The refresh token is invalid',
        'INVALID_REFRESH_TOKEN',
      );
  }
}

export async function revokeRefreshSession(
  rawRefreshToken: string,
): Promise<void> {
  const parsedToken =
    parseRefreshTokenValue(
      rawRefreshToken,
    );

  if (!parsedToken) {
    return;
  }

  const session =
    await prisma.refreshSession
      .findUnique({
        where: {
          id: parsedToken.sessionId,
        },

        select: {
          id: true,
          tokenHash: true,
          revokedAt: true,
        },
      });

  if (
    !session ||
    session.revokedAt ||
    !verifyOpaqueToken(
      parsedToken.secret,
      session.tokenHash,
    )
  ) {
    return;
  }

  await prisma.refreshSession.updateMany({
    where: {
      id: session.id,
      revokedAt: null,
    },

    data: {
      revokedAt: new Date(),

      revokedReason:
        SESSION_REVOCATION_REASON
          .LOGOUT,
    },
  });
}

export async function listUserSessions(
  userId: string,
  currentSessionId: string,
): Promise<UserSessionResponse[]> {
  const sessions =
    await prisma.refreshSession
      .findMany({
        where: {
          userId,
          revokedAt: null,

          expiresAt: {
            gt: new Date(),
          },
        },

        select: {
          id: true,
          userAgent: true,
          ipAddress: true,
          createdAt: true,
          lastUsedAt: true,
          expiresAt: true,
        },

        orderBy: {
          createdAt: 'desc',
        },
      });

  return sessions.map(
    (session) => ({
      ...session,

      isCurrent:
        session.id ===
        currentSessionId,
    }),
  );
}

export async function revokeOwnedSession(
  userId: string,
  sessionId: string,
): Promise<{
  alreadyRevoked: boolean;
}> {
  const session =
    await prisma.refreshSession
      .findFirst({
        where: {
          id: sessionId,
          userId,
        },

        select: {
          id: true,
          revokedAt: true,
        },
      });

  if (!session) {
    throw new AppError(
      404,
      'The authentication session was not found',
      'SESSION_NOT_FOUND',
    );
  }

  if (session.revokedAt) {
    return {
      alreadyRevoked: true,
    };
  }

  const result =
    await prisma.refreshSession
      .updateMany({
        where: {
          id: session.id,
          userId,
          revokedAt: null,
        },

        data: {
          revokedAt: new Date(),

          revokedReason:
            SESSION_REVOCATION_REASON
              .LOGOUT,
        },
      });

  return {
    alreadyRevoked:
      result.count === 0,
  };
}

export async function revokeOtherUserSessions(
  userId: string,
  currentSessionId: string,
): Promise<number> {
  const result =
    await prisma.refreshSession
      .updateMany({
        where: {
          userId,

          id: {
            not: currentSessionId,
          },

          revokedAt: null,
        },

        data: {
          revokedAt: new Date(),

          revokedReason:
            SESSION_REVOCATION_REASON
              .LOGOUT_ALL,
        },
      });

  return result.count;
}

export async function revokeAllUserSessions(
  userId: string,
): Promise<number> {
  const result =
    await prisma.refreshSession
      .updateMany({
        where: {
          userId,
          revokedAt: null,
        },

        data: {
          revokedAt: new Date(),

          revokedReason:
            SESSION_REVOCATION_REASON
              .LOGOUT_ALL,
        },
      });

  return result.count;
}

export function getRefreshTokenCookieAge(): number {
  return (
    env.REFRESH_TOKEN_TTL_DAYS *
    24 *
    60 *
    60 *
    1000
  );
}