import { registrarAuditoria } from "@/lib/auditoria"
import { auth } from "@/lib/auth"
import { filtroClientes } from "@/lib/permissoes"
import { parsePaginationParams, toPaginatedResponse } from "@/lib/pagination"
import { prisma } from "@/lib/prisma"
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
    const documentSearch = search.replace(/\D/g, "")
    const paginada = pagination.requested || searchParams.has("search")
    const clientes = await prisma.cliente.findMany({
        where: {
            ...filtroClientes(session.user),
            deletedAt: null,
            ...(search ? {
                OR: [
                    { nomeProdutor: { contains: search, mode: "insensitive" as const } },
                    { empresa: { is: { nome: { contains: search, mode: "insensitive" as const } } } },
                    ...(documentSearch ? [{ documento: { contains: documentSearch } }] : []),
                ],
            } : {}),
        },
        include: {
            empresa: { select: { nome: true } },
            _count: {
                select: {
                    fazendas: { where: { fazenda: { deletedAt: null } } },
                    grupos: { where: { grupo: { deletedAt: null } } },
                    consultas: { where: { deletedAt: null } },
                }
            }
        },
        orderBy: [{ nomeProdutor: "asc" }, { id: "asc" }],
        ...(paginada ? { skip: pagination.offset, take: pagination.limit + 1 } : {}),
    })

    return NextResponse.json(
        paginada ? toPaginatedResponse(clientes, pagination.limit) : clientes
    )
}

export async function POST(req: Request) {
    const session = await auth()
    if (!session?.user || !["SUPER_ADMIN", "ADMIN"].includes(session.user.role)) {
        return NextResponse.json({ error: "Acesso negado." }, { status: 403 })
    }

    const { nomeProdutor, empresaId, documento } = await req.json()

    // Limpa o documento enviado (opcional)
    const documentoLimpo = documento?.replace(/[^\d]/g, "") || null

    if (!nomeProdutor?.trim()) {
        return NextResponse.json({ error: "Nome do produtor é obrigatório." }, { status: 400 })
    }

    // ADMIN só pode criar clientes na própria empresa
    const empresaIdFinal = session.user.role === "SUPER_ADMIN"
        ? empresaId ?? session.user.empresaId
        : session.user.empresaId!

    if (!empresaIdFinal) {
        return NextResponse.json({ error: "Empresa não encontrada." }, { status: 400 })
    }

    // Validação de duplicata só se documento foi informado
    if (documentoLimpo) {
        const clienteDuplicado = await prisma.cliente.findFirst({
            where: {
                documento: documentoLimpo,
                empresaId: empresaIdFinal,
                deletedAt: null,
            }
        })

        if (clienteDuplicado) {
            return NextResponse.json(
                { error: "Já existe um cliente cadastrado com este CPF/CNPJ nesta empresa." },
                { status: 409 }
            )
        }
    }

    const cliente = await prisma.cliente.create({
        data: {
            nomeProdutor: nomeProdutor.trim(),
            empresaId: empresaIdFinal,
            documento: documentoLimpo,
        },
        include: {
            empresa: { select: { nome: true } },
            _count: {
                select: {
                    fazendas: { where: { fazenda: { deletedAt: null } } },
                    grupos: { where: { grupo: { deletedAt: null } } },
                    consultas: { where: { deletedAt: null } },
                },
            }
        }
    })

    const ip = await getIp()
    await registrarAuditoria({
        usuarioId: session.user.id,
        tabelaAfetada: "clientes",
        registroId: cliente.id,
        acao: "CREATE",
        dadosAntes: null,
        dadosDepois: { nomeProdutor: cliente.nomeProdutor, empresaId: cliente.empresaId },
        ipOrigem: ip,
    })

    return NextResponse.json(cliente, { status: 201 })
}