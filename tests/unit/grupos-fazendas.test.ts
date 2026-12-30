import { beforeEach, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({ auth: vi.fn(), buscarClientes: vi.fn(), gruposHabilitados: vi.fn() }))
vi.mock("@/lib/auth", () => ({ auth: mocks.auth }))
vi.mock("@/lib/permissoes", () => ({ filtroClientes: () => ({ empresaId: "empresa-1" }) }))
vi.mock("@/lib/prisma", () => ({ prisma: {
    cliente: { findMany: mocks.buscarClientes },
    evolutionGrupoCache: { findMany: mocks.gruposHabilitados },
} }))

import { GET } from "@/app/api/grupos/route"
import { GET as GET_PARCEIROS } from "@/app/api/grupos/parcerias/route"

beforeEach(() => {
    vi.resetAllMocks()
    mocks.auth.mockResolvedValue({ user: { role: "CONSULTOR", empresaId: "empresa-1" } })
    mocks.gruposHabilitados.mockResolvedValue([{ groupIdWhatsapp: "grupo-habilitado" }])
})

it("lista grupos habilitados para parceria mesmo sem vínculo com clientes", async () => {
    mocks.gruposHabilitados.mockResolvedValue([
        { id: "cache-1", groupIdWhatsapp: "wa-1", nomeGrupo: "Grupo habilitado" },
    ])
    const response = await GET_PARCEIROS()
    expect(await response.json()).toEqual([
        { id: "cache:cache-1", groupIdWhatsapp: "wa-1", nomeGrupo: "Grupo habilitado" },
    ])
    expect(mocks.gruposHabilitados).toHaveBeenCalledWith(expect.objectContaining({
        where: { visivelParaVinculo: true },
    }))
})

it("inclui cidade e UF das fazendas na lista usada online e no cache", async () => {
    const fazenda = { id: "fazenda-1", nome: "Santa Rita", cidade: { nome: "Salvador", estado: { uf: "BA" } } }
    mocks.buscarClientes.mockResolvedValue([{ id: "cliente-1", fazendas: [{ fazenda }], grupos: [] }])

    const response = await GET()
    expect(await response.json()).toEqual([{ id: "cliente-1", fazendas: [fazenda], grupos: [] }])
    expect(mocks.buscarClientes).toHaveBeenCalledWith(expect.objectContaining({
        include: expect.objectContaining({
            grupos: expect.objectContaining({
                where: { grupo: { ativo: true, deletedAt: null, groupIdWhatsapp: { in: ["grupo-habilitado"] } } },
            }),
            fazendas: expect.objectContaining({
                include: { fazenda: { include: { cidade: { select: { nome: true, estado: { select: { uf: true } } } } } } },
            }),
        }),
    }))
})
