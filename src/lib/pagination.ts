export const DEFAULT_PAGE_SIZE = 10
export const MAX_PAGE_SIZE = 100

export interface PaginationParams {
    requested: boolean
    valid: boolean
    limit: number
    offset: number
}

export function parsePaginationParams(searchParams: URLSearchParams): PaginationParams {
    const requested = searchParams.has("limit") || searchParams.has("offset")
    const limit = Number(searchParams.get("limit") ?? DEFAULT_PAGE_SIZE)
    const offset = Number(searchParams.get("offset") ?? "0")

    return {
        requested,
        valid: Number.isSafeInteger(limit) && limit >= 1 && limit <= MAX_PAGE_SIZE
            && Number.isSafeInteger(offset) && offset >= 0,
        limit,
        offset,
    }
}

export function toPaginatedResponse<T>(items: T[], limit: number) {
    return {
        data: items.slice(0, limit),
        hasMore: items.length > limit,
    }
}
