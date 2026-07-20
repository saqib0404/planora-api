export interface PaginationMetadata {
    page: number;
    limit: number;
    totalItems: number;
    totalPages: number;
    hasNextPage: boolean;
    hasPreviousPage: boolean;
}

export function createPaginationMetadata(
    page: number,
    limit: number,
    totalItems: number,
): PaginationMetadata {
    const totalPages = Math.ceil(
        totalItems / limit,
    );

    return {
        page,
        limit,
        totalItems,
        totalPages,

        hasNextPage:
            page < totalPages,

        hasPreviousPage:
            page > 1 && totalPages > 0,
    };
}