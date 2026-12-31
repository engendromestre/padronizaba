import { chaveInternaValida } from "@/lib/internal-auth"
import { prisma } from "@/lib/prisma"
import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"

const statusSchema = z.object({
    status: z.enum(["SENT", "FAILED"]),
    grupoId: z.string().min(1).optional(),
    groupIdWhatsapp: z.string().min(1).optional(),
    messageId: z.string().min(1).optional(),
    erro: z.string().min(1).optional(),
}).refine((valor) => valor.grupoId || valor.groupIdWhatsapp, {
    message: "Informe grupoId ou groupIdWhatsapp.",
})

export async function POST(
    req: NextRequest,
    { params }: { params: Promise<{ id: string }> },
) {
    if (!chaveInternaValida(req)) {
        return NextResponse.json({ error: "Não autorizado." }, { status: 401 })
    }

    const parsed = statusSchema.safeParse(await req.json())
    if (!parsed.success) {
        return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 })
    }

    const { id } = await params
    const dados = parsed.data
    const consulta = await prisma.consulta.findFirst({
        where: { id, deletedAt: null },
        select: { id: true, gruposNotificados: { select: { id: true, groupIdWhatsapp: true } } },
    })
    if (!consulta) {
        return NextResponse.json({ error: "Consulta não encontrada." }, { status: 404 })
    }

    const grupo = consulta.gruposNotificados.find((item) =>
        item.id === dados.grupoId || item.groupIdWhatsapp === dados.groupIdWhatsapp,
    )
    if (!grupo) {
        return NextResponse.json({ error: "Grupo não pertence ao registro." }, { status: 404 })
    }

    const existente = await prisma.whatsAppLog.findUnique({
        where: { consultaId_grupoId: { consultaId: id, grupoId: grupo.id } },
    })
    if (existente?.status === dados.status) {
        return NextResponse.json({ success: true, jaExistia: true })
    }

    await prisma.whatsAppLog.upsert({
        where: { consultaId_grupoId: { consultaId: id, grupoId: grupo.id } },
        create: {
            consultaId: id,
            grupoId: grupo.id,
            status: dados.status,
            messageId: dados.status === "SENT" ? dados.messageId ?? null : null,
            erro: dados.status === "FAILED" ? dados.erro ?? "Falha informada pelo n8n." : null,
            sentAt: dados.status === "SENT" ? new Date() : null,
        },
        update: {
            status: dados.status,
            messageId: dados.status === "SENT" ? dados.messageId ?? null : null,
            erro: dados.status === "FAILED" ? dados.erro ?? "Falha informada pelo n8n." : null,
            sentAt: dados.status === "SENT" ? new Date() : null,
        },
    })

    return NextResponse.json({ success: true, jaExistia: false })
}
