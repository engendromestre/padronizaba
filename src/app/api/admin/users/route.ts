import { NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { parsePaginationParams, toPaginatedResponse } from "@/lib/pagination"
import { prisma } from "@/lib/prisma"
import { enviarEmailConvite } from "@/lib/mailer"
import crypto from "crypto"

export async function POST(req: Request) {
    try {
        // 🔐 1. Verifica sessão
        const session = await auth()
        if (!session?.user) {
            return NextResponse.json({ error: "Não autorizado" }, { status: 401 })
        }

        // 🛡️ 2. Apenas SUPER_ADMIN e ADMIN podem convidar
        const temPermissao = ["SUPER_ADMIN"].includes(session.user.role)
        if (!temPermissao) {
            return NextResponse.json({ error: "Acesso negado. Nível de permissão insuficiente." }, { status: 403 })
        }

        const body = await req.json()
        const { email, nome, role, empresaId, clienteId } = body

        if (!email || !nome || !role) {
            return NextResponse.json({ error: "Campos obrigatórios ausentes" }, { status: 400 })
        }

        // 🏢 3. E-mail já cadastrado?
        const usuarioExistente = await prisma.user.findUnique({ where: { email } })
        if (usuarioExistente) {
            return NextResponse.json({ error: "Este e-mail já está cadastrado no sistema." }, { status: 400 })
        }

        // 🔑 4. Gera token de ativação
        const activationToken = crypto.randomBytes(32).toString("hex")
        const tokenExpiry = new Date(Date.now() + 48 * 60 * 60 * 1000)

        // 💾 5. Cria usuário pendente
        const senhaProvisoriaHash = crypto.randomUUID()
        await prisma.user.create({
            data: {
                email,
                nome,
                role,
                senhaHash: senhaProvisoriaHash,
                empresaId: empresaId || null,
                clienteId: clienteId || null,
                ativo: false,
                emailVerifiedAt: null,
                invitedBy: session.user.id,
                activationToken,
                tokenExpires: tokenExpiry,
            },
        })

        // 🔗 6. Monta link de ativação
        const linkAtivacao = `${process.env.NEXTAUTH_URL}/convite/${activationToken}`

        // 📧 7. Envia e-mail via Resend (não bloqueia em caso de falha — usuário já foi criado)
        try {
            await enviarEmailConvite({
                para: email,
                nomeConvidado: nome,
                nomeQuemConvidou: session.user.name ?? "Administrador",
                role,
                linkAtivacao,
            })
        } catch (emailError) {
            // Log do erro mas retorna sucesso — o admin pode copiar o link manualmente
            console.error("[Convite] Usuário criado mas e-mail falhou:", emailError)
            return NextResponse.json({
                success: true,
                emailEnviado: false,
                message: "Usuário criado, mas o e-mail não pôde ser enviado. Use o link abaixo.",
                linkAtivacao,
            })
        }

        return NextResponse.json({
            success: true,
            emailEnviado: true,
            message: "Convite enviado com sucesso!",
            linkAtivacao, // Sempre retorna como fallback para o admin copiar
        })

    } catch (error) {
        console.error("Erro na rota de convite:", error)
        return NextResponse.json({ error: "Erro interno no servidor" }, { status: 500 })
    }
}

export async function GET(req: Request) {
    try {
        const session = await auth()
        if (!session?.user) {
            return NextResponse.json({ error: "Não autorizado" }, { status: 401 })
        }

        if (!["SUPER_ADMIN", "ADMIN"].includes(session.user.role)) {
            return NextResponse.json({ error: "Acesso negado." }, { status: 403 })
        }

        const filtro = session.user.role === "SUPER_ADMIN"
            ? {}
            : { empresaId: session.user.empresaId! }

        const { searchParams } = new URL(req.url)
        const pagination = parsePaginationParams(searchParams)
        if (pagination.requested && !pagination.valid) {
            return NextResponse.json({ error: "Parâmetros de paginação inválidos." }, { status: 400 })
        }

        const search = searchParams.get("search")?.trim() ?? ""
        const roleParam = searchParams.get("role")?.trim() ?? ""
        const roles = ["SUPER_ADMIN", "ADMIN", "CONSULTOR", "CLIENTE"] as const
        const role = roles.find((item) => item === roleParam)
        const ativoParam = searchParams.get("ativo")
        const matchingRoles = search
            ? roles.filter((item) => item.toLowerCase().includes(search.toLowerCase()))
            : []
        if (roleParam && !role) {
            return NextResponse.json({ error: "Filtro de perfil inválido." }, { status: 400 })
        }
        if (ativoParam && ativoParam !== "true" && ativoParam !== "false") {
            return NextResponse.json({ error: "Filtro de status inválido." }, { status: 400 })
        }
        const paginada = pagination.requested || searchParams.has("search")
            || searchParams.has("role") || searchParams.has("ativo")
        const usuarios = await prisma.user.findMany({
            where: {
                ...filtro,
                deletedAt: null,
                ...(search ? {
                    OR: [
                        { nome: { contains: search, mode: "insensitive" } },
                        { email: { contains: search, mode: "insensitive" } },
                        ...(matchingRoles.length ? [{ role: { in: matchingRoles } }] : []),
                    ],
                } : {}),
                ...(role ? { role } : {}),
                ...(ativoParam === "true" || ativoParam === "false" ? { ativo: ativoParam === "true" } : {}),
            },
            select: {
                id: true,
                nome: true,
                email: true,
                role: true,
                ativo: true,
                emailVerifiedAt: true,
                createdAt: true,
            },
            orderBy: [{ createdAt: "desc" }, { id: "asc" }],
            ...(paginada ? { skip: pagination.offset, take: pagination.limit + 1 } : {}),
        })

        return NextResponse.json(paginada ? toPaginatedResponse(usuarios, pagination.limit) : usuarios)
    } catch (error) {
        console.error("Erro ao listar usuários:", error)
        return NextResponse.json({ error: "Erro interno." }, { status: 500 })
    }
}