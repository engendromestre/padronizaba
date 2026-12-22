import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { redirect } from "next/navigation"
import { ImportacaoCadastrosClient } from "./ImportacaoCadastrosClient"

export const dynamic = "force-dynamic"

export default async function ImportacaoCadastrosPage() {
    const session = await auth()
    if (!session?.user) redirect("/login")
    if (!["SUPER_ADMIN", "ADMIN"].includes(session.user.role)) redirect("/dashboard")

    const isSuperAdmin = session.user.role === "SUPER_ADMIN"
    const empresas = await prisma.empresa.findMany({
        where: isSuperAdmin
            ? { deletedAt: null, ativo: true }
            : { id: session.user.empresaId ?? "", deletedAt: null, ativo: true },
        select: { id: true, nome: true },
        orderBy: { nome: "asc" },
    })

    return (
        <ImportacaoCadastrosClient
            empresas={empresas}
            empresaIdInicial={session.user.empresaId ?? empresas[0]?.id ?? ""}
            isSuperAdmin={isSuperAdmin}
        />
    )
}
