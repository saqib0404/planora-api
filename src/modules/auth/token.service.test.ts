import {
    randomUUID,
} from 'node:crypto';

import {
    describe,
    expect,
    it,
} from 'vitest';

import {
    UserRole,
} from '../../generated/prisma/client.js';
import {
    createRefreshTokenValue,
    generateOpaqueToken,
    hashOpaqueToken,
    parseRefreshTokenValue,
    secureTokenEquals,
    signAccessToken,
    verifyAccessToken,
    verifyOpaqueToken,
} from './token.service.js';

describe('token service', () => {

    it('verifies a raw opaque token against its stored hash', () => {
        const token = generateOpaqueToken();
        const tokenHash = hashOpaqueToken(token);

        expect(
            verifyOpaqueToken(
                token,
                tokenHash,
            ),
        ).toBe(true);

        expect(
            verifyOpaqueToken(
                generateOpaqueToken(),
                tokenHash,
            ),
        ).toBe(false);
    });

    it('signs and verifies an access token', async () => {
        const userId = randomUUID();
        const sessionId = randomUUID();

        const token = await signAccessToken({
            userId,
            sessionId,
            role: UserRole.USER,
        });

        const claims =
            await verifyAccessToken(token);

        expect(claims).toEqual({
            userId,
            sessionId,
            role: UserRole.USER,
            tokenUse: 'access',
        });
    });

    it('creates and parses an opaque refresh token', () => {
        const sessionId = randomUUID();
        const secret = generateOpaqueToken();

        const refreshToken =
            createRefreshTokenValue(
                sessionId,
                secret,
            );

        expect(
            parseRefreshTokenValue(
                refreshToken,
            ),
        ).toEqual({
            sessionId,
            secret,
        });
    });

    it('compares opaque tokens securely', () => {
        const token = generateOpaqueToken();

        expect(
            secureTokenEquals(token, token),
        ).toBe(true);

        expect(
            secureTokenEquals(
                token,
                generateOpaqueToken(),
            ),
        ).toBe(false);
    });

    it('creates deterministic hashes for token storage', () => {
        const token = generateOpaqueToken();

        expect(hashOpaqueToken(token)).toBe(
            hashOpaqueToken(token),
        );

        expect(hashOpaqueToken(token)).toHaveLength(
            64,
        );
    });
});