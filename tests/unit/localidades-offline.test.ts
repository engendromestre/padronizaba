// @vitest-environment jsdom
import { cleanup, renderHook, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({ ler: vi.fn(), salvar: vi.fn() }))
vi.mock("@/lib/offline/localidadesDb", async (importOriginal) => ({
    ...await importOriginal<typeof import("@/lib/offline/localidadesDb")>(),
    lerLocalidades: mocks.ler,
    salvarLocalidades: mocks.salvar,
}))
import { useLocalidades } from "@/app/(dashboard)/consulta/_hooks/useLocalidades"

const localidades = [{ id: "ba", nome: "Bahia", uf: "BA", cidades: [{ id: "ssa", nome: "Salvador" }] }]
beforeEach(() => { vi.resetAllMocks(); mocks.ler.mockResolvedValue(localidades) })
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

it("usa estados e cidades salvos quando está sem rede", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("Sem conexão")))
    const { result } = renderHook(() => useLocalidades())
    await waitFor(() => expect(result.current.localidades).toEqual(localidades))
    await waitFor(() => expect(result.current.aviso).toContain("salvas neste aparelho"))
    expect(mocks.salvar).not.toHaveBeenCalled()
})

it("atualiza a cópia offline quando há conexão", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => localidades }))
    mocks.salvar.mockResolvedValue("atual")
    renderHook(() => useLocalidades())
    await waitFor(() => expect(mocks.salvar).toHaveBeenCalledWith(localidades))
})
