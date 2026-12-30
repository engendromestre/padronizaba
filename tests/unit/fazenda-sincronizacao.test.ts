import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
    auth: vi.fn(),
    cliente: vi.fn(),
    cidade: vi.fn(),
    fazenda: vi.fn(),
    criar: vi.fn(),
    auditoria: vi.fn(),
}))

vi.mock("@/lib/auth", () => ({ auth: mocks.auth }))
vi.mock("@/lib/prisma", () => ({
    prisma: {
        cliente: { findFirst: mocks.cliente },
        cidade: { findUnique: mocks.cidade },
        fazenda: { findUnique: mocks.fazenda, create: mocks.criar },
    },
}))
vi.mock("@/lib/auditoria", () => ({ registrarAuditoria: mocks.auditoria }))
vi.mock("next/headers", () => ({ headers: async () => new Headers() }))

import { POST } from "@/app/api/fazendas/sincronizar/route"

const fazenda = {
    id: "c104c067-c35f-41a6-a526-73953d43742d",
    nome: "Fazenda Nova",
    clienteId: "cliente-1",
    cidadeId: null,
    offlineUserId: "usuario-1",
}

function request(dados: object = fazenda) {
    return new Request("http://localhost/api/fazendas/sincronizar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(dados),
    })
}

beforeEach(() => {
    vi.resetAllMocks()
    mocks.auth.mockResolvedValue({ user: { id: "usuario-1", role: "CONSULTOR", empresaId: "empresa-1" } })
    mocks.cliente.mockResolvedValue({ id: "cliente-1" })
    mocks.fazenda.mockResolvedValue(null)
    mocks.criar.mockResolvedValue({})
})

describe("sincronização de fazenda", () => {
    it("cria e vincula a fazenda do consultor na empresa dele", async () => {
        const response = await POST(request())
        expect(response.status).toBe(201)
        expect(mocks.cliente).toHaveBeenCalledWith(expect.objectContaining({
            where: expect.objectContaining({ empresaId: "empresa-1", id: "cliente-1" }),
        }))
        expect(mocks.criar).toHaveBeenCalledWith({
            data: {
                id: fazenda.id, nome: fazenda.nome, cidadeId: null,
                clientes: { create: { clienteId: fazenda.clienteId } },
            },
        })
    })

    it("confirma uma repetição idêntica sem criar outra fazenda", async () => {
        mocks.fazenda.mockResolvedValue({
            id: fazenda.id, nome: fazenda.nome, cidadeId: null,
            deletedAt: null, clientes: [{ clienteId: fazenda.clienteId }],
        })
        expect((await POST(request())).status).toBe(200)
        expect(mocks.criar).not.toHaveBeenCalled()
    })

    it("recusa conflito de identificador e pendência de outro usuário", async () => {
        mocks.fazenda.mockResolvedValue({
            id: fazenda.id, nome: "Outra fazenda", cidadeId: null,
            deletedAt: null, clientes: [{ clienteId: fazenda.clienteId }],
        })
        expect((await POST(request())).status).toBe(409)
        expect((await POST(request({ ...fazenda, offlineUserId: "outro" }))).status).toBe(403)
        expect(mocks.criar).not.toHaveBeenCalled()
    })

    it("recusa cliente de outra empresa e perfis sem permissão", async () => {
        mocks.cliente.mockResolvedValue(null)
        expect((await POST(request())).status).toBe(404)
        mocks.auth.mockResolvedValue({ user: { id: "usuario-1", role: "CLIENTE", empresaId: "empresa-1" } })
        expect((await POST(request())).status).toBe(403)
        expect(mocks.criar).not.toHaveBeenCalled()
    })
})
