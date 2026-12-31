import { auth } from "@/lib/auth"
import { registrarAuditoria } from "@/lib/auditoria"
import { dispararNotificacaoConsulta, TEMPO_PENDENCIA_MS } from "@/lib/notificacao"
import { prisma } from "@/lib/prisma"
import { NextRequest, NextResponse } from "next/server"

export async function POST(
    req: NextRequest,
    { params }: { params: Promise<{ id: string }> },
) {
    const session = await auth()
    if (!session?.user) {
        return NextResponse.json({ error: "Não autorizado." }, { status: 401 })
    }

    const { id } = await params
    const body = await req.json().catch(() => ({})) as { confirmarEnvioSENT?: boolean }
    const consulta = await prisma.consulta.findUnique({
        where: { id },
        select: {
            id: true,
            empresaId: true,
            consultorId: true,
            status: true,
            gruposNotificados: {
                select: { id: true, nomeGrupo: true, groupIdWhatsapp: true },
            },
            whatsappLogs: {
                select: { grupoId: true, status: true, updatedAt: true },
            },
        },
    })

    if (!consulta) {
        return NextResponse.json({ error: "Registro de abate não encontrado." }, { status: 404 })
    }

    const user = session.user
    if (user.role === "CLIENTE") {
        return NextResponse.json({ error: "Acesso negado." }, { status: 403 })
    }
    if (user.role === "CONSULTOR" && (consulta.empresaId !== user.empresaId || consulta.consultorId !== user.id)) {
        return NextResponse.json({ error: "Acesso negado." }, { status: 403 })
    }
    if (user.role === "ADMIN" && consulta.empresaId !== user.empresaId) {
        return NextResponse.json({ error: "Acesso negado." }, { status: 403 })
    }
    if (consulta.status === "CANCELADA") {
        return NextResponse.json({ error: "Não é possível reenviar um registro cancelado." }, { status: 409 })
    }

    const agora = Date.now()
    const logsAtivos = consulta.whatsappLogs.filter((log) =>
        log.status === "PENDING" && agora - log.updatedAt.getTime() <= TEMPO_PENDENCIA_MS,
    )
    if (logsAtivos.length > 0) {
        return NextResponse.json({
            error: "Já existe um envio em andamento.",
            gruposEmAndamento: logsAtivos.length,
        }, { status: 409 })
    }

    const temSENT = consulta.whatsappLogs.some((log) => log.status === "SENT")
    if (temSENT && body.confirmarEnvioSENT !== true) {
        return NextResponse.json({
            error: "Este registro já possui envio confirmado. Confirme o reenvio.",
            confirmationRequired: true,
        }, { status: 409 })
    }

    const gruposFalhos = consulta.gruposNotificados.filter((grupo) => {
        const log = consulta.whatsappLogs.find((item) => item.grupoId === grupo.id)
        if (!log) return false
        if (log.status === "FAILED") return true
        if (log.status === "PENDING") return agora - log.updatedAt.getTime() > TEMPO_PENDENCIA_MS
        return false
    })
    if (gruposFalhos.length === 0) {
        return NextResponse.json({ error: "Não há grupos falhos para reenviar." }, { status: 409 })
    }

    await dispararNotificacaoConsulta(id, gruposFalhos)
    await registrarAuditoria({
        usuarioId: user.id,
        consultaId: id,
        tabelaAfetada: "whatsapp_logs",
        registroId: id,
        acao: "UPDATE",
        dadosAntes: { status: "FAILED" },
        dadosDepois: {
            acao: "REENVIAR_NOTIFICACAO",
            grupoIds: gruposFalhos.map((grupo) => grupo.id),
            reenvioEm: new Date().toISOString(),
        },
    })

    return NextResponse.json({
        success: true,
        reenviados: gruposFalhos.length,
        grupoIds: gruposFalhos.map((grupo) => grupo.id),
    })
}
