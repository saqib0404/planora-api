import {
    Prisma,
    UserStatus,
} from '../../generated/prisma/client.js';

import { AppError } from '../../common/errors/app-error.js';
import { env } from '../../config/env.js';
import { prisma } from '../../lib/prisma.js';
import {
    authUserSelect,
    checkIdentityAvailability,
    findAuthUserById,
    findCredentialUserByEmail,
    type AuthUserRecord,
} from './auth.repository.js';
import type {
    AuthenticationResult,
    AuthUserResponse,
    SessionMetadata,
} from './auth.types.js';
import type {
    LoginInput,
    RegisterInput,
} from './auth.validation.js';
import {
    hashPassword,
    verifyPassword,
} from './password.service.js';
import {
    createRefreshSession,
    revokeAllUserSessions,
    revokeRefreshSession,
    rotateRefreshSession,
} from './session.service.js';
import {
    signAccessToken,
} from './token.service.js';
import { deliverEmailVerification, replaceEmailVerificationToken } from './email-verification.service.js';

function toAuthUserResponse(
    user: AuthUserRecord,
): AuthUserResponse {
    return {
        id: user.id,
        email: user.email,
        role: user.role,
        status: user.status,
        emailVerified:
            user.emailVerifiedAt !== null,
        createdAt: user.createdAt,
        profile: user.profile,
    };
}

async function createAuthenticationResult(
    user: AuthUserRecord,
    session: {
        sessionId: string;
        refreshToken: string;
    },
): Promise<AuthenticationResult> {
    const accessToken = await signAccessToken({
        userId: user.id,
        sessionId: session.sessionId,
        role: user.role,
    });

    return {
        accessToken,
        accessTokenExpiresIn:
            env.JWT_ACCESS_TTL_SECONDS,
        refreshToken: session.refreshToken,
        user: toAuthUserResponse(user),
    };
}

export async function registerUser(
  input: RegisterInput,
  metadata: SessionMetadata,
): Promise<AuthenticationResult> {
  const availability =
    await checkIdentityAvailability(
      input.email,
      input.username,
    );

  if (availability.emailTaken) {
    throw new AppError(
      409,
      'An account already exists with this email address',
      'EMAIL_ALREADY_REGISTERED',
    );
  }

  if (availability.usernameTaken) {
    throw new AppError(
      409,
      'This username is already in use',
      'USERNAME_ALREADY_TAKEN',
    );
  }

  const passwordHash =
    await hashPassword(input.password);

  try {
    const result = await prisma.$transaction(
      async (transaction) => {
        const user =
          await transaction.user.create({
            data: {
              email: input.email,
              passwordHash,

              profile: {
                create: {
                  username: input.username,

                  displayName:
                    input.displayName,

                  timezone:
                    input.timezone,
                },
              },

              notificationPreference: {
                create: {},
              },
            },

            select: authUserSelect,
          });

        const session =
          await createRefreshSession(
            transaction,
            user.id,
            metadata,
          );

        const verificationToken =
          await replaceEmailVerificationToken(
            transaction,
            user.id,
          );

        return {
          user,
          session,
          verificationToken,
        };
      },
    );

    const authenticationResult =
      await createAuthenticationResult(
        result.user,
        result.session,
      );

    const verificationEmailSent =
      await deliverEmailVerification({
        userId: result.user.id,
        email: result.user.email,

        displayName:
          result.user.profile
            ?.displayName ??
          'Planora user',

        token:
          result.verificationToken,
      });

    return {
      ...authenticationResult,
      verificationEmailSent,
    };
  } catch (error) {
    if (
      error instanceof
        Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      throw new AppError(
        409,
        'The email address or username is already registered',
        'IDENTITY_ALREADY_REGISTERED',
      );
    }

    throw error;
  }
}

export async function loginUser(
    input: LoginInput,
    metadata: SessionMetadata,
): Promise<AuthenticationResult> {
    const credentialUser =
        await findCredentialUserByEmail(
            input.email,
        );

    if (
        !credentialUser ||
        !credentialUser.passwordHash
    ) {
        await hashPassword(input.password);

        throw new AppError(
            401,
            'The email address or password is incorrect',
            'INVALID_CREDENTIALS',
        );
    }

    const passwordMatches =
        await verifyPassword(
            credentialUser.passwordHash,
            input.password,
        );

    if (!passwordMatches) {
        throw new AppError(
            401,
            'The email address or password is incorrect',
            'INVALID_CREDENTIALS',
        );
    }

    if (
        credentialUser.status !==
        UserStatus.ACTIVE
    ) {
        throw new AppError(
            403,
            'This account is not active',
            'ACCOUNT_INACTIVE',
        );
    }

    const result = await prisma.$transaction(
        async (transaction) => {
            const user =
                await transaction.user.update({
                    where: {
                        id: credentialUser.id,
                    },

                    data: {
                        lastLoginAt: new Date(),
                    },

                    select: authUserSelect,
                });

            const session =
                await createRefreshSession(
                    transaction,
                    user.id,
                    metadata,
                );

            return {
                user,
                session,
            };
        },
    );

    return createAuthenticationResult(
        result.user,
        result.session,
    );
}

export async function refreshAuthentication(
    refreshToken: string,
    metadata: SessionMetadata,
): Promise<AuthenticationResult> {
    const session =
        await rotateRefreshSession(
            refreshToken,
            metadata,
        );

    return createAuthenticationResult(
        session.user,
        session,
    );
}

export async function logoutUser(
    refreshToken: string,
): Promise<void> {
    await revokeRefreshSession(refreshToken);
}

export async function logoutUserEverywhere(
    userId: string,
): Promise<number> {
    return revokeAllUserSessions(userId);
}

export async function getCurrentUser(
    userId: string,
): Promise<AuthUserResponse> {
    const user = await findAuthUserById(userId);

    if (!user) {
        throw new AppError(
            404,
            'The authenticated user no longer exists',
            'USER_NOT_FOUND',
        );
    }

    return toAuthUserResponse(user);
}