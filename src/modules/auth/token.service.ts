import {
    createHash,
    randomBytes,
    randomUUID,
    timingSafeEqual,
} from 'node:crypto';

import {
    jwtVerify,
    SignJWT,
} from 'jose';
import { z } from 'zod';

import { env } from '../../config/env.js';
import { UserRole } from '../../generated/prisma/client.js';
import { AppError } from '../../common/errors/app-error.js';
import {
    ACCESS_TOKEN_ALGORITHM,
    REFRESH_TOKEN_SECRET_BYTES,
} from './auth.constants.js';
import type {
    AccessTokenClaims,
} from './auth.types.js';

const accessTokenSecret = new TextEncoder().encode(
    env.JWT_ACCESS_SECRET,
);

const accessTokenPayloadSchema = z.object({
    sub: z.string().uuid(),
    sid: z.string().uuid(),
    role: z.nativeEnum(UserRole),
    tokenUse: z.literal('access'),
});

export async function signAccessToken(input: {
    userId: string;
    sessionId: string;
    role: UserRole;
}): Promise<string> {
    const issuedAt = Math.floor(Date.now() / 1000);

    return new SignJWT({
        sid: input.sessionId,
        role: input.role,
        tokenUse: 'access',
    })
        .setProtectedHeader({
            alg: ACCESS_TOKEN_ALGORITHM,
            typ: 'JWT',
        })
        .setSubject(input.userId)
        .setIssuer(env.JWT_ISSUER)
        .setAudience(env.JWT_AUDIENCE)
        .setJti(randomUUID())
        .setIssuedAt(issuedAt)
        .setExpirationTime(
            issuedAt + env.JWT_ACCESS_TTL_SECONDS,
        )
        .sign(accessTokenSecret);
}

export async function verifyAccessToken(
    token: string,
): Promise<AccessTokenClaims> {
    try {
        const { payload } = await jwtVerify(
            token,
            accessTokenSecret,
            {
                issuer: env.JWT_ISSUER,
                audience: env.JWT_AUDIENCE,
                algorithms: [ACCESS_TOKEN_ALGORITHM],
            },
        );

        const result = accessTokenPayloadSchema.parse(
            payload,
        );

        return {
            userId: result.sub,
            sessionId: result.sid,
            role: result.role,
            tokenUse: result.tokenUse,
        };
    } catch {
        throw new AppError(
            401,
            'The access token is invalid or expired',
            'INVALID_ACCESS_TOKEN',
        );
    }
}

export function generateOpaqueToken(
    byteLength = REFRESH_TOKEN_SECRET_BYTES,
): string {
    return randomBytes(byteLength).toString('base64url');
}

export function hashOpaqueToken(
    token: string,
): string {
    return createHash('sha256')
        .update(token)
        .digest('hex');
}

export function secureTokenEquals(
    firstToken: string,
    secondToken: string,
): boolean {
    const firstDigest = Buffer.from(
        hashOpaqueToken(firstToken),
        'hex',
    );

    const secondDigest = Buffer.from(
        hashOpaqueToken(secondToken),
        'hex',
    );

    return timingSafeEqual(
        firstDigest,
        secondDigest,
    );
}

export interface ParsedRefreshToken {
    sessionId: string;
    secret: string;
}

export function createRefreshTokenValue(
    sessionId: string,
    secret: string,
): string {
    return `${sessionId}.${secret}`;
}

export function parseRefreshTokenValue(
    refreshToken: string,
): ParsedRefreshToken | null {
    const separatorIndex = refreshToken.indexOf('.');

    if (separatorIndex <= 0) {
        return null;
    }

    const sessionId = refreshToken.slice(
        0,
        separatorIndex,
    );

    const secret = refreshToken.slice(
        separatorIndex + 1,
    );

    const uuidResult = z
        .string()
        .uuid()
        .safeParse(sessionId);

    if (
        !uuidResult.success ||
        secret.length < 32
    ) {
        return null;
    }

    return {
        sessionId,
        secret,
    };
}