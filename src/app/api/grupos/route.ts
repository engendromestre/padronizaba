import { prisma } from "@/lib/prisma"
import { auth } from "@/lib/auth"
import { filtroClientes } from "@/lib/permissoes"
import { NextResponse } from "next/server"

export async function GET() {
  const session = await auth()
  if (!session?.user) return new NextResponse("Unauthorized", { status: 401 })

  const habilitados = await prisma.evolutionGrupoCache.findMany({
    where: { visivelParaVinculo: true },
    select: { groupIdWhatsapp: true },
  })

  const clientes = await prisma.cliente.findMany({
    where: {
      ...filtroClientes(session.user),
      ativo: true,
      deletedAt: null,
    },
    include: {
      fazendas: {
        where: { fazenda: { deletedAt: null } },
        include: {
          fazenda: {
            include: { cidade: { select: { nome: true, estado: { select: { uf: true } } } } },
          },
        },
      },
      grupos: {
        where: { grupo: { ativo: true, deletedAt: null, groupIdWhatsapp: { in: habilitados.map((grupo) => grupo.groupIdWhatsapp) } } },
        include: {
          grupo: {
            select: { id: true, nomeGrupo: true, groupIdWhatsapp: true },
          },
        },
      },
    },
    orderBy: { nomeProdutor: "asc" },
  })

  return NextResponse.json(clientes.map(({ grupos, fazendas, ...cliente }) => ({
    ...cliente,
    fazendas: fazendas.map(({ fazenda }) => fazenda),
    grupos: grupos.map(({ grupo }) => grupo),
  })))
}