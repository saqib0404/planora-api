export function createSlug(
    value: string,
    maximumLength = 170,
): string {
    const slug = value
        .normalize('NFKD')
        .replace(
            /[\u0300-\u036f]/g,
            '',
        )
        .toLowerCase()
        .trim()
        .replace(
            /[^a-z0-9]+/g,
            '-',
        )
        .replace(
            /^-+|-+$/g,
            '',
        )
        .slice(0, maximumLength)
        .replace(
            /-+$/g,
            '',
        );

    return slug || 'item';
}