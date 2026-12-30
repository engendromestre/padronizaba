import { readFileSync } from "node:fs"
import { createContext, runInContext } from "node:vm"
import { describe, expect, it, vi } from "vitest"

function worker() {
    const calls: string[] = []
    const fazenda = { id: "fazenda-1", offlineUserId: "usuario-1", sincronizada: false }
    const consulta = { id: "consulta-1", fazendaId: fazenda.id }
    const context = createContext({
        self: { addEventListener: vi.fn(), clients: { matchAll: async () => [] } },
        console,
        fetch: vi.fn(async (url: string) => {
            calls.push(url)
            return { ok: true, json: async () => ({}) }
        }),
    })
    runInContext(readFileSync("public/sw.js", "utf8"), context)
    context.lerFazendasLocais = async () => [fazenda]
    context.lerConsultasPendentes = async () => [consulta]
    context.buscarFazendaLocal = async () => fazenda
    context.marcarFazendaSincronizada = async () => { fazenda.sincronizada = true }
    context.registrarErroFazenda = vi.fn()
    context.registrarErroConsulta = vi.fn()
    context.removerConsultaPendente = vi.fn()
    return { context, calls, fazenda }
}

describe("fila de fazendas do service worker", () => {
    it("sincroniza a fazenda antes de enviar a consulta", async () => {
        const { context, calls } = worker()
        await context.sincronizarConsultas()
        expect(calls).toEqual(["/api/fazendas/sincronizar", "/api/consultas"])
        expect(context.removerConsultaPendente).toHaveBeenCalledWith("consulta-1")
    })

    it("mantém a consulta pendente se a fazenda for recusada", async () => {
        const { context, calls } = worker()
        context.fetch = vi.fn(async (url: string) => {
            calls.push(url)
            return { ok: false, status: 403 }
        })
        await context.sincronizarConsultas()
        expect(calls).not.toContain("/api/consultas")
        expect(context.removerConsultaPendente).not.toHaveBeenCalled()
        expect(context.registrarErroFazenda).toHaveBeenCalledWith(
            "fazenda-1", expect.stringContaining("Sessão ou permissão inválida")
        )
    })

    it("mantém as pendências e sinaliza falhas de rede para nova tentativa", async () => {
        const { context } = worker()
        context.fetch = vi.fn().mockRejectedValue(new Error("Sem conexão"))
        await expect(context.sincronizarConsultas()).rejects.toThrow("Ainda há pendências")
        expect(context.removerConsultaPendente).not.toHaveBeenCalled()
    })

    it("registra falhas do abate e mantém o item para nova tentativa", async () => {
        const { context, fazenda } = worker()
        fazenda.sincronizada = true
        context.fetch = vi.fn(async () => ({ ok: false, status: 401 }))
        await context.sincronizarConsultas()
        expect(context.registrarErroConsulta).toHaveBeenCalledWith(
            "consulta-1", expect.stringContaining("Sessão expirada")
        )
        expect(context.removerConsultaPendente).not.toHaveBeenCalled()
    })

    it("informa quando um grupo do abate deixou de estar habilitado", async () => {
        const { context, fazenda } = worker()
        fazenda.sincronizada = true
        context.fetch = vi.fn(async () => ({ ok: false, status: 422 }))
        await context.sincronizarConsultas()
        expect(context.registrarErroConsulta).toHaveBeenCalledWith(
            "consulta-1", expect.stringContaining("grupos do abate não estão habilitados")
        )
        expect(context.removerConsultaPendente).not.toHaveBeenCalled()
    })

    it("pede nova tentativa quando não consegue remover um abate já enviado", async () => {
        const { context } = worker()
        context.removerConsultaPendente.mockRejectedValue(new Error("Erro local"))
        await expect(context.sincronizarConsultas()).rejects.toThrow("Ainda há pendências")
        expect(context.registrarErroConsulta).toHaveBeenCalledWith(
            "consulta-1", expect.stringContaining("Registro enviado")
        )
    })
})
