import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { notFound, redirect } from "next/navigation"
import { ClienteDetalhesClient } from "../_components/ClienteDetalhesClient"

interface ClienteDetalhesPageProps {
    params: Promise<{ id: string }>
}

export default async function ClienteDetalhesPage({ params }: ClienteDetalhesPageProps) {
    const session = await auth()
    if (!session?.user) redirect("/login")
    if (!["SUPER_ADMIN", "ADMIN"].includes(session.user.role)) redirect("/dashboard")

    const { id } = await params
    const whereEmpresaCliente = session.user.role === "ADMIN"
        ? { empresaId: session.user.empresaId ?? "" }
        : {}
    const whereEmpresaLista = session.user.role === "ADMIN"
        ? { id: session.user.empresaId ?? "" }
        : {}

    const [cliente, estados, empresas] = await Promise.all([
        prisma.cliente.findFirst({
            where: { id, deletedAt: null, ...whereEmpresaCliente },
            include: {
                empresa: { select: { id: true, nome: true } },
                _count: {
                    select: {
                        fazendas: { where: { fazenda: { deletedAt: null } } },
                        grupos: { where: { grupo: { deletedAt: null } } },
                        consultas: { where: { deletedAt: null } },
                    },
                },
            },
        }),
        prisma.estado.findMany({
            orderBy: { nome: "asc" },
            select: { id: true, nome: true, uf: true },
        }),
        prisma.empresa.findMany({
            where: { deletedAt: null, ...whereEmpresaLista },
            orderBy: { nome: "asc" },
            select: { id: true, nome: true },
        }),
    ])

    if (!cliente) notFound()

    return (
        <ClienteDetalhesClient
            cliente={{
                ...cliente,
                createdAt: cliente.createdAt.toISOString(),
            }}
            estados={estados}
            empresas={empresas}
            isSuperAdmin={session.user.role === "SUPER_ADMIN"}
            isAdmin={session.user.role === "ADMIN"}
        />
    )
}
