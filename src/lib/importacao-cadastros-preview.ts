import { createHash } from "node:crypto"
import { prisma } from "@/lib/prisma"
import { Prisma } from "@/generated/prisma/client"
import {
    CadastrosImportados,
    normalizarNomeImportacao,
} from "@/lib/importacao-cadastros"

export interface ClienteCorrespondencia {
    id: string
    nome: string
    documento: string | null
    ativo: boolean
}

export interface GrupoCorrespondencia {
    cacheId: string
    groupIdWhatsapp: string
    nomeGrupo: string
    visivelParaVinculo: boolean
    grupoExistente: {
        id: string
        nomeGrupo: string
        ativo: boolean
        excluido: boolean
    } | null
}

export interface CidadeCorrespondencia {
    id: string
    nome: string
    uf: string
}

export interface FrigorificoCorrespondencia {
    id: string
    nome: string
    cidadeId: string
}

export interface PreviaImportacao {
    empresaId: string
    clientes: Array<{
        chave: string
        idOrigem: string
        nome: string
        requerRevisao: boolean
        correspondencias: ClienteCorrespondencia[]
    }>
    grupos: Array<{
        chave: string
        nome: string
        estado: string | null
        correspondencias: GrupoCorrespondencia[]
    }>
    frigorificos: Array<{
        chave: string
        nome: string
        cidade: string
        uf: string
        cidades: CidadeCorrespondencia[]
        correspondencias: FrigorificoCorrespondencia[]
    }>
    vinculos: CadastrosImportados["vinculos"]
    problemas: CadastrosImportados["problemas"]
}

type ClienteDb = Pick<
    Prisma.TransactionClient,
    "cliente" | "evolutionGrupoCache" | "grupoWhatsapp" | "cidade" | "frigorifico"
>

export async function criarPreviaImportacao(
    dados: CadastrosImportados,
    empresaId: string,
    db: ClienteDb = prisma,
): Promise<PreviaImportacao> {
    const [clientesExistentes, cacheGrupos, cidades] = await Promise.all([
        db.cliente.findMany({
            where: { empresaId, deletedAt: null },
            orderBy: [{ nomeProdutor: "asc" }, { id: "asc" }],
            select: { id: true, nomeProdutor: true, documento: true, ativo: true },
        }),
        db.evolutionGrupoCache.findMany({
            orderBy: [{ nomeGrupo: "asc" }, { id: "asc" }],
            select: { id: true, groupIdWhatsapp: true, nomeGrupo: true, visivelParaVinculo: true },
        }),
        db.cidade.findMany({
            where: { estado: { uf: { in: [...new Set(dados.frigorificos.map((item) => item.uf))] } } },
            orderBy: [{ estadoId: "asc" }, { nome: "asc" }, { id: "asc" }],
            select: { id: true, nome: true, estado: { select: { uf: true } } },
        }),
    ])

    const gruposCachePorNome = new Map<string, typeof cacheGrupos>()
    for (const grupo of cacheGrupos) {
        const key = normalizarNomeImportacao(grupo.nomeGrupo)
        const current = gruposCachePorNome.get(key) ?? []
        current.push(grupo)
        gruposCachePorNome.set(key, current)
    }

    const idsGruposCache = dados.grupos.flatMap((grupo) =>
        (gruposCachePorNome.get(normalizarNomeImportacao(grupo.nome)) ?? [])
            .map((cache) => cache.groupIdWhatsapp),
    )
    const gruposExistentes = await db.grupoWhatsapp.findMany({
        where: { groupIdWhatsapp: { in: [...new Set(idsGruposCache)] } },
        select: { id: true, groupIdWhatsapp: true, nomeGrupo: true, ativo: true, deletedAt: true },
    })
    const gruposExistentesPorId = new Map(
        gruposExistentes.map((grupo) => [grupo.groupIdWhatsapp, grupo]),
    )

    const cidadesPorNomeUf = new Map<string, CidadeCorrespondencia[]>()
    for (const cidade of cidades) {
        const key = `${cidade.estado.uf}\u0000${normalizarNomeImportacao(cidade.nome)}`
        const current = cidadesPorNomeUf.get(key) ?? []
        current.push({ id: cidade.id, nome: cidade.nome, uf: cidade.estado.uf })
        cidadesPorNomeUf.set(key, current)
    }

    const cidadesRelacionadas = dados.frigorificos.flatMap((frigorifico) =>
        cidadesPorNomeUf.get(`${frigorifico.uf}\u0000${normalizarNomeImportacao(frigorifico.cidade)}`) ?? [],
    )
    const frigorificosExistentes = await db.frigorifico.findMany({
        where: { cidadeId: { in: [...new Set(cidadesRelacionadas.map((cidade) => cidade.id))] }, deletedAt: null },
        orderBy: [{ nome: "asc" }, { id: "asc" }],
        select: { id: true, nome: true, cidadeId: true },
    })

    return {
        empresaId,
        clientes: dados.clientes.map((cliente) => ({
            ...cliente,
            correspondencias: clientesExistentes
                .filter((existente) =>
                    normalizarNomeImportacao(existente.nomeProdutor) === normalizarNomeImportacao(cliente.nome),
                )
                .map((existente) => ({
                    id: existente.id,
                    nome: existente.nomeProdutor,
                    documento: existente.documento,
                    ativo: existente.ativo,
                })),
        })),
        grupos: dados.grupos.map((grupo) => ({
            chave: grupo.chave,
            nome: grupo.nome,
            estado: grupo.estado,
            correspondencias: (gruposCachePorNome.get(normalizarNomeImportacao(grupo.nome)) ?? [])
                .map((cache) => {
                    const existente = gruposExistentesPorId.get(cache.groupIdWhatsapp)
                    return {
                        cacheId: cache.id,
                        groupIdWhatsapp: cache.groupIdWhatsapp,
                        nomeGrupo: cache.nomeGrupo,
                        visivelParaVinculo: cache.visivelParaVinculo,
                        grupoExistente: existente
                            ? {
                                id: existente.id,
                                nomeGrupo: existente.nomeGrupo,
                                ativo: existente.ativo,
                                excluido: existente.deletedAt !== null,
                            }
                            : null,
                    }
                }),
        })),
        frigorificos: dados.frigorificos.map((frigorifico) => {
            const cidadesCorrespondentes = cidadesPorNomeUf.get(
                `${frigorifico.uf}\u0000${normalizarNomeImportacao(frigorifico.cidade)}`,
            ) ?? []
            const cidadeIds = new Set(cidadesCorrespondentes.map((cidade) => cidade.id))
            return {
                ...frigorifico,
                cidades: cidadesCorrespondentes,
                correspondencias: frigorificosExistentes
                    .filter((existente) =>
                        cidadeIds.has(existente.cidadeId)
                        && normalizarNomeImportacao(existente.nome) === normalizarNomeImportacao(frigorifico.nome),
                    )
                    .map(({ id, nome, cidadeId }) => ({ id, nome, cidadeId })),
            }
        }),
        vinculos: dados.vinculos,
        problemas: dados.problemas,
    }
}

export function fingerprintPreviaImportacao(previa: PreviaImportacao) {
    return createHash("sha256").update(JSON.stringify(previa)).digest("hex")
}
