import { auth } from "@/lib/auth"
import {
    ErroRequisicaoImportacao,
    lerUploadImportacao,
    verificarEmpresaImportacao,
} from "@/lib/importacao-cadastros-http"
import { PlanilhaInvalidaError, lerPlanilhaCadastros, normalizarNomeImportacao } from "@/lib/importacao-cadastros"
import {
    criarPreviaImportacao,
    fingerprintPreviaImportacao,
    PreviaImportacao,
} from "@/lib/importacao-cadastros-preview"
import { prisma } from "@/lib/prisma"
import { registrarAuditoria } from "@/lib/auditoria"
import { headers } from "next/headers"
import { NextResponse } from "next/server"

export const runtime = "nodejs"

type EscolhasImportacao = {
    clientes: Record<string, string>
    grupos: Record<string, string>
    frigorificos: Record<string, string>
}

function escolhasDoFormulario(value: FormDataEntryValue | null): EscolhasImportacao {
    if (typeof value !== "string") {
        throw new ErroRequisicaoImportacao("As escolhas da prévia são obrigatórias.", 400)
    }

    let parsed: unknown
    try {
        parsed = JSON.parse(value)
    } catch {
        throw new ErroRequisicaoImportacao("As escolhas da prévia são inválidas.", 400)
    }

    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new ErroRequisicaoImportacao("As escolhas da prévia são inválidas.", 400)
    }

    const result = {} as EscolhasImportacao
    for (const key of ["clientes", "grupos", "frigorificos"] as const) {
        const values = (parsed as Record<string, unknown>)[key]
        if (!values || typeof values !== "object" || Array.isArray(values)) {
            throw new ErroRequisicaoImportacao("As escolhas da prévia são inválidas.", 400)
        }
        const entries = Object.entries(values)
        if (!entries.every(([, action]) => typeof action === "string")) {
            throw new ErroRequisicaoImportacao("As escolhas da prévia são inválidas.", 400)
        }
        result[key] = Object.fromEntries(entries) as Record<string, string>
    }
    return result
}

function escolhaPara<T extends { chave: string }>(
    key: string,
    row: T,
    items: Array<T & { correspondencias: unknown[] }>,
    choices: Record<string, string>,
    defaultAction: string | null,
) {
    const action = choices[row.chave] ?? defaultAction
    if (action === null) {
        throw new ErroRequisicaoImportacao(
            `Resolva a correspondência da linha ${row.chave} antes de confirmar.`,
            400,
        )
    }
    if (!items.some((item) => item.chave === row.chave)) {
        throw new ErroRequisicaoImportacao(`Linha desconhecida na seleção de ${key}.`, 400)
    }
    return action
}

function assertOnlyKnownChoices(
    choices: Record<string, string>,
    validKeys: Set<string>,
    label: string,
) {
    if (Object.keys(choices).some((key) => !validKeys.has(key))) {
        throw new ErroRequisicaoImportacao(`A prévia de ${label} não corresponde à planilha enviada.`, 409)
    }
}

function isUniqueConstraintError(error: unknown) {
    return typeof error === "object"
        && error !== null
        && "code" in error
        && error.code === "P2002"
}

function getDefaultClienteChoice(row: PreviaImportacao["clientes"][number]) {
    if (row.correspondencias.length === 1) {
        return `existing:${row.correspondencias[0].id}`
    }
    return row.correspondencias.length === 0 && !row.requerRevisao ? "create" : null
}

function getDefaultGrupoChoice(row: PreviaImportacao["grupos"][number]) {
    const opcoes = row.correspondencias
    if (opcoes.length === 0) return "skip"
    if (opcoes.length === 1) {
        return opcoes[0].grupoExistente
            ? `existing:${opcoes[0].cacheId}`
            : `create:${opcoes[0].cacheId}`
    }
    return null
}

function getDefaultFrigorificoChoice(row: PreviaImportacao["frigorificos"][number]) {
    if (row.correspondencias.length === 1) {
        return `existing:${row.correspondencias[0].id}`
    }
    if (row.correspondencias.length > 0) return null
    return row.cidades.length === 1 ? `create:${row.cidades[0].id}` : "skip"
}

function validarEscolhas(previa: PreviaImportacao, escolhas: EscolhasImportacao) {
    assertOnlyKnownChoices(escolhas.clientes, new Set(previa.clientes.map((row) => row.chave)), "clientes")
    assertOnlyKnownChoices(escolhas.grupos, new Set(previa.grupos.map((row) => row.chave)), "grupos")
    assertOnlyKnownChoices(escolhas.frigorificos, new Set(previa.frigorificos.map((row) => row.chave)), "frigoríficos")

    const clientes = previa.clientes.map((row) => {
        const action = escolhaPara("clientes", row, previa.clientes, escolhas.clientes, getDefaultClienteChoice(row))
        if (action === "skip" || action === "create") return { row, action }
        const match = action.startsWith("existing:")
            ? row.correspondencias.find((candidate) => candidate.id === action.slice("existing:".length))
            : null
        if (!match) throw new ErroRequisicaoImportacao(`Correspondência inválida para o cliente "${row.nome}".`, 400)
        return { row, action, existingId: match.id }
    })

    const grupos = previa.grupos.map((row) => {
        const action = escolhaPara("grupos", row, previa.grupos, escolhas.grupos, getDefaultGrupoChoice(row))
        if (action === "skip") return { row, action }
        const [operation, cacheId] = action.split(":", 2)
        const match = row.correspondencias.find((candidate) => candidate.cacheId === cacheId)
        if (!match) throw new ErroRequisicaoImportacao(`Grupo do WhatsApp inválido: "${row.nome}".`, 400)
        if (operation === "create" && !match.grupoExistente) return { row, action, match }
        if (operation === "existing" && match.grupoExistente) {
            return { row, action, match, existingId: match.grupoExistente.id }
        }
        throw new ErroRequisicaoImportacao(`Ação inválida para o grupo "${row.nome}".`, 400)
    })

    const frigorificos = previa.frigorificos.map((row) => {
        const action = escolhaPara(
            "frigoríficos",
            row,
            previa.frigorificos,
            escolhas.frigorificos,
            getDefaultFrigorificoChoice(row),
        )
        if (action === "skip") return { row, action }
        const [operation, id] = action.split(":", 2)
        if (operation === "existing") {
            const match = row.correspondencias.find((candidate) => candidate.id === id)
            if (match) return { row, action, existingId: match.id }
        }
        if (operation === "create") {
            const cidade = row.cidades.find((candidate) => candidate.id === id)
            if (cidade) return { row, action, cidadeId: cidade.id }
        }
        throw new ErroRequisicaoImportacao(`Ação ou cidade inválida para o frigorífico "${row.nome}".`, 400)
    })

    return { clientes, grupos, frigorificos }
}

function getIp(ip: string | null) {
    return ip?.split(",")[0].trim() ?? null
}

export async function POST(request: Request) {
    const session = await auth()
    if (!session?.user) {
        return NextResponse.json({ error: "Não autorizado." }, { status: 401 })
    }
    if (!["SUPER_ADMIN", "ADMIN"].includes(session.user.role)) {
        return NextResponse.json({ error: "Acesso negado." }, { status: 403 })
    }

    try {
        const formData = await request.formData()
        const upload = await lerUploadImportacao(formData)
        const expectedHash = String(formData.get("sha256") ?? "")
        if (!expectedHash || expectedHash !== upload.sha256) {
            throw new ErroRequisicaoImportacao("O arquivo mudou desde a prévia. Gere uma nova prévia.", 409)
        }
        const expectedFingerprint = String(formData.get("fingerprint") ?? "")
        if (!expectedFingerprint) {
            throw new ErroRequisicaoImportacao("Gere uma nova prévia antes de confirmar.", 400)
        }

        const empresaId = await verificarEmpresaImportacao(
            session.user,
            String(formData.get("empresaId") ?? ""),
        )
        const escolhas = escolhasDoFormulario(formData.get("escolhas"))
        const dados = await lerPlanilhaCadastros(upload.buffer)
        const resultado = await prisma.$transaction(async (tx) => {
            const importacaoExistente = await tx.importacaoCadastro.findUnique({
                where: { empresaId_arquivoSha256: { empresaId, arquivoSha256: upload.sha256 } },
                select: { id: true },
            })
            const previa = await criarPreviaImportacao(dados, empresaId, tx)
            if (fingerprintPreviaImportacao(previa) !== expectedFingerprint) {
                throw new ErroRequisicaoImportacao(
                    "Os cadastros disponíveis mudaram desde a prévia. Gere uma nova prévia.",
                    409,
                )
            }
            const resolvidas = validarEscolhas(previa, escolhas)
            if (
                !resolvidas.clientes.some((item) => item.action !== "skip")
                && !resolvidas.grupos.some((item) => item.action !== "skip")
                && !resolvidas.frigorificos.some((item) => item.action !== "skip")
            ) {
                throw new ErroRequisicaoImportacao("Nenhum cadastro foi selecionado para importar.", 400)
            }
            const clientesPorOrigem = new Map<string, string>()
            const gruposPorNome = new Map<string, string>()

            for (const item of resolvidas.clientes) {
                if (item.action.startsWith("existing:") && item.existingId) {
                    clientesPorOrigem.set(item.row.idOrigem, item.existingId)
                }
            }

            const clientesNovos = resolvidas.clientes.filter((item) => item.action === "create")
            const clientesCriados = clientesNovos.length
                ? await tx.cliente.createManyAndReturn({
                    data: clientesNovos.map(({ row }) => ({
                        empresaId,
                        nomeProdutor: row.nome,
                        documento: null,
                    })),
                    select: { id: true, nomeProdutor: true },
                })
                : []
            const clientesCriadosPorNome = new Map<string, string[]>()
            for (const cliente of clientesCriados) {
                const nome = normalizarNomeImportacao(cliente.nomeProdutor)
                const ids = clientesCriadosPorNome.get(nome) ?? []
                ids.push(cliente.id)
                clientesCriadosPorNome.set(nome, ids)
            }
            for (const { row } of clientesNovos) {
                const id = clientesCriadosPorNome.get(normalizarNomeImportacao(row.nome))?.shift()
                if (id) clientesPorOrigem.set(row.idOrigem, id)
            }

            const gruposSelecionados = resolvidas.grupos.filter((item) => item.action !== "skip")
            const idsCacheSelecionados = gruposSelecionados.map((item) => item.match!.cacheId)
            if (idsCacheSelecionados.length > 0) {
                await tx.evolutionGrupoCache.updateMany({
                    where: { id: { in: idsCacheSelecionados } },
                    data: { visivelParaVinculo: true },
                })
                await tx.grupoWhatsapp.updateMany({
                    where: {
                        id: {
                            in: gruposSelecionados.flatMap((item) =>
                                item.existingId ? [item.existingId] : [],
                            ),
                        },
                    },
                    data: { ativo: true, deletedAt: null },
                })
            }

            const gruposNovos = resolvidas.grupos.filter((item) => item.action.startsWith("create:"))
            const gruposOriginaisPorChave = new Map(dados.grupos.map((grupo) => [grupo.chave, grupo]))
            const gruposCriados = gruposNovos.length
                ? await tx.grupoWhatsapp.createManyAndReturn({
                    data: gruposNovos.map(({ row, match }) => {
                        const original = gruposOriginaisPorChave.get(row.chave)
                        if (!original || !match) {
                            throw new ErroRequisicaoImportacao("Não foi possível reconciliar os dados do grupo.", 409)
                        }
                        return {
                            groupIdWhatsapp: match.groupIdWhatsapp,
                            nomeGrupo: original.nome,
                            estado: original.estado,
                            responsavel: original.responsavel,
                            cobranca: original.cobranca,
                            precoKgCab: original.precoKgCab,
                            taxaMinima: original.taxaMinima,
                            cpfCnpjResponsavel: original.cpfCnpjResponsavel,
                            dadosNf: original.dadosNf,
                            condPagto: original.condPagto,
                        }
                    }),
                    select: { id: true, groupIdWhatsapp: true },
                })
                : []
            const gruposCriadosPorId = new Map(
                gruposCriados.map((grupo) => [grupo.groupIdWhatsapp, grupo.id]),
            )
            for (const item of resolvidas.grupos) {
                if (item.action === "skip") continue
                const id = item.existingId
                    ?? gruposCriadosPorId.get(item.match!.groupIdWhatsapp)
                if (id) gruposPorNome.set(normalizarNomeImportacao(item.row.nome), id)
            }

            const frigorificosNovos = resolvidas.frigorificos.filter((item) => item.action.startsWith("create:"))
            const frigorificosCriados = frigorificosNovos.length
                ? await tx.frigorifico.createManyAndReturn({
                    data: frigorificosNovos.map(({ row, cidadeId }) => ({
                        nome: row.nome,
                        cidadeId: cidadeId!,
                    })),
                    select: { id: true },
                })
                : []

            const links = dados.vinculos.flatMap((vinculo) => {
                const clienteId = clientesPorOrigem.get(vinculo.idClienteOrigem)
                const grupoId = gruposPorNome.get(normalizarNomeImportacao(vinculo.nomeGrupo))
                return clienteId && grupoId
                    ? [{
                        clienteId,
                        grupoId,
                        isentoComplementoTaxaMin: vinculo.isentoComplementoTaxaMin,
                    }]
                    : []
            })
            const vinculosCriados = links.length
                ? await tx.clienteGrupo.createMany({ data: links, skipDuplicates: true })
                : { count: 0 }

            const resumo = {
                clientesCriados: clientesCriados.length,
                clientesReutilizados: resolvidas.clientes.filter((item) => item.action.startsWith("existing:")).length,
                gruposCriados: gruposCriados.length,
                gruposReutilizados: resolvidas.grupos.filter((item) => item.action.startsWith("existing:")).length,
                frigorificosCriados: frigorificosCriados.length,
                frigorificosReutilizados: resolvidas.frigorificos.filter((item) => item.action.startsWith("existing:")).length,
                vinculosCriados: vinculosCriados.count,
                vinculosIgnorados: dados.vinculos.length - vinculosCriados.count,
                linhasComProblemas: dados.problemas.filter((item) => item.severidade === "erro").length,
                avisos: dados.problemas.filter((item) => item.severidade === "aviso").length,
            }
            const importacao = await tx.importacaoCadastro.upsert({
                where: {
                    empresaId_arquivoSha256: { empresaId, arquivoSha256: upload.sha256 },
                },
                create: {
                    empresaId,
                    usuarioId: session.user.id,
                    arquivoNome: upload.nome,
                    arquivoSha256: upload.sha256,
                    resumo,
                },
                update: { usuarioId: session.user.id, resumo },
                select: { id: true },
            })

            return { importacaoId: importacao.id, resumo, jaExistia: importacaoExistente !== null }
        }, { maxWait: 10_000, timeout: 30_000 })

        const headersList = await headers()
        await registrarAuditoria({
            usuarioId: session.user.id,
            tabelaAfetada: "importacoes_cadastros",
            registroId: resultado.importacaoId,
            acao: resultado.jaExistia ? "UPDATE" : "CREATE",
            dadosAntes: null,
            dadosDepois: { empresaId, ...resultado.resumo },
            ipOrigem: getIp(headersList.get("x-forwarded-for") ?? headersList.get("x-real-ip")),
        })

        return NextResponse.json(resultado, { status: 201 })
    } catch (error) {
        if (error instanceof ErroRequisicaoImportacao || error instanceof PlanilhaInvalidaError) {
            const status = error instanceof ErroRequisicaoImportacao ? error.status : 400
            return NextResponse.json({ error: error.message }, { status })
        }
        if (isUniqueConstraintError(error)) {
            return NextResponse.json(
                { error: "Um cadastro foi alterado durante a operação. Gere uma nova prévia e revise as correspondências." },
                { status: 409 },
            )
        }
        console.error("Erro ao confirmar importação de cadastros:", error)
        return NextResponse.json({ error: "Não foi possível concluir a importação." }, { status: 500 })
    }
}
