import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
    auth: vi.fn(),
    consultaFindUnique: vi.fn(),
    consultaFindFirst: vi.fn(),
    whatsAppFindUnique: vi.fn(),
    whatsAppUpsert: vi.fn(),
    disparar: vi.fn(),
    auditoria: vi.fn(),
}))

vi.mock("@/lib/auth", () => ({ auth: mocks.auth }))
vi.mock("@/lib/auditoria", () => ({ registrarAuditoria: mocks.auditoria }))
vi.mock("@/lib/notificacao", () => ({
    TEMPO_PENDENCIA_MS: 5 * 60 * 1000,
    dispararNotificacaoConsulta: mocks.disparar,
}))
vi.mock("@/lib/prisma", () => ({
    prisma: {
        consulta: {
            findUnique: mocks.consultaFindUnique,
            findFirst: mocks.consultaFindFirst,
        },
        whatsAppLog: {
            findUnique: mocks.whatsAppFindUnique,
            upsert: mocks.whatsAppUpsert,
        },
    },
}))
vi.mock("@/lib/internal-auth", () => ({ chaveInternaValida: () => true }))

import { POST as reenviar } from "@/app/api/consultas/[id]/reenviar/route"
import { POST as status } from "@/app/api/internal/consultas/[id]/status/route"

beforeEach(() => {
    vi.resetAllMocks()
    mocks.auth.mockResolvedValue({ user: { id: "u1", empresaId: "e1", role: "CONSULTOR" } })
    mocks.disparar.mockResolvedValue({ ok: true })
})

describe("reenvio de notificações", () => {
    it("recusa registro cancelado", async () => {
        mocks.consultaFindUnique.mockResolvedValue({
            id: "c1", empresaId: "e1", consultorId: "u1", status: "CANCELADA",
            gruposNotificados: [], whatsappLogs: [],
        })
        const req = new Request("http://localhost/api/consultas/c1/reenviar", { method: "POST", body: "{}" })
        expect((await reenviar(req as never, { params: Promise.resolve({ id: "c1" }) })).status).toBe(409)
        expect(mocks.disparar).not.toHaveBeenCalled()
    })

    it("bloqueia reenvio com PENDING em andamento", async () => {
        mocks.consultaFindUnique.mockResolvedValue({
            id: "c1", empresaId: "e1", consultorId: "u1", status: "ENVIADA",
            gruposNotificados: [{ id: "g1", nomeGrupo: "Grupo", groupIdWhatsapp: "wa1" }],
            whatsappLogs: [{ grupoId: "g1", status: "PENDING", updatedAt: new Date() }],
        })
        const req = new Request("http://localhost/api/consultas/c1/reenviar", { method: "POST", body: "{}" })
        expect((await reenviar(req as never, { params: Promise.resolve({ id: "c1" }) })).status).toBe(409)
    })

    it("reenviacom falha somente os grupos falhos e registra auditoria", async () => {
        mocks.consultaFindUnique.mockResolvedValue({
            id: "c1", empresaId: "e1", consultorId: "u1", status: "ENVIADA",
            gruposNotificados: [
                { id: "g1", nomeGrupo: "Grupo 1", groupIdWhatsapp: "wa1" },
                { id: "g2", nomeGrupo: "Grupo 2", groupIdWhatsapp: "wa2" },
            ],
            whatsappLogs: [
                { grupoId: "g1", status: "FAILED", updatedAt: new Date() },
                { grupoId: "g2", status: "SENT", updatedAt: new Date() },
            ],
        })
        const req = new Request("http://localhost/api/consultas/c1/reenviar", {
            method: "POST",
            body: JSON.stringify({ confirmarEnvioSENT: true }),
        })
        const response = await reenviar(req as never, { params: Promise.resolve({ id: "c1" }) })
        expect(response.status).toBe(200)
        expect(mocks.disparar).toHaveBeenCalledWith("c1", [
            { id: "g1", nomeGrupo: "Grupo 1", groupIdWhatsapp: "wa1" },
        ])
        expect(mocks.auditoria).toHaveBeenCalled()
    })

    it("exige confirmação quando já existe SENT", async () => {
        mocks.consultaFindUnique.mockResolvedValue({
            id: "c1", empresaId: "e1", consultorId: "u1", status: "ENVIADA",
            gruposNotificados: [{ id: "g1", nomeGrupo: "Grupo", groupIdWhatsapp: "wa1" }],
            whatsappLogs: [{ grupoId: "g1", status: "FAILED", updatedAt: new Date() }, { grupoId: "g1", status: "SENT", updatedAt: new Date() }],
        })
        const req = new Request("http://localhost/api/consultas/c1/reenviar", { method: "POST", body: "{}" })
        expect((await reenviar(req as never, { params: Promise.resolve({ id: "c1" }) })).status).toBe(409)
    })
})

describe("status interno por grupo", () => {
    it("aceita SENT e é idempotente", async () => {
        mocks.consultaFindFirst.mockResolvedValue({
            id: "c1",
            gruposNotificados: [{ id: "g1", groupIdWhatsapp: "wa1" }],
        })
        mocks.whatsAppFindUnique.mockResolvedValue({ status: "SENT" })
        const req = new Request("http://localhost/api/internal/consultas/c1/status", {
            method: "POST",
            body: JSON.stringify({ status: "SENT", grupoId: "g1", messageId: "m1" }),
        })
        const response = await status(req as never, { params: Promise.resolve({ id: "c1" }) })
        expect(response.status).toBe(200)
        expect(await response.json()).toEqual({ success: true, jaExistia: true })
        expect(mocks.whatsAppUpsert).not.toHaveBeenCalled()
    })

    it("recusa grupo que não pertence à consulta", async () => {
        mocks.consultaFindFirst.mockResolvedValue({
            id: "c1",
            gruposNotificados: [{ id: "g1", groupIdWhatsapp: "wa1" }],
        })
        const req = new Request("http://localhost/api/internal/consultas/c1/status", {
            method: "POST",
            body: JSON.stringify({ status: "FAILED", grupoId: "g2", erro: "erro" }),
        })
        expect((await status(req as never, { params: Promise.resolve({ id: "c1" }) })).status).toBe(404)
    })
})
