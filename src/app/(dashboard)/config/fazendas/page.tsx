import { auth } from "@/lib/auth"
import { filtroClientes, filtroFazendas } from "@/lib/permissoes"
import { DEFAULT_PAGE_SIZE, toPaginatedResponse } from "@/lib/pagination"
import { prisma } from "@/lib/prisma"
import { redirect } from "next/navigation"
import { FazendasClient } from "./_components/FazendasClient"

export const dynamic = "force-dynamic"

export default async function FazendasPage() {
    const session = await auth()
    if (!session?.user) redirect("/login")

    if (!["SUPER_ADMIN", "ADMIN"].includes(session.user.role)) {
        redirect("/dashboard")
    }

    const [fazendasQuery, clientes, estados] = await Promise.all([
        prisma.fazenda.findMany({
            where: {
                ...filtroFazendas(session.user),
                deletedAt: null,
            },
            include: {
                clientes: {
                    where: {
                        cliente: {
                            deletedAt: null,
                            ...(session.user.role === "ADMIN" ? { empresaId: session.user.empresaId ?? "" } : {}),
                        },
                    },
                    include: { cliente: { select: { id: true, nomeProdutor: true } } },
                },
                cidade: { select: { nome: true, estado: { select: { id: true, uf: true } } } },
                _count: { select: { consultas: true } },
            },
            orderBy: [{ nome: "asc" }, { id: "asc" }],
            take: DEFAULT_PAGE_SIZE + 1,
        }),
        prisma.cliente.findMany({
            where: {
                ...filtroClientes(session.user),
                deletedAt: null,
            },
            select: {
                id: true,
                nomeProdutor: true,
                documento: true,
                empresa: { select: { nome: true } },
            },
            orderBy: { nomeProdutor: "asc" },
        }),
        prisma.estado.findMany({
            orderBy: { nome: "asc" },
            select: { id: true, nome: true, uf: true },
        }),
    ])

    const paginaInicial = toPaginatedResponse(fazendasQuery, DEFAULT_PAGE_SIZE)
    const initialData = paginaInicial.data.map((f) => ({
        ...f,
        createdAt: f.createdAt.toISOString(),
    }))

    return (
        <FazendasClient
            initialData={initialData}
            initialHasMore={paginaInicial.hasMore}
            clientes={clientes}
            estados={estados}
        />
    )
}
