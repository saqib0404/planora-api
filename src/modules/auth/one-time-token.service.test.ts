import {
    describe,
    expect,
    it,
} from 'vitest';

import {
    createOneTimeToken,
    parseOneTimeToken,
    verifyOneTimeTokenSecret,
} from './one-time-token.service.js';

describe('one-time token service', () => {
    it('creates a parseable one-time token', () => {
        const material =
            createOneTimeToken(60_000);

        const parsed = parseOneTimeToken(
            material.token,
        );

        expect(parsed).not.toBeNull();
        expect(parsed?.id).toBe(material.id);
    });

    it('verifies the token secret against its stored hash', () => {
        const material =
            createOneTimeToken(60_000);

        const parsed = parseOneTimeToken(
            material.token,
        );

        expect(parsed).not.toBeNull();

        expect(
            verifyOneTimeTokenSecret(
                parsed?.secret ?? '',
                material.tokenHash,
            ),
        ).toBe(true);
    });

    it('rejects a different token secret', () => {
        const first =
            createOneTimeToken(60_000);

        const second =
            createOneTimeToken(60_000);

        const parsedSecond =
            parseOneTimeToken(
                second.token,
            );

        expect(
            verifyOneTimeTokenSecret(
                parsedSecond?.secret ?? '',
                first.tokenHash,
            ),
        ).toBe(false);
    });
});