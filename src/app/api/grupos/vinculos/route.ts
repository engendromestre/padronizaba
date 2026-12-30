import { registrarAuditoria } from "@/lib/auditoria"
import { auth } from "@/lib/auth"
import { filtroClientes } from "@/lib/permissoes"
import { parsePaginationParams, toPaginatedResponse } from "@/lib/pagination"
import { prisma } from "@/lib/prisma"
import { Prisma } from "@/generated/prisma/client"
import { headers } from "next/headers"
import { NextRequest, NextResponse } from "next/server"

const MAX_CLIENTES_POR_LOTE = 500

async function getIp() {
    const headersList = await headers()
    return headersList.get("x-forwarded-for")?.split(",")[0].trim()
        ?? headersList.get("x-real-ip")
        ?? null
}

export async function GET(req: NextRequest) {
    const session = await auth()
    if (!session?.user || !["SUPER_ADMIN", "ADMIN"].includes(session.user.role)) {
        return NextResponse.json({ error: "Acesso negado." }, { status: 403 })
    }

    const { searchParams } = new URL(req.url)
    const groupIdWhatsapp = searchParams.get("groupIdWhatsapp")?.trim()
    if (!groupIdWhatsapp) {
        return NextResponse.json({ error: "Grupo não informado." }, { status: 400 })
    }

    const pagination = parsePaginationParams(searchParams)
    if (!pagination.valid) {
        return NextResponse.json({ error: "Parâmetros de paginação inválidos." }, { status: 400 })
    }

    const grupoCache = await prisma.evolutionGrupoCache.findUnique({
        where: { groupIdWhatsapp },
        select: { visivelParaVinculo: true },
    })
    if (!grupoCache?.visivelParaVinculo) {
        return NextResponse.json({ error: "Grupo não habilitado para vínculo." }, { status: 409 })
    }

    const search = searchParams.get("search")?.trim() ?? ""
    const documentSearch = search.replace(/\D/g, "")
    const whereBase: Prisma.ClienteWhereInput = {
        ...filtroClientes(session.user),
        ativo: true,
        deletedAt: null,
        ...(search ? {
            OR: [
                { nomeProdutor: { contains: search, mode: "insensitive" } },
                { empresa: { is: { nome: { contains: search, mode: "insensitive" } } } },
                ...(documentSearch ? [{ documento: { contains: documentSearch } }] : []),
            ],
        } : {}),
    }
    const vinculoDoGrupo = { grupo: { groupIdWhatsapp, deletedAt: null } }
    const whereVinculado: Prisma.ClienteWhereInput = {
        ...whereBase,
        grupos: { some: vinculoDoGrupo },
    }
    const whereNaoVinculado: Prisma.ClienteWhereInput = {
        ...whereBase,
        grupos: { none: vinculoDoGrupo },
    }
    const vinculadosAntesDaPagina = await prisma.cliente.count({ where: whereVinculado })
    const include = {
        empresa: { select: { nome: true } },
        grupos: {
            where: { grupo: { groupIdWhatsapp, deletedAt: null } },
            select: { id: true },
        },
    } as const
    const orderBy = [{ nomeProdutor: "asc" as const }, { id: "asc" as const }]
    type ClienteComVinculo = Prisma.ClienteGetPayload<{ include: typeof include }>
    let clientes: ClienteComVinculo[]

    if (pagination.offset < vinculadosAntesDaPagina) {
        const quantidadeVinculados = Math.min(
            pagination.limit + 1,
            vinculadosAntesDaPagina - pagination.offset,
        )
        const clientesVinculados = await prisma.cliente.findMany({
            where: whereVinculado,
            include,
            orderBy,
            skip: pagination.offset,
            take: quantidadeVinculados,
        })
        const quantidadeRestante = pagination.limit + 1 - clientesVinculados.length
        const clientesNaoVinculados = quantidadeRestante > 0
            ? await prisma.cliente.findMany({
                where: whereNaoVinculado,
                include,
                orderBy,
                take: quantidadeRestante,
            })
            : []
        clientes = [...clientesVinculados, ...clientesNaoVinculados]
    } else {
        clientes = await prisma.cliente.findMany({
            where: whereNaoVinculado,
            include,
            orderBy,
            skip: pagination.offset - vinculadosAntesDaPagina,
            take: pagination.limit + 1,
        })
    }

    const page = toPaginatedResponse(clientes, pagination.limit)
    return NextResponse.json({
        ...page,
        data: page.data.map(({ grupos, ...cliente }) => ({
            ...cliente,
            vinculado: grupos.length > 0,
        })),
    })
}

export async function POST(req: NextRequest) {
    const session = await auth()
    if (!session?.user || !["SUPER_ADMIN", "ADMIN"].includes(session.user.role)) {
        return NextResponse.json({ error: "Acesso negado." }, { status: 403 })
    }

    let body: unknown
    try {
        body = await req.json()
    } catch {
        return NextResponse.json({ error: "Dados inválidos para vincular clientes." }, { status: 400 })
    }

    if (!body || typeof body !== "object" || Array.isArray(body)) {
        return NextResponse.json({ error: "Dados inválidos para vincular clientes." }, { status: 400 })
    }

    const payload = body as Record<string, unknown>
    const groupIdWhatsapp = typeof payload.groupIdWhatsapp === "string"
        ? payload.groupIdWhatsapp.trim()
        : ""
    const rawClientIds = payload.clientIds
    if (
        !groupIdWhatsapp
        || !Array.isArray(rawClientIds)
        || rawClientIds.length === 0
        || !rawClientIds.every((id) => typeof id === "string" && id.trim().length > 0)
    ) {
        return NextResponse.json({ error: "Selecione um grupo e ao menos um cliente." }, { status: 400 })
    }

    const clientIds = [...new Set(rawClientIds as string[])]
    if (clientIds.length > MAX_CLIENTES_POR_LOTE) {
        return NextResponse.json(
            { error: `É possível vincular até ${MAX_CLIENTES_POR_LOTE} clientes por operação.` },
            { status: 400 }
        )
    }

    try {
        const resultado = await prisma.$transaction(async (tx) => {
            const grupoCache = await tx.evolutionGrupoCache.findUnique({
                where: { groupIdWhatsapp },
            })
            if (!grupoCache?.visivelParaVinculo) return { erro: "grupo" as const }

            const clientesEncontrados = await tx.cliente.findMany({
                where: { id: { in: clientIds } },
                select: { id: true, empresaId: true, ativo: true, deletedAt: true },
            })
            if (
                clientesEncontrados.length !== clientIds.length
                || clientesEncontrados.some((cliente) => !cliente.ativo || cliente.deletedAt)
            ) {
                return { erro: "clientes" as const }
            }
            if (
                session.user.role === "ADMIN"
                && clientesEncontrados.some((cliente) => cliente.empresaId !== session.user.empresaId)
            ) {
                return { erro: "permissao" as const }
            }

            const grupo = await tx.grupoWhatsapp.upsert({
                where: { groupIdWhatsapp },
                update: {
                    nomeGrupo: grupoCache.nomeGrupo,
                    ativo: true,
                    deletedAt: null,
                },
                create: {
                    groupIdWhatsapp,
                    nomeGrupo: grupoCache.nomeGrupo,
                },
            })
            const vinculosCriados = await tx.clienteGrupo.createManyAndReturn({
                data: clientIds.map((clienteId) => ({
                    clienteId,
                    grupoId: grupo.id,
                })),
                skipDuplicates: true,
                select: { id: true, clienteId: true, isentoComplementoTaxaMin: true },
            })

            return { grupo, vinculosCriados }
        })

        if ("erro" in resultado) {
            if (resultado.erro === "permissao") {
                return NextResponse.json({ error: "Um ou mais clientes estão fora da sua empresa." }, { status: 403 })
            }
            if (resultado.erro === "clientes") {
                return NextResponse.json({ error: "Um ou mais clientes não existem ou estão inativos." }, { status: 404 })
            }
            return NextResponse.json({ error: "Grupo não habilitado para vínculo." }, { status: 409 })
        }

        const ipOrigem = await getIp()
        await Promise.all(resultado.vinculosCriados.map((vinculo) => registrarAuditoria({
            usuarioId: session.user.id,
            tabelaAfetada: "cliente_grupos",
            registroId: vinculo.id,
            acao: "CREATE",
            dadosAntes: null,
            dadosDepois: {
                clienteId: vinculo.clienteId,
                grupoId: resultado.grupo.id,
                groupIdWhatsapp: resultado.grupo.groupIdWhatsapp,
                isentoComplementoTaxaMin: vinculo.isentoComplementoTaxaMin,
            },
            ipOrigem,
        })))

        return NextResponse.json({
            createdCount: resultado.vinculosCriados.length,
            alreadyLinkedCount: clientIds.length - resultado.vinculosCriados.length,
        })
    } catch (error) {
        console.error("Erro ao vincular clientes ao grupo:", error)
        return NextResponse.json({ error: "Erro ao vincular clientes ao grupo." }, { status: 500 })
    }
}
