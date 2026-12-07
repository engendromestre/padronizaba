// src/app/api/clientes/[id]/grupos/route.ts
import { registrarAuditoria } from "@/lib/auditoria"
import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { headers } from "next/headers"
import { NextRequest, NextResponse } from "next/server"

async function verificarPermissao() {
    const session = await auth()
    if (!session?.user) {
        return { erro: NextResponse.json({ error: "Não autorizado." }, { status: 401 }) }
    }
    if (!["SUPER_ADMIN", "ADMIN"].includes(session.user.role)) {
        return { erro: NextResponse.json({ error: "Acesso negado." }, { status: 403 }) }
    }
    return { session }
}

async function getIp() {
    const headersList = await headers()
    return headersList.get("x-forwarded-for")?.split(",")[0].trim()
        ?? headersList.get("x-real-ip")
        ?? null
}

export async function POST(
    req: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    const { erro, session } = await verificarPermissao()
    if (erro) return erro

    const { id: clienteId } = await params
    const { groupIdWhatsapp, nomeGrupo, isentoComplementoTaxaMin } = await req.json()

    if (typeof groupIdWhatsapp !== "string" || !groupIdWhatsapp.trim() ||
        typeof nomeGrupo !== "string" || !nomeGrupo.trim() ||
        (isentoComplementoTaxaMin !== undefined && typeof isentoComplementoTaxaMin !== "boolean")) {
        return NextResponse.json(
            { error: "Dados inválidos para vincular o grupo." },
            { status: 400 }
        )
    }

    // Confirma que o cliente existe e pertence à empresa do ADMIN
    const cliente = await prisma.cliente.findUnique({ where: { id: clienteId } })
    if (!cliente || cliente.deletedAt) {
        return NextResponse.json({ error: "Cliente não encontrado." }, { status: 404 })
    }

    if (session!.user.role === "ADMIN" && cliente.empresaId !== session!.user.empresaId) {
        return NextResponse.json({ error: "Acesso negado." }, { status: 403 })
    }

    try {
        const { grupo, vinculo, criado } = await prisma.$transaction(async (tx) => {
            const grupo = await tx.grupoWhatsapp.upsert({
                where: { groupIdWhatsapp: groupIdWhatsapp.trim() },
                update: { nomeGrupo: nomeGrupo.trim(), ativo: true, deletedAt: null },
                create: {
                    groupIdWhatsapp: groupIdWhatsapp.trim(),
                    nomeGrupo: nomeGrupo.trim(),
                },
            })
            const existente = await tx.clienteGrupo.findUnique({
                where: {
                    clienteId_grupoId: { clienteId, grupoId: grupo.id },
                },
            })
            const vinculo = await tx.clienteGrupo.upsert({
                where: {
                    clienteId_grupoId: { clienteId, grupoId: grupo.id },
                },
                update: typeof isentoComplementoTaxaMin === "boolean"
                    ? { isentoComplementoTaxaMin }
                    : {},
                create: {
                    clienteId,
                    grupoId: grupo.id,
                    isentoComplementoTaxaMin: isentoComplementoTaxaMin ?? false,
                },
            })
            return { grupo, vinculo, criado: !existente }
        })

        if (criado) {
            const ip = await getIp()
            await registrarAuditoria({
                usuarioId: session!.user.id,
                tabelaAfetada: "cliente_grupos",
                registroId: vinculo.id,
                acao: "CREATE",
                dadosAntes: null,
                dadosDepois: {
                    clienteId,
                    grupoId: grupo.id,
                    groupIdWhatsapp: grupo.groupIdWhatsapp,
                    isentoComplementoTaxaMin: vinculo.isentoComplementoTaxaMin,
                },
                ipOrigem: ip,
            })
        }

        return NextResponse.json(
            { ...grupo, grupoId: grupo.id, id: vinculo.id, isentoComplementoTaxaMin: vinculo.isentoComplementoTaxaMin },
            { status: criado ? 201 : 200 }
        )
    } catch (error) {
        console.error("Erro ao vincular grupo ao cliente:", error)
        return NextResponse.json({ error: "Erro ao vincular grupo." }, { status: 500 })
    }
}

export async function GET(
    req: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    const { erro, session } = await verificarPermissao()
    if (erro) return erro

    const { id: clienteId } = await params

    const cliente = await prisma.cliente.findUnique({ where: { id: clienteId } })
    if (!cliente || cliente.deletedAt) {
        return NextResponse.json({ error: "Cliente não encontrado." }, { status: 404 })
    }

    if (session!.user.role === "ADMIN" && cliente.empresaId !== session!.user.empresaId) {
        return NextResponse.json({ error: "Acesso negado." }, { status: 403 })
    }

    const vinculos = await prisma.clienteGrupo.findMany({
        where: { clienteId, grupo: { deletedAt: null } },
        orderBy: { createdAt: "asc" },
        include: { grupo: true },
    })

    return NextResponse.json(vinculos.map(({ grupo, ...vinculo }) => ({
        ...grupo,
        ...vinculo,
        grupoId: grupo.id,
        id: vinculo.id,
    })))
}