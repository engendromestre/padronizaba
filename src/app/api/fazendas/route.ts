import { registrarAuditoria } from "@/lib/auditoria"
import { auth } from "@/lib/auth"
import { filtroFazendas } from "@/lib/permissoes"
import { parsePaginationParams, toPaginatedResponse } from "@/lib/pagination"
import { prisma } from "@/lib/prisma"
import { fazendaSchema } from "@/lib/validacoes/fazenda"
import { headers } from "next/headers"
import { NextResponse } from "next/server"

async function getIp() {
    const headersList = await headers()
    return headersList.get("x-forwarded-for")?.split(",")[0].trim()
        ?? headersList.get("x-real-ip")
        ?? null
}

export async function GET(req: Request) {
    const session = await auth()
    if (!session?.user) return NextResponse.json({ error: "Não autorizado" }, { status: 401 })

    const { searchParams } = new URL(req.url)
    const pagination = parsePaginationParams(searchParams)
    if (pagination.requested && !pagination.valid) {
        return NextResponse.json({ error: "Parâmetros de paginação inválidos." }, { status: 400 })
    }

    const search = searchParams.get("search")?.trim() ?? ""
    const paginada = pagination.requested || searchParams.has("search")
    const clienteVinculoWhere = {
        deletedAt: null,
        ...(session.user.role === "ADMIN" || session.user.role === "CONSULTOR"
            ? { empresaId: session.user.empresaId ?? "" }
            : {}),
        ...(session.user.role === "CLIENTE"
            ? { id: session.user.clienteId ?? "" }
            : {}),
    }
    const fazendas = await prisma.fazenda.findMany({
        where: {
            ...filtroFazendas(session.user),
            deletedAt: null,
            ...(search ? {
                OR: [
                    { nome: { contains: search, mode: "insensitive" } },
                    {
                        clientes: {
                            some: {
                                cliente: {
                                    ...clienteVinculoWhere,
                                    nomeProdutor: { contains: search, mode: "insensitive" },
                                },
                            },
                        },
                    },
                    { cidade: { is: { nome: { contains: search, mode: "insensitive" } } } },
                    { cidade: { is: { estado: { uf: { contains: search, mode: "insensitive" } } } } },
                ],
            } : {}),
        },
        include: {
            clientes: {
                where: { cliente: clienteVinculoWhere },
                include: { cliente: { select: { id: true, nomeProdutor: true } } },
            },
            cidade: { select: { nome: true, estado: { select: { id: true, uf: true } } } },
            _count: { select: { consultas: true } },
        },
        orderBy: [{ nome: "asc" }, { id: "asc" }],
        ...(paginada ? { skip: pagination.offset, take: pagination.limit + 1 } : {}),
    })

    return NextResponse.json(paginada ? toPaginatedResponse(fazendas, pagination.limit) : fazendas)
}

export async function POST(req: Request) {
    const session = await auth()
    if (!session?.user || !["SUPER_ADMIN", "ADMIN"].includes(session.user.role)) {
        return NextResponse.json({ error: "Acesso negado." }, { status: 403 })
    }

    const body = await req.json()
    const parsed = fazendaSchema.safeParse(body)

    if (!parsed.success) {
        return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 })
    }

    const { nome, clienteId, cidadeId } = parsed.data

    // Confirma que o cliente pertence à empresa do ADMIN (SUPER_ADMIN passa livre)
    const cliente = await prisma.cliente.findUnique({ where: { id: clienteId } })
    if (!cliente || cliente.deletedAt) {
        return NextResponse.json({ error: "Cliente não encontrado." }, { status: 404 })
    }
    if (session.user.role === "ADMIN" && cliente.empresaId !== session.user.empresaId) {
        return NextResponse.json({ error: "Acesso negado a este cliente." }, { status: 403 })
    }

    const fazenda = await prisma.fazenda.create({
        data: {
            nome: nome.trim(),
            cidadeId: cidadeId || null,
            clientes: { create: { clienteId } },
        },
        include: {
            clientes: {
                include: { cliente: { select: { id: true, nomeProdutor: true } } },
            },
            cidade: { select: { nome: true, estado: { select: { id: true, uf: true } } } },
            _count: { select: { consultas: true } },
        },
    })

    const ip = await getIp()
    await registrarAuditoria({
        usuarioId: session.user.id,
        tabelaAfetada: "fazendas",
        registroId: fazenda.id,
        acao: "CREATE",
        dadosAntes: null,
        dadosDepois: { nome: fazenda.nome, clienteId, cidadeId: fazenda.cidadeId },
        ipOrigem: ip,
    })

    return NextResponse.json(fazenda, { status: 201 })
}