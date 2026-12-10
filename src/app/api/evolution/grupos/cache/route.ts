// src/app/api/evolution/grupos/cache/route.ts
import { auth } from "@/lib/auth"
import { parsePaginationParams, toPaginatedResponse } from "@/lib/pagination"
import { prisma } from "@/lib/prisma"
import { NextResponse } from "next/server"

export async function GET(req: Request) {
    const session = await auth()
    if (!session?.user || !["SUPER_ADMIN", "ADMIN"].includes(session.user.role)) {
        return NextResponse.json({ error: "Acesso negado." }, { status: 403 })
    }

    const { searchParams } = new URL(req.url)
    const pagination = parsePaginationParams(searchParams)
    if (!pagination.valid) {
        return NextResponse.json({ error: "Parâmetros de paginação inválidos." }, { status: 400 })
    }

    const search = searchParams.get("search")?.trim() ?? ""
    const visivel = searchParams.get("visivel") === "true"
    const paginada = pagination.requested || searchParams.has("search") || searchParams.has("visivel")
    const where = {
        ...(search ? { nomeGrupo: { contains: search, mode: "insensitive" as const } } : {}),
        ...(visivel ? { visivelParaVinculo: true } : {}),
    }

    const grupos = await prisma.evolutionGrupoCache.findMany({
        where,
        orderBy: [{ nomeGrupo: "asc" }, { id: "asc" }],
        ...(paginada ? { skip: pagination.offset, take: pagination.limit + 1 } : {}),
    })

    const vinculos = await prisma.clienteGrupo.findMany({
        where: {
            grupo: {
                deletedAt: null,
                groupIdWhatsapp: { in: (paginada ? grupos.slice(0, pagination.limit) : grupos).map((grupo) => grupo.groupIdWhatsapp) },
            },
        },
        select: { grupo: { select: { groupIdWhatsapp: true } } },
    })
    const contagemVinculos = new Map<string, number>()
    vinculos.forEach((v) => {
        const groupIdWhatsapp = v.grupo.groupIdWhatsapp
        contagemVinculos.set(groupIdWhatsapp, (contagemVinculos.get(groupIdWhatsapp) ?? 0) + 1)
    })

    const gruposComContagem = paginada
        ? toPaginatedResponse(grupos, pagination.limit)
        : { data: grupos, hasMore: false }
    const dados = gruposComContagem.data.map((g) => ({
        ...g,
        totalVinculos: contagemVinculos.get(g.groupIdWhatsapp) ?? 0,
    }))
    if (!paginada) return NextResponse.json(dados)

    const [total, totalHabilitados] = await Promise.all([
        prisma.evolutionGrupoCache.count({ where: search ? { nomeGrupo: { contains: search, mode: "insensitive" } } : undefined }),
        prisma.evolutionGrupoCache.count({
            where: {
                visivelParaVinculo: true,
                ...(search ? { nomeGrupo: { contains: search, mode: "insensitive" } } : {}),
            },
        }),
    ])

    return NextResponse.json({
        ...gruposComContagem,
        data: dados,
        total,
        totalHabilitados,
    })
}