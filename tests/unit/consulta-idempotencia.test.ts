import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
    auth: vi.fn(),
    buscar: vi.fn(),
    criar: vi.fn(),
    vinculo: vi.fn(),
    grupos: vi.fn(),
    clientes: vi.fn(),
    habilitados: vi.fn(),
    criarGrupos: vi.fn(),
    ativarGrupos: vi.fn(),
    gruposResolvidos: vi.fn(),
    whatsappUpsert: vi.fn(),
    whatsappUpdate: vi.fn(),
}))
vi.mock("@/lib/auth", () => ({ auth: mocks.auth }))
vi.mock("@/lib/prisma", () => ({
    prisma: {
        consulta: { findUnique: mocks.buscar, create: mocks.criar },
        clienteFazenda: { findFirst: mocks.vinculo },
        cliente: { findMany: mocks.clientes },
        grupoWhatsapp: { findMany: mocks.grupos },
        evolutionGrupoCache: { findMany: mocks.habilitados },
        whatsAppLog: {
            upsert: mocks.whatsappUpsert,
            update: mocks.whatsappUpdate,
        },
        $transaction: (executar: (tx: {
            grupoWhatsapp: {
                createMany: typeof mocks.criarGrupos,
                updateMany: typeof mocks.ativarGrupos,
                findMany: typeof mocks.gruposResolvidos,
            },
            consulta: { create: typeof mocks.criar },
        }) => Promise<unknown>) => executar({
            grupoWhatsapp: {
                createMany: mocks.criarGrupos,
                updateMany: mocks.ativarGrupos,
                findMany: mocks.gruposResolvidos,
            },
            consulta: { create: mocks.criar },
        }),
    },
}))

import { POST } from "@/app/api/consultas/route"

const dados = {
    offlineId: "registro-unico",
    offlineUserId: "usuario-1",
    clienteId: "cliente-1",
    fazendaId: "fazenda-1",
    grupoWhatsappId: ["grupo-1"],
    frigorificoId: "frigorifico-1",
    categoriaAnimalId: "categoria-1",
    dataAbate: "2026-01-01",
    qtdAnimais: 1, sexoLote: "MACHO",
    pesoVivoKg: 500, pesoTotalLoteKg: 250, pesoCarcacaKg: 250,
    dentes0: 1, dentes2: 0, dentes4: 0, dentes6: 0, dentes8: 0,
    gordura1: 0, gordura2: 0, gordura3: 1, gordura4: 0, gordura5: 0,
    bezerrosP: 0, bezerrosM: 0, bezerrosG: 0,
}

function request(payload: object = dados) {
    return new Request("http://localhost/api/consultas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
    })
}

beforeEach(() => {
    vi.resetAllMocks()
    vi.stubEnv("N8N_WEBHOOK_URL", "")
    mocks.auth.mockResolvedValue({ user: { id: "usuario-1", empresaId: "empresa-1", role: "CONSULTOR" } })
    mocks.buscar.mockResolvedValue(null)
    mocks.vinculo.mockResolvedValue({ id: "vinculo-1" })
    mocks.clientes.mockResolvedValue([{ id: "cliente-1" }])
    mocks.grupos.mockResolvedValue([{ id: "grupo-1", groupIdWhatsapp: "whatsapp-1" }])
    mocks.habilitados.mockResolvedValue([{ id: "cache-1", groupIdWhatsapp: "whatsapp-1", nomeGrupo: "Grupo 1" }])
    mocks.gruposResolvidos.mockResolvedValue([{ id: "grupo-1" }])
    mocks.criar.mockResolvedValue({ id: "consulta-1" })
    mocks.whatsappUpsert.mockResolvedValue({ id: "log-1" })
    mocks.whatsappUpdate.mockResolvedValue({ id: "log-1" })
})
afterEach(() => vi.unstubAllEnvs())

describe("idempotência de registros de abate", () => {
    it("grava o identificador inicial e reconhece o reenvio após perda de resposta", async () => {
        const primeira = await POST(request())
        expect(primeira.status).toBe(201)
        expect(mocks.criar).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.objectContaining({ offlineId: dados.offlineId }),
        }))
        mocks.buscar.mockResolvedValue({ id: "consulta-1", consultorId: "usuario-1" })
        const repeticao = await POST(request())
        expect(repeticao.status).toBe(200)
        expect(await repeticao.json()).toEqual({ id: "consulta-1", jaExistia: true })
        expect(mocks.criar).toHaveBeenCalledTimes(1)
    })

    it("recupera o registro vencedor de uma criação concorrente", async () => {
        mocks.buscar.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: "consulta-1", consultorId: "usuario-1" })
        mocks.criar.mockRejectedValue({ code: "P2002" })
        const resposta = await POST(request())
        expect(resposta.status).toBe(200)
        expect(await resposta.json()).toEqual({ id: "consulta-1", jaExistia: true })
    })

    it("não confirma identificador pertencente a outro consultor", async () => {
        mocks.buscar.mockResolvedValue({ id: "consulta-1", consultorId: "outro" })
        expect((await POST(request())).status).toBe(409)
        expect(mocks.criar).not.toHaveBeenCalled()
    })

    it("registra somente os grupos escolhidos e habilitados", async () => {
        expect((await POST(request())).status).toBe(201)
        expect(mocks.grupos).toHaveBeenCalledWith(expect.objectContaining({
            where: expect.objectContaining({
                id: { in: ["grupo-1"] },
                ativo: true,
                deletedAt: null,
            }),
        }))
        expect(mocks.habilitados).toHaveBeenCalledWith({
            where: { visivelParaVinculo: true, OR: [{ id: { in: [] } }, { groupIdWhatsapp: { in: ["whatsapp-1"] } }] },
            select: { id: true, groupIdWhatsapp: true, nomeGrupo: true },
        })
        expect(mocks.criar).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.objectContaining({ gruposNotificados: { connect: [{ id: "grupo-1" }] } }),
        }))
    })

    it("recusa um grupo desabilitado ou inexistente", async () => {
        mocks.habilitados.mockResolvedValueOnce([])
        expect((await POST(request())).status).toBe(422)
        mocks.grupos.mockResolvedValueOnce([])
        mocks.habilitados.mockResolvedValueOnce([])
        expect((await POST(request())).status).toBe(422)
        expect(mocks.criar).not.toHaveBeenCalled()
    })

    it("registra grupo habilitado sem vínculo a partir da referência do cache", async () => {
        mocks.habilitados.mockResolvedValueOnce([{ id: "cache-2", groupIdWhatsapp: "wa-2", nomeGrupo: "Parceiro" }])
        mocks.gruposResolvidos.mockResolvedValueOnce([{ id: "grupo-criado" }])
        expect((await POST(request({ ...dados, grupoWhatsappId: ["cache:cache-2"] }))).status).toBe(201)
        expect(mocks.grupos).not.toHaveBeenCalled()
        expect(mocks.criarGrupos).toHaveBeenCalledWith({
            data: [{ groupIdWhatsapp: "wa-2", nomeGrupo: "Parceiro" }],
            skipDuplicates: true,
        })
        expect(mocks.criar).toHaveBeenCalledWith(expect.objectContaining({
            data: expect.objectContaining({ gruposNotificados: { connect: [{ id: "grupo-criado" }] } }),
        }))
    })

    it("não permite que cliente use uma referência global de grupo", async () => {
        mocks.auth.mockResolvedValue({ user: { id: "usuario-1", empresaId: "empresa-1", role: "CLIENTE", clienteId: "cliente-1" } })
        expect((await POST(request({ ...dados, grupoWhatsappId: ["cache:cache-2"] }))).status).toBe(403)
        expect(mocks.criar).not.toHaveBeenCalled()
    })

    it("não grava o abate se não for possível preparar todos os grupos", async () => {
        mocks.gruposResolvidos.mockResolvedValueOnce([])
        expect((await POST(request())).status).toBe(500)
        expect(mocks.criar).not.toHaveBeenCalled()
    })

    it("recusa grupos duplicados sem criar o abate", async () => {
        expect((await POST(request({ ...dados, grupoWhatsappId: ["grupo-1", "grupo-1"] }))).status).toBe(400)
        expect(mocks.criar).not.toHaveBeenCalled()
    })
})
