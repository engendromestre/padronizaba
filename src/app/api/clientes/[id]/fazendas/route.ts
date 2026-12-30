import { auth } from "@/lib/auth"
import { registrarAuditoria } from "@/lib/auditoria"
import { parsePaginationParams, toPaginatedResponse } from "@/lib/pagination"
import { prisma } from "@/lib/prisma"
import { headers } from "next/headers"
import { NextResponse } from "next/server"

interface RouteParams {
    params: Promise<{ id: string }>
}

export async function GET(req: Request, { params }: RouteParams) {
    const session = await auth()
    if (!session?.user) {
        return NextResponse.json({ error: "Não autorizado." }, { status: 401 })
    }
    if (!["SUPER_ADMIN", "ADMIN"].includes(session.user.role)) {
        return NextResponse.json({ error: "Acesso negado." }, { status: 403 })
    }

    const { id: clienteId } = await params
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

    const { searchParams } = new URL(req.url)
    const pagination = parsePaginationParams(searchParams)
    if (!pagination.valid) {
        return NextResponse.json({ error: "Parâmetros de paginação inválidos." }, { status: 400 })
    }

    const fazendas = await prisma.fazenda.findMany({
        where: { clientes: { some: { clienteId } }, deletedAt: null },
        include: {
            clientes: {
                where: { clienteId },
                include: { cliente: { select: { id: true, nomeProdutor: true } } },
            },
            cidade: { select: { nome: true, estado: { select: { id: true, uf: true } } } },
            _count: { select: { consultas: { where: { deletedAt: null } } } },
        },
        orderBy: [{ nome: "asc" }, { id: "asc" }],
        skip: pagination.offset,
        take: pagination.limit + 1,
    })

    return NextResponse.json(toPaginatedResponse(fazendas, pagination.limit))
}

export async function POST(req: Request, { params }: RouteParams) {
    const session = await auth()
    if (!session?.user) {
        return NextResponse.json({ error: "Não autorizado." }, { status: 401 })
    }
    if (!["SUPER_ADMIN", "ADMIN"].includes(session.user.role)) {
        return NextResponse.json({ error: "Acesso negado." }, { status: 403 })
    }

    const { id: clienteId } = await params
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

    const body: unknown = await req.json()
    if (
        !body ||
        typeof body !== "object" ||
        !("fazendaId" in body) ||
        typeof body.fazendaId !== "string" ||
        !body.fazendaId.trim()
    ) {
        return NextResponse.json({ error: "Informe uma fazenda válida." }, { status: 400 })
    }

    const fazendaId = body.fazendaId.trim()
    const fazenda = await prisma.fazenda.findFirst({
        where: {
            id: fazendaId,
            deletedAt: null,
            ...(session.user.role === "ADMIN"
                ? { clientes: { some: { cliente: { empresaId: session.user.empresaId ?? "", deletedAt: null } } } }
                : {}),
        },
        select: { id: true },
    })
    if (!fazenda) {
        return NextResponse.json({ error: "Fazenda não encontrada." }, { status: 404 })
    }

    try {
        const vinculoExistente = await prisma.clienteFazenda.findUnique({
            where: { clienteId_fazendaId: { clienteId, fazendaId } },
        })
        const vinculo = await prisma.clienteFazenda.upsert({
            where: { clienteId_fazendaId: { clienteId, fazendaId } },
            update: {},
            create: { clienteId, fazendaId },
            include: {
                fazenda: {
                    include: {
                        clientes: {
                            where: { clienteId },
                            include: { cliente: { select: { id: true, nomeProdutor: true } } },
                        },
                        cidade: { select: { nome: true, estado: { select: { id: true, uf: true } } } },
                        _count: { select: { consultas: { where: { deletedAt: null } } } },
                    },
                },
            },
        })

        if (!vinculoExistente) {
            const headersList = await headers()
            await registrarAuditoria({
                usuarioId: session.user.id,
                tabelaAfetada: "cliente_fazendas",
                registroId: vinculo.id,
                acao: "CREATE",
                dadosAntes: null,
                dadosDepois: { clienteId, fazendaId },
                ipOrigem: headersList.get("x-forwarded-for")?.split(",")[0].trim()
                    ?? headersList.get("x-real-ip")
                    ?? null,
            })
        }

        return NextResponse.json(vinculo.fazenda, { status: vinculoExistente ? 200 : 201 })
    } catch (error) {
        console.error("Erro ao vincular fazenda ao cliente:", error)
        return NextResponse.json({ error: "Erro ao vincular fazenda." }, { status: 500 })
    }
}
