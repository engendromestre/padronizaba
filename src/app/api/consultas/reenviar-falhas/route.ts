import { auth } from "@/lib/auth"
import { registrarAuditoria } from "@/lib/auditoria"
import { dispararNotificacaoConsulta, TEMPO_PENDENCIA_MS } from "@/lib/notificacao"
import { prisma } from "@/lib/prisma"
import { NextRequest, NextResponse } from "next/server"

export async function POST(req: NextRequest) {
    const session = await auth()
    if (!session?.user) {
        return NextResponse.json({ error: "Não autorizado." }, { status: 401 })
    }
    if (!["ADMIN", "SUPER_ADMIN"].includes(session.user.role)) {
        return NextResponse.json({ error: "Acesso negado." }, { status: 403 })
    }

    const body = await req.json().catch(() => ({})) as { consultaIds?: string[]; confirmar?: boolean }
    if (body.confirmar !== true) {
        return NextResponse.json({ error: "Confirmação obrigatória.", confirmationRequired: true }, { status: 409 })
    }
    if (!Array.isArray(body.consultaIds) || body.consultaIds.length === 0) {
        return NextResponse.json({ error: "Informe os registros a reenviar." }, { status: 400 })
    }

    const agora = Date.now()
    const consultas = await prisma.consulta.findMany({
        where: {
            id: { in: [...new Set(body.consultaIds)] },
            status: "ENVIADA",
            deletedAt: null,
            ...(session.user.role === "ADMIN" ? { empresaId: session.user.empresaId! } : {}),
        },
        select: {
            id: true,
            gruposNotificados: { select: { id: true, nomeGrupo: true, groupIdWhatsapp: true } },
            whatsappLogs: { select: { grupoId: true, status: true, updatedAt: true } },
        },
    })

    const resultados: { id: string; status: "reenviado" | "ignorado"; motivo?: string; grupos?: number }[] = []
    for (const consulta of consultas) {
        const temPendenteAtivo = consulta.whatsappLogs.some((log) =>
            log.status === "PENDING" && agora - log.updatedAt.getTime() <= TEMPO_PENDENCIA_MS,
        )
        if (temPendenteAtivo) {
            resultados.push({ id: consulta.id, status: "ignorado", motivo: "ENVIO_EM_ANDAMENTO" })
            continue
        }

        const gruposFalhos = consulta.gruposNotificados.filter((grupo) => {
            const log = consulta.whatsappLogs.find((item) => item.grupoId === grupo.id)
            if (!log) return false
            if (log.status === "FAILED") return true
            return log.status === "PENDING" && agora - log.updatedAt.getTime() > TEMPO_PENDENCIA_MS
        })
        const temSENT = consulta.whatsappLogs.some((log) => log.status === "SENT")
        if (gruposFalhos.length === 0 || temSENT) {
            resultados.push({
                id: consulta.id,
                status: "ignorado",
                motivo: temSENT ? "JA_ENVIADO" : "SEM_FALHAS",
            })
            continue
        }

        await dispararNotificacaoConsulta(consulta.id, gruposFalhos)
        await registrarAuditoria({
            usuarioId: session.user.id,
            consultaId: consulta.id,
            tabelaAfetada: "whatsapp_logs",
            registroId: consulta.id,
            acao: "UPDATE",
            dadosDepois: {
                acao: "REENVIAR_LOTE_NOTIFICACAO",
                grupoIds: gruposFalhos.map((grupo) => grupo.id),
                reenvioEm: new Date().toISOString(),
            },
        })
        resultados.push({ id: consulta.id, status: "reenviado", grupos: gruposFalhos.length })
        await new Promise((resolve) => setTimeout(resolve, 500))
    }

    const reenviados = resultados.filter((item) => item.status === "reenviado").length
    return NextResponse.json({ success: true, reenviados, ignorados: resultados.length - reenviados, resultados })
}
