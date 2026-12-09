import { auth } from "@/lib/auth"
import { DEFAULT_PAGE_SIZE, toPaginatedResponse } from "@/lib/pagination"
import { prisma } from "@/lib/prisma"
import { redirect } from "next/navigation"
import { CategoriasClient } from "./_components/CategoriasClient"

export const dynamic = "force-dynamic"

export default async function CategoriasPage() {
    const session = await auth()
    if (!session?.user) redirect("/login")

    if (!["SUPER_ADMIN", "ADMIN"].includes(session.user.role)) {
        redirect("/admin")
    }

    const categorias = await prisma.categoriaAnimal.findMany({
        orderBy: [{ nome: "asc" }, { id: "asc" }],
        take: DEFAULT_PAGE_SIZE + 1,
        select: { id: true, nome: true, createdAt: true },
    })

    const paginaInicial = toPaginatedResponse(categorias, DEFAULT_PAGE_SIZE)
    const initialData = paginaInicial.data.map((c) => ({
        ...c,
        createdAt: c.createdAt.toISOString(),
    }))

    return <CategoriasClient initialData={initialData} initialHasMore={paginaInicial.hasMore} />
}
