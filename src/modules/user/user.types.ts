import type {
    AuditRequestContext,
} from '../../common/http/request-context.js';

export type UserAuditContext =
    AuditRequestContext;

export interface PaginationMetadata {
    page: number;
    limit: number;
    totalItems: number;
    totalPages: number;
    hasNextPage: boolean;
    hasPreviousPage: boolean;
}