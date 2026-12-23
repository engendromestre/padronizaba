import { registrarAuditoria } from "@/lib/auditoria"
import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { headers } from "next/headers"
import { NextResponse } from "next/server"

interface RouteParams {
    params: Promise<{ id: string; fazendaId: string }>
}

export async function DELETE(_req: Request, { params }: RouteParams) {
    const session = await auth()
    if (!session?.user) {
        return NextResponse.json({ error: "Não autorizado." }, { status: 401 })
    }
    if (!["SUPER_ADMIN", "ADMIN"].includes(session.user.role)) {
        return NextResponse.json({ error: "Acesso negado." }, { status: 403 })
    }

    const { id: clienteId, fazendaId } = await params
    const cliente = await prisma.cliente.findFirst({
        where: {
            id: clienteId,
            deletedAt: null,
            ...(session.user.role === "ADMIN" ? { empresaId: session.user.empresaId ?? "" } : {}),
        },
        select: { id: true },
    })
    if (!cliente) {
        return NextResponse.json({ error: "Cliente não encontrado." }, { status: 404 })
    }

    const vinculo = await prisma.clienteFazenda.findUnique({
        where: { clienteId_fazendaId: { clienteId, fazendaId } },
    })
    if (!vinculo) {
        return NextResponse.json({ error: "Fazenda não vinculada a este cliente." }, { status: 404 })
    }

    try {
        await prisma.clienteFazenda.delete({ where: { id: vinculo.id } })

        const headersList = await headers()
        await registrarAuditoria({
            usuarioId: session.user.id,
            tabelaAfetada: "cliente_fazendas",
            registroId: vinculo.id,
            acao: "DELETE",
            dadosAntes: { clienteId, fazendaId },
            dadosDepois: null,
            ipOrigem: headersList.get("x-forwarded-for")?.split(",")[0].trim()
                ?? headersList.get("x-real-ip")
                ?? null,
        })

        return NextResponse.json({ success: true })
    } catch (error) {
        console.error("Erro ao desvincular fazenda do cliente:", error)
        return NextResponse.json({ error: "Erro ao desvincular fazenda." }, { status: 500 })
    }
}
