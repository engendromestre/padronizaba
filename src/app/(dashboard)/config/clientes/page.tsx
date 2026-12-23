import { auth } from "@/lib/auth"
import { DEFAULT_PAGE_SIZE, toPaginatedResponse } from "@/lib/pagination"
import { prisma } from "@/lib/prisma"
import { redirect } from "next/navigation"
import { ClientesClient } from "./_components/ClientesClient"

export const dynamic = "force-dynamic"

export default async function ClientesPage() {
    const session = await auth()

    if (!session?.user) redirect("/login")

    if (!session?.user || !["SUPER_ADMIN", "ADMIN"].includes(session.user.role)) {
        redirect("/dashboard")
    }

    const isSuperAdmin = session.user.role === "SUPER_ADMIN"
    const isAdmin = session.user.role === "ADMIN"

    const where = isSuperAdmin
        ? { deletedAt: null }
        : { empresaId: session.user.empresaId ?? "", deletedAt: null }

    const [clientesQuery, empresas] = await Promise.all([
        prisma.cliente.findMany({
            where,
            include: {
                empresa: { select: { nome: true } },
                _count: { // 💡 Inserido aqui para alimentar a coluna "Vínculos"
                    select: {
                        fazendas: { where: { fazenda: { deletedAt: null } } },
                        grupos: { where: { grupo: { deletedAt: null } } },
                        consultas: { where: { deletedAt: null } },
                    }
                }
            },
            orderBy: [{ nomeProdutor: "asc" }, { id: "asc" }],
            take: DEFAULT_PAGE_SIZE + 1,
        }),
        prisma.empresa.findMany({
            where: isSuperAdmin ? undefined : { id: session.user.empresaId ?? "" },
            orderBy: { nome: "asc" },
            select: { id: true, nome: true },
        }),
    ])

    const paginaInicial = toPaginatedResponse(clientesQuery, DEFAULT_PAGE_SIZE)

    // Serializa as datas para o componente cliente.
    const clientesSerializados = paginaInicial.data.map(cliente => ({
        ...cliente,
        createdAt: cliente.createdAt.toISOString(),
        updatedAt: cliente.updatedAt.toISOString(),
        _count: cliente._count ?? { fazendas: 0, grupos: 0, consultas: 0 }
    }))

    return (
        <ClientesClient
            initialClientes={clientesSerializados}
            initialHasMore={paginaInicial.hasMore}
            empresas={empresas}
            isSuperAdmin={isSuperAdmin}
            isAdmin={isAdmin}
        />
    )
}