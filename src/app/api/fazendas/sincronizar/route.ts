import { auth } from "@/lib/auth"
import { registrarAuditoria } from "@/lib/auditoria"
import { prisma } from "@/lib/prisma"
import { headers } from "next/headers"
import { NextResponse } from "next/server"
import { z } from "zod"

const schema = z.object({
    id: z.uuid(),
    nome: z.string().trim().min(1, "Informe o nome da fazenda."),
    clienteId: z.string().min(1),
    cidadeId: z.string().min(1).nullable(),
    offlineUserId: z.string().min(1),
})

export async function POST(req: Request) {
    const session = await auth()
    if (!session?.user || !["SUPER_ADMIN", "ADMIN", "CONSULTOR"].includes(session.user.role)) {
        return NextResponse.json({ error: "Acesso negado." }, { status: 403 })
    }

    try {
        const parsed = schema.safeParse(await req.json())
        if (!parsed.success) {
            return NextResponse.json({ error: "Dados da fazenda inválidos." }, { status: 400 })
        }
        const { id, nome, clienteId, cidadeId, offlineUserId } = parsed.data
        if (offlineUserId !== session.user.id) {
            return NextResponse.json({ error: "A fazenda pertence a outro usuário." }, { status: 403 })
        }
        if (session.user.role !== "SUPER_ADMIN" && !session.user.empresaId) {
            return NextResponse.json({ error: "Usuário sem empresa." }, { status: 403 })
        }

        const cliente = await prisma.cliente.findFirst({
            where: {
                id: clienteId,
                ativo: true,
                deletedAt: null,
                ...(session.user.role !== "SUPER_ADMIN" ? { empresaId: session.user.empresaId! } : {}),
            },
            select: { id: true },
        })
        if (!cliente) return NextResponse.json({ error: "Cliente não encontrado." }, { status: 404 })

        if (cidadeId && !await prisma.cidade.findUnique({ where: { id: cidadeId }, select: { id: true } })) {
            return NextResponse.json({ error: "Cidade não encontrada." }, { status: 400 })
        }

        const existente = await prisma.fazenda.findUnique({
            where: { id },
            select: { id: true, nome: true, cidadeId: true, deletedAt: true, clientes: { select: { clienteId: true } } },
        })
        if (existente) {
            if (existente.deletedAt || existente.nome !== nome || existente.cidadeId !== cidadeId ||
                !existente.clientes.some((v) => v.clienteId === clienteId)) {
                return NextResponse.json({ error: "Identificador de fazenda em conflito." }, { status: 409 })
            }
            return NextResponse.json({ id }, { status: 200 })
        }

        try {
            await prisma.fazenda.create({
                data: { id, nome, cidadeId, clientes: { create: { clienteId } } },
            })
        } catch (error) {
            // Uma tentativa concorrente pode ter criado o mesmo ID; a próxima
            // tentativa verifica o conteúdo antes de confirmar a sincronização.
            if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") {
                return NextResponse.json({ error: "Cadastro em andamento. Tente sincronizar novamente." }, { status: 503 })
            }
            throw error
        }

        const headersList = await headers()
        await registrarAuditoria({
            usuarioId: session.user.id,
            tabelaAfetada: "fazendas",
            registroId: id,
            acao: "CREATE",
            dadosAntes: null,
            dadosDepois: { nome, clienteId, cidadeId },
            ipOrigem: headersList.get("x-forwarded-for")?.split(",")[0].trim()
                ?? headersList.get("x-real-ip") ?? null,
        })
        return NextResponse.json({ id }, { status: 201 })
    } catch (error) {
        console.error("Erro ao sincronizar fazenda:", error)
        return NextResponse.json({ error: "Erro ao sincronizar fazenda." }, { status: 500 })
    }
}
