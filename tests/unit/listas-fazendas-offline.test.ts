// @vitest-environment jsdom
import { cleanup, renderHook, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
    listar: vi.fn(),
    remover: vi.fn(),
    lerListas: vi.fn(),
    salvarListas: vi.fn(),
}))
vi.mock("@/lib/offline/fazendasDb", () => ({
    listarFazendasLocais: mocks.listar,
    removerFazendaLocal: mocks.remover,
}))
vi.mock("@/lib/offline/listasDb", () => ({
    lerListas: mocks.lerListas,
    salvarListas: mocks.salvarListas,
}))
import { useListas } from "@/app/(dashboard)/consulta/_hooks/useListas"

const fazenda = {
    id: "local-1", nome: "Fazenda local", clienteId: "cliente-1",
    cidadeId: "cidade-1", cidade: { nome: "Salvador", estado: { uf: "BA" } },
    offlineUserId: "usuario-1", sincronizada: false,
}
const cliente = { id: "cliente-1", nomeProdutor: "Cliente", fazendas: [], grupos: [] }

beforeEach(() => {
    vi.resetAllMocks()
    mocks.listar.mockResolvedValue([fazenda, { ...fazenda, id: "outra", offlineUserId: "usuario-2" }])
    mocks.remover.mockResolvedValue(undefined)
    mocks.salvarListas.mockResolvedValue(undefined)
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe("listas com fazendas locais", () => {
    it("restaura fazenda pendente após reabrir usando o cache do usuário", async () => {
        mocks.lerListas.mockResolvedValue({ clientes: [cliente], frigorificos: [], categorias: [], gruposParceria: [], salvoEm: "2026-01-01", gruposVerificados: true })
        vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("Sem conexão")))
        const { result, unmount } = renderHook(() => useListas("usuario-1"))
        await waitFor(() => expect(result.current.clientes[0]?.fazendas).toEqual([
            { id: "local-1", nome: "Fazenda local", cidade: fazenda.cidade, pendente: true },
        ]))
        unmount()
        const reaberto = renderHook(() => useListas("usuario-1"))
        await waitFor(() => expect(reaberto.result.current.clientes[0]?.fazendas[0]?.id).toBe("local-1"))
        expect(reaberto.result.current.status).toBe("cache")
        expect(mocks.remover).not.toHaveBeenCalled()
    })

    it("só remove a cópia local após sincronizar e salvar a lista atualizada", async () => {
        mocks.listar.mockResolvedValue([{ ...fazenda, sincronizada: true }])
        const remoto = { ...cliente, fazendas: [{ id: fazenda.id, nome: fazenda.nome }] }
        vi.stubGlobal("fetch", vi.fn(async (url: string) => ({
            ok: true, json: async () => url === "/api/grupos" ? [remoto] : [],
        })))
        const { result } = renderHook(() => useListas("usuario-1"))
        await waitFor(() => expect(mocks.remover).toHaveBeenCalledWith(fazenda.id))
        expect(mocks.salvarListas).toHaveBeenCalled()
        expect(result.current.clientes[0].fazendas).toEqual(remoto.fazendas)
    })

    it("não oferece grupos de uma cópia antiga que não verificou habilitação", async () => {
        mocks.lerListas.mockResolvedValue({
            clientes: [{ ...cliente, grupos: [{ id: "grupo-antigo" }] }],
            frigorificos: [], categorias: [], salvoEm: "2026-01-01", gruposVerificados: false,
        })
        vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("Sem conexão")))
        const { result } = renderHook(() => useListas("usuario-1"))
        await waitFor(() => expect(result.current.status).toBe("cache_desatualizado"))
        expect(result.current.clientes[0].grupos).toEqual([])
        expect(result.current.clientes[0].fazendas[0].id).toBe("local-1")
    })

    it("preserva grupos vinculados do cache anterior e avisa que a lista está incompleta", async () => {
        const grupo = { id: "grupo-antigo", nomeGrupo: "Grupo", groupIdWhatsapp: "whatsapp-1" }
        mocks.lerListas.mockResolvedValue({
            clientes: [{ ...cliente, grupos: [grupo] }], gruposParceria: null,
            frigorificos: [], categorias: [], salvoEm: "2026-01-01", gruposVerificados: true,
        })
        vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("Sem conexão")))
        const { result } = renderHook(() => useListas("usuario-1"))
        await waitFor(() => expect(result.current.status).toBe("cache_parcial"))
        expect(result.current.gruposParceria).toEqual([grupo])
    })
})
