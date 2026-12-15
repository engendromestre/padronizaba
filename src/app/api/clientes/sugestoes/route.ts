import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { NextResponse } from "next/server"

export async function GET(req: Request) {
    const session = await auth()
    if (!session?.user) {
        return NextResponse.json({ error: "Não autorizado." }, { status: 401 })
    }

    if (!["SUPER_ADMIN", "ADMIN"].includes(session.user.role)) {
        return NextResponse.json({ error: "Acesso negado." }, { status: 403 })
    }

    const { searchParams } = new URL(req.url)
    const nome = searchParams.get("nome")?.trim() ?? ""
    if (nome.length < 2) return NextResponse.json([])

    const empresaId = session.user.role === "ADMIN"
        ? session.user.empresaId
        : searchParams.get("empresaId")

    const clientes = await prisma.cliente.findMany({
        where: {
            ...(empresaId ? { empresaId } : {}),
            deletedAt: null,
            nomeProdutor: { contains: nome, mode: "insensitive" },
        },
        select: {
            id: true,
            nomeProdutor: true,
            documento: true,
            ativo: true,
            empresa: { select: { nome: true } },
        },
        orderBy: [{ nomeProdutor: "asc" }, { id: "asc" }],
        take: 8,
    })

    return NextResponse.json(clientes)
}
