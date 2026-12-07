import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { redirect } from "next/navigation"
import { FrigorifocosClient } from "./_components/FrigorificosClient"

export const dynamic = "force-dynamic"

const TAMANHO_PAGINA = 20

export default async function FrigorifocosPage() {
    const session = await auth()
    if (!session?.user) redirect("/login")

    if (!["SUPER_ADMIN", "ADMIN"].includes(session.user.role)) {
        redirect("/dashboard")
    }

    const frigorificos = await prisma.frigorifico.findMany({
        where: { deletedAt: null },
        orderBy: [{ nome: "asc" }, { id: "asc" }],
        take: TAMANHO_PAGINA + 1,
        select: {
            id: true,
            nome: true,
            cnpj: true,
            ativo: true,
            createdAt: true,
            cidade: {
                select: {
                    id: true,
                    nome: true,
                    estado: { select: { id: true, uf: true } },
                },
            },
        },
    })

    const initialData = frigorificos.slice(0, TAMANHO_PAGINA).map((f) => ({
        ...f,
        createdAt: f.createdAt.toISOString(),
    }))

    return (
        <FrigorifocosClient
            initialData={initialData}
            initialHasMore={frigorificos.length > TAMANHO_PAGINA}
        />
    )
}