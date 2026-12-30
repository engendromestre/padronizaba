import { auth } from "@/lib/auth"
import { PREFIXO_GRUPO_CACHE } from "@/lib/grupos-consulta"
import { prisma } from "@/lib/prisma"
import { NextResponse } from "next/server"

export async function GET() {
    const session = await auth()
    if (!session?.user || !["SUPER_ADMIN", "ADMIN", "CONSULTOR"].includes(session.user.role)) {
        return NextResponse.json({ error: "Acesso negado." }, { status: 403 })
    }

    const grupos = await prisma.evolutionGrupoCache.findMany({
        where: { visivelParaVinculo: true },
        select: { id: true, nomeGrupo: true, groupIdWhatsapp: true },
        orderBy: { nomeGrupo: "asc" },
    })
    return NextResponse.json(grupos.map((grupo) => ({
        ...grupo,
        id: `${PREFIXO_GRUPO_CACHE}${grupo.id}`,
    })))
}
