import type {
    UserRole,
    UserStatus,
} from '../../generated/prisma/client.js';

export interface SessionMetadata {
    ipAddress?: string;
    userAgent?: string;
}

export interface AuthContext {
  userId: string;
  sessionId: string;
  role: UserRole;
  emailVerified: boolean;
}

export interface AccessTokenClaims {
    userId: string;
    sessionId: string;
    role: UserRole;
    tokenUse: 'access';
}

export interface AuthUserResponse {
    id: string;
    email: string;
    role: UserRole;
    status: UserStatus;
    emailVerified: boolean;
    createdAt: Date;

    profile: {
        username: string;
        displayName: string;
        avatarUrl: string | null;
        city: string | null;
        countryCode: string | null;
    } | null;
}

export interface AuthenticationResult {
    accessToken: string;
    accessTokenExpiresIn: number;
    refreshToken: string;
    verificationEmailSent?: boolean;
    user: AuthUserResponse;
}