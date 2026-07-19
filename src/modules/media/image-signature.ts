export type SupportedAvatarMime =
    | 'image/jpeg'
    | 'image/png'
    | 'image/webp';

function matchesBytes(
    buffer: Buffer,
    expected: number[],
    offset = 0,
): boolean {
    if (
        buffer.length <
        offset + expected.length
    ) {
        return false;
    }

    return expected.every(
        (byte, index) =>
            buffer[offset + index] ===
            byte,
    );
}

export function detectAvatarMimeType(
    buffer: Buffer,
): SupportedAvatarMime | null {
    if (
        matchesBytes(
            buffer,
            [0xff, 0xd8, 0xff],
        )
    ) {
        return 'image/jpeg';
    }

    if (
        matchesBytes(
            buffer,
            [
                0x89,
                0x50,
                0x4e,
                0x47,
                0x0d,
                0x0a,
                0x1a,
                0x0a,
            ],
        )
    ) {
        return 'image/png';
    }

    const isRiff =
        buffer
            .subarray(0, 4)
            .toString('ascii') ===
        'RIFF';

    const isWebp =
        buffer
            .subarray(8, 12)
            .toString('ascii') ===
        'WEBP';

    if (isRiff && isWebp) {
        return 'image/webp';
    }

    return null;
}