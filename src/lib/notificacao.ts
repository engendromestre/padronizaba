import { prisma } from "@/lib/prisma"

export type StatusNotificacao = "PENDING" | "SENT" | "FAILED"

export const TEMPO_PENDENCIA_MS = 5 * 60 * 1000
export const TIMEOUT_WEBHOOK_MS = 15_000

export function statusComTimeout(status: StatusNotificacao, atualizadoEm: Date, agora = new Date()) {
    if (status === "PENDING" && agora.getTime() - atualizadoEm.getTime() > TEMPO_PENDENCIA_MS) {
        return "FAILED" as const
    }
    return status
}

export async function dispararNotificacaoConsulta(
    consultaId: string,
    grupos: { id: string; nomeGrupo: string; groupIdWhatsapp: string }[],
) {
    if (grupos.length === 0) return

    await Promise.all(grupos.map((grupo) =>
        prisma.whatsAppLog.upsert({
            where: {
                consultaId_grupoId: { consultaId, grupoId: grupo.id },
            },
            create: {
                consultaId,
                grupoId: grupo.id,
                status: "PENDING",
            },
            update: {
                status: "PENDING",
                erro: null,
                messageId: null,
                sentAt: null,
            },
        }),
    ))

    const url = process.env.N8N_WEBHOOK_URL
    if (!url) {
        await Promise.all(grupos.map((grupo) =>
            prisma.whatsAppLog.update({
                where: { consultaId_grupoId: { consultaId, grupoId: grupo.id } },
                data: { status: "FAILED", erro: "N8N_WEBHOOK_URL não configurada.", sentAt: null },
            }),
        ))
        return { ok: false, erro: "N8N_WEBHOOK_URL não configurada." }
    }

    try {
        const response = await fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                consultaId,
                grupos: grupos.map((grupo) => ({
                    id: grupo.id,
                    nomeGrupo: grupo.nomeGrupo,
                    groupIdWhatsapp: grupo.groupIdWhatsapp,
                })),
            }),
            signal: AbortSignal.timeout(TIMEOUT_WEBHOOK_MS),
        })

        if (!response.ok) {
            const erro = `Webhook n8n respondeu ${response.status}.`
            await Promise.all(grupos.map((grupo) =>
                prisma.whatsAppLog.update({
                    where: { consultaId_grupoId: { consultaId, grupoId: grupo.id } },
                    data: { status: "FAILED", erro, sentAt: null },
                }),
            ))
            return { ok: false, erro }
        }

        return { ok: true }
    } catch (error) {
        const erro = error instanceof Error ? error.message : "Falha ao chamar o webhook n8n."
        await Promise.all(grupos.map((grupo) =>
            prisma.whatsAppLog.update({
                where: { consultaId_grupoId: { consultaId, grupoId: grupo.id } },
                data: { status: "FAILED", erro, sentAt: null },
            }),
        ))
        console.error("[Notificacao] Falha no disparo:", error)
        return { ok: false, erro }
    }
}
