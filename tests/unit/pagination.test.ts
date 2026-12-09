import { describe, expect, it } from "vitest"
import { parsePaginationParams, toPaginatedResponse } from "@/lib/pagination"

describe("pagination", () => {
    it("uses default pagination values without requiring pagination", () => {
        expect(parsePaginationParams(new URLSearchParams())).toEqual({
            requested: false,
            valid: true,
            limit: 10,
            offset: 0,
        })
    })

    it("validates requested limits and offsets", () => {
        expect(parsePaginationParams(new URLSearchParams("limit=25&offset=50"))).toMatchObject({
            requested: true,
            valid: true,
            limit: 25,
            offset: 50,
        })
        expect(parsePaginationParams(new URLSearchParams("limit=101"))).toMatchObject({
            requested: true,
            valid: false,
        })
        expect(parsePaginationParams(new URLSearchParams("offset=-1"))).toMatchObject({
            requested: true,
            valid: false,
        })
    })

    it("returns only the requested page and indicates whether more records exist", () => {
        expect(toPaginatedResponse(["a", "b", "c"], 2)).toEqual({
            data: ["a", "b"],
            hasMore: true,
        })
        expect(toPaginatedResponse(["a", "b"], 2)).toEqual({
            data: ["a", "b"],
            hasMore: false,
        })
    })
})
