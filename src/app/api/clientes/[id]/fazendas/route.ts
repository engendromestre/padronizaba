import { auth } from "@/lib/auth"
import { parsePaginationParams, toPaginatedResponse } from "@/lib/pagination"
import { prisma } from "@/lib/prisma"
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
        where: { clienteId, deletedAt: null },
        include: {
            cliente: { select: { nomeProdutor: true } },
            cidade: { select: { nome: true, estado: { select: { id: true, uf: true } } } },
            _count: { select: { consultas: { where: { deletedAt: null } } } },
        },
        orderBy: [{ nome: "asc" }, { id: "asc" }],
        skip: pagination.offset,
        take: pagination.limit + 1,
    })

    return NextResponse.json(toPaginatedResponse(fazendas, pagination.limit))
}
