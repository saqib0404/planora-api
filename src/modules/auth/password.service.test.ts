import {
    describe,
    expect,
    it,
} from 'vitest';

import {
    hashPassword,
    verifyPassword,
} from './password.service.js';

describe('password service', () => {
    it('hashes and verifies a valid password', async () => {
        const password =
            'A-secure-test-password-2026';

        const hash = await hashPassword(
            password,
        );

        expect(hash).not.toBe(password);
        expect(hash.startsWith('$argon2id$')).toBe(
            true,
        );

        await expect(
            verifyPassword(hash, password),
        ).resolves.toBe(true);
    });

    it('rejects an incorrect password', async () => {
        const hash = await hashPassword(
            'Correct-password-2026',
        );

        await expect(
            verifyPassword(
                hash,
                'Incorrect-password-2026',
            ),
        ).resolves.toBe(false);
    });
});