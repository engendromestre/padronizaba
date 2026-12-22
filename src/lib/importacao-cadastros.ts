import readXlsxFile from "read-excel-file/node"

export interface ProblemaImportacao {
    aba: string
    linha: number
    mensagem: string
    severidade: "erro" | "aviso"
}

export interface AbaPlanilha {
    sheet: string
    data: unknown[][]
}

export interface ClienteImportado {
    chave: string
    idOrigem: string
    nome: string
    requerRevisao: boolean
}

export interface GrupoImportado {
    chave: string
    nome: string
    estado: string | null
    responsavel: string | null
    cobranca: string | null
    precoKgCab: number | null
    taxaMinima: number | null
    cpfCnpjResponsavel: string | null
    dadosNf: string | null
    condPagto: string | null
}

export interface VinculoImportado {
    chave: string
    idClienteOrigem: string
    nomeCliente: string
    nomeGrupo: string
    isentoComplementoTaxaMin: boolean
}

export interface FrigorificoImportado {
    chave: string
    nome: string
    cidade: string
    uf: string
}

export interface CadastrosImportados {
    clientes: ClienteImportado[]
    grupos: GrupoImportado[]
    vinculos: VinculoImportado[]
    frigorificos: FrigorificoImportado[]
    problemas: ProblemaImportacao[]
}

export class PlanilhaInvalidaError extends Error {
    constructor(message: string) {
        super(message)
        this.name = "PlanilhaInvalidaError"
    }
}

const MAX_LINHAS_POR_ABA = 2_000
const ABAS_OBRIGATORIAS = ["CLIENTES", "GRUPOS_WPP", "VINC_CLI_GRU", "FRIGORIFICOS"]

export function normalizarNomeImportacao(value: string) {
    return value
        .normalize("NFKD")
        .replace(/\p{Diacritic}/gu, "")
        .trim()
        .replace(/\s+/g, " ")
        .toLocaleLowerCase("pt-BR")
}

function textoCelula(value: unknown) {
    if (value === null || value === undefined) return ""
    if (typeof value === "string") return value.trim()
    if (typeof value === "number" || typeof value === "boolean") return String(value).trim()
    if (value instanceof Date) return value.toISOString()
    if (typeof value === "object" && "result" in value) {
        const result = value.result
        return result === null || result === undefined ? "" : String(result).trim()
    }
    return String(value).trim()
}

function celula(row: readonly unknown[], column: number) {
    return textoCelula(row[column - 1])
}

function exigirAba(sheets: AbaPlanilha[], nome: string) {
    const sheet = sheets.find((item) => item.sheet.trim().toLocaleUpperCase("pt-BR") === nome)
    if (!sheet) throw new PlanilhaInvalidaError(`A aba "${nome}" não foi encontrada.`)
    return sheet
}

function exigirCabecalhos(sheet: AbaPlanilha, colunas: Array<[number, string]>) {
    const header = sheet.data[0] ?? []
    for (const [indice, esperado] of colunas) {
        const atual = celula(header, indice)
        if (normalizarNomeImportacao(atual) !== normalizarNomeImportacao(esperado)) {
            throw new PlanilhaInvalidaError(
                `Cabeçalho inválido na aba "${sheet.sheet}", coluna ${indice}. Esperado: "${esperado}".`,
            )
        }
    }
}

function linhasComConteudo(sheet: AbaPlanilha) {
    const rows = sheet.data.slice(1).flatMap((cells, index) =>
        cells.some((value) => textoCelula(value) !== "")
            ? [{ numero: index + 2, cells }]
            : [],
    )
    if (rows.length > MAX_LINHAS_POR_ABA) {
        throw new PlanilhaInvalidaError(
            `A aba "${sheet.sheet}" excede o limite de ${MAX_LINHAS_POR_ABA} linhas.`,
        )
    }
    return rows
}

function numeroCelula(value: unknown) {
    if (typeof value === "number") return Number.isFinite(value) ? value : null
    const text = textoCelula(value)
    if (!text) return null

    const normalized = text.includes(",")
        ? text.replace(/\./g, "").replace(",", ".")
        : text
    const number = Number(normalized)
    return Number.isFinite(number) ? number : null
}

function booleanoCelula(value: unknown) {
    if (typeof value === "boolean") return value
    const normalized = normalizarNomeImportacao(textoCelula(value))
    return ["sim", "true", "1", "x", "isento"].includes(normalized)
}

function lerFrigorificoCidade(value: string) {
    const match = value.trim().match(/^(.+?)\s*-\s*([A-Za-z]{2})$/)
    if (!match) return null
    return { cidade: match[1].trim(), uf: match[2].toLocaleUpperCase("pt-BR") }
}

function problema(
    problemas: ProblemaImportacao[],
    aba: string,
    linha: number,
    mensagem: string,
    severidade: ProblemaImportacao["severidade"] = "erro",
) {
    problemas.push({ aba, linha, mensagem, severidade })
}

export function mapearPlanilhaCadastros(sheets: AbaPlanilha[]): CadastrosImportados {
    for (const nome of ABAS_OBRIGATORIAS) exigirAba(sheets, nome)

    const clientesSheet = exigirAba(sheets, "CLIENTES")
    const gruposSheet = exigirAba(sheets, "GRUPOS_WPP")
    const vinculosSheet = exigirAba(sheets, "VINC_CLI_GRU")
    const frigorificosSheet = exigirAba(sheets, "FRIGORIFICOS")

    exigirCabecalhos(clientesSheet, [[1, "ID"], [2, "CLIENTE"]])
    exigirCabecalhos(gruposSheet, [
        [1, "GRUPO WPP"],
        [2, "ESTADO"],
        [3, "RESPONSÁVEL"],
        [4, "COBRANÇA"],
        [5, "PREÇO/CAB"],
        [6, "TAXA MÍN"],
        [7, "CPF/CNPJ"],
        [8, "Dados para NF"],
        [9, "COND. PAGTO"],
    ])
    exigirCabecalhos(vinculosSheet, [
        [1, "ID"],
        [3, "GRUPO WHATSAPP"],
        [4, "ISENTO COMPLEM. TAXA MÍN."],
        [5, "VÍNCULO"],
    ])
    exigirCabecalhos(frigorificosSheet, [[1, "FRIGORÍFICO"], [2, "CIDADE"]])

    const problemas: ProblemaImportacao[] = []
    const clientes: ClienteImportado[] = []
    const grupos: GrupoImportado[] = []
    const vinculos: VinculoImportado[] = []
    const frigorificos: FrigorificoImportado[] = []
    const clientesPorId = new Map<string, ClienteImportado>()
    const idsClientesAmbiguos = new Set<string>()
    const nomeClientePrimeiraLinha = new Map<string, { chave: string; linha: number }>()
    const gruposPorNome = new Map<string, GrupoImportado>()
    const nomesGruposAmbiguos = new Set<string>()
    const paresVinculos = new Set<string>()
    const frigorificosPorNomeCidade = new Map<string, FrigorificoImportado>()
    const nomesFrigorificosAmbiguos = new Set<string>()

    for (const row of linhasComConteudo(clientesSheet)) {
        const idOrigem = celula(row.cells, 1)
        const nome = celula(row.cells, 2)
        if (!idOrigem || !nome) {
            problema(problemas, clientesSheet.sheet, row.numero, "ID e nome do cliente são obrigatórios.")
            continue
        }
        if (idsClientesAmbiguos.has(idOrigem)) {
            problema(problemas, clientesSheet.sheet, row.numero, "ID de cliente repetido; resolva a duplicidade na planilha.")
            continue
        }

        const existingId = clientesPorId.get(idOrigem)
        if (existingId) {
            problema(problemas, clientesSheet.sheet, Number(existingId.chave.split(":").at(-1)), "ID de cliente repetido; as linhas com esse ID não serão importadas.")
            problema(problemas, clientesSheet.sheet, row.numero, "ID de cliente repetido; as linhas com esse ID não serão importadas.")
            idsClientesAmbiguos.add(idOrigem)
            clientesPorId.delete(idOrigem)
            const index = clientes.findIndex((cliente) => cliente.idOrigem === idOrigem)
            if (index >= 0) clientes.splice(index, 1)
            continue
        }

        const nomeKey = normalizarNomeImportacao(nome)
        const nomeAnterior = nomeClientePrimeiraLinha.get(nomeKey)
        if (nomeAnterior) {
            const clientePrincipal = clientes.find((item) => item.chave === nomeAnterior.chave)
            if (clientePrincipal) {
                clientesPorId.set(idOrigem, clientePrincipal)
                problema(
                    problemas,
                    clientesSheet.sheet,
                    row.numero,
                    `Nome já cadastrado na linha ${nomeAnterior.linha}; o ID ${idOrigem} será consolidado com o ID ${clientePrincipal.idOrigem}.`,
                    "aviso",
                )
                continue
            }
        }

        const cliente: ClienteImportado = {
            chave: `${clientesSheet.sheet}:${row.numero}`,
            idOrigem,
            nome,
            requerRevisao: false,
        }
        nomeClientePrimeiraLinha.set(nomeKey, { chave: cliente.chave, linha: row.numero })
        clientesPorId.set(idOrigem, cliente)
        clientes.push(cliente)
    }

    for (const row of linhasComConteudo(gruposSheet)) {
        const nome = celula(row.cells, 1)
        if (!nome) continue
        const nomeKey = normalizarNomeImportacao(nome)
        if (nomesGruposAmbiguos.has(nomeKey)) {
            problema(problemas, gruposSheet.sheet, row.numero, "Nome de grupo repetido; resolva a duplicidade na planilha.")
            continue
        }
        const existing = gruposPorNome.get(nomeKey)
        if (existing) {
            problema(problemas, gruposSheet.sheet, Number(existing.chave.split(":").at(-1)), "Nome de grupo repetido; nenhuma das linhas com esse nome será importada.")
            problema(problemas, gruposSheet.sheet, row.numero, "Nome de grupo repetido; nenhuma das linhas com esse nome será importada.")
            nomesGruposAmbiguos.add(nomeKey)
            gruposPorNome.delete(nomeKey)
            const index = grupos.findIndex((grupo) => normalizarNomeImportacao(grupo.nome) === nomeKey)
            if (index >= 0) grupos.splice(index, 1)
            continue
        }

        const precoKgCab = numeroCelula(row.cells[4])
        const taxaMinima = numeroCelula(row.cells[5])
        if (celula(row.cells, 5) && precoKgCab === null) {
            problema(problemas, gruposSheet.sheet, row.numero, "Preço por cabeça inválido.")
            continue
        }
        if (celula(row.cells, 6) && taxaMinima === null) {
            problema(problemas, gruposSheet.sheet, row.numero, "Taxa mínima inválida.")
            continue
        }

        const grupo: GrupoImportado = {
            chave: `${gruposSheet.sheet}:${row.numero}`,
            nome,
            estado: celula(row.cells, 2) || null,
            responsavel: celula(row.cells, 3) || null,
            cobranca: celula(row.cells, 4) || null,
            precoKgCab,
            taxaMinima,
            cpfCnpjResponsavel: celula(row.cells, 7) || null,
            dadosNf: celula(row.cells, 8) || null,
            condPagto: celula(row.cells, 9) || null,
        }
        gruposPorNome.set(nomeKey, grupo)
        grupos.push(grupo)
    }

    for (const row of linhasComConteudo(vinculosSheet)) {
        const idClienteOrigem = celula(row.cells, 1)
        const nomeCliente = celula(row.cells, 2)
        const nomeGrupo = celula(row.cells, 3)
        if (!idClienteOrigem && !nomeCliente && !nomeGrupo) continue
        if (!idClienteOrigem || !nomeGrupo) {
            problema(problemas, vinculosSheet.sheet, row.numero, "ID do cliente e grupo são obrigatórios no vínculo.")
            continue
        }
        if (idsClientesAmbiguos.has(idClienteOrigem) || !clientesPorId.has(idClienteOrigem)) {
            problema(problemas, vinculosSheet.sheet, row.numero, "O vínculo referencia um ID ausente ou ambíguo na aba CLIENTES.")
            continue
        }
        if (!gruposPorNome.has(normalizarNomeImportacao(nomeGrupo))) {
            problema(problemas, vinculosSheet.sheet, row.numero, "O vínculo referencia um grupo ausente ou ambíguo na aba GRUPOS_WPP.")
            continue
        }

        const clienteMestre = clientesPorId.get(idClienteOrigem)!
        if (
            nomeCliente
            && normalizarNomeImportacao(nomeCliente) !== normalizarNomeImportacao(clienteMestre.nome)
        ) {
            problema(
                problemas,
                vinculosSheet.sheet,
                row.numero,
                "O nome difere do cadastro mestre; o vínculo será associado pelo ID de origem.",
                "aviso",
            )
        }

        const idClientePrincipal = clienteMestre.idOrigem
        const pairKey = `${idClientePrincipal}\u0000${normalizarNomeImportacao(nomeGrupo)}`
        if (paresVinculos.has(pairKey)) {
            problema(problemas, vinculosSheet.sheet, row.numero, "Vínculo cliente-grupo repetido na planilha.")
            continue
        }
        paresVinculos.add(pairKey)
        vinculos.push({
            chave: `${vinculosSheet.sheet}:${row.numero}`,
            idClienteOrigem: idClientePrincipal,
            nomeCliente,
            nomeGrupo,
            isentoComplementoTaxaMin: booleanoCelula(row.cells[3]),
        })
    }

    for (const row of linhasComConteudo(frigorificosSheet)) {
        const nome = celula(row.cells, 1)
        const cidadeOrigem = celula(row.cells, 2)
        if (!nome && !cidadeOrigem) continue
        if (!nome || !cidadeOrigem) {
            problema(problemas, frigorificosSheet.sheet, row.numero, "Nome do frigorífico e cidade são obrigatórios.")
            continue
        }
        const cidade = lerFrigorificoCidade(cidadeOrigem)
        if (!cidade) {
            problema(problemas, frigorificosSheet.sheet, row.numero, "A cidade deve estar no formato \"NOME DA CIDADE - UF\".")
            continue
        }

        const nomeKey = `${normalizarNomeImportacao(nome)}\u0000${cidade.uf}\u0000${normalizarNomeImportacao(cidade.cidade)}`
        if (nomesFrigorificosAmbiguos.has(nomeKey)) {
            problema(problemas, frigorificosSheet.sheet, row.numero, "Frigorífico repetido na planilha.")
            continue
        }
        const existing = frigorificosPorNomeCidade.get(nomeKey)
        if (existing) {
            problema(problemas, frigorificosSheet.sheet, Number(existing.chave.split(":").at(-1)), "Frigorífico repetido; nenhuma das linhas será importada.")
            problema(problemas, frigorificosSheet.sheet, row.numero, "Frigorífico repetido; nenhuma das linhas será importada.")
            nomesFrigorificosAmbiguos.add(nomeKey)
            frigorificosPorNomeCidade.delete(nomeKey)
            const index = frigorificos.findIndex((item) =>
                `${normalizarNomeImportacao(item.nome)}\u0000${item.uf}\u0000${normalizarNomeImportacao(item.cidade)}` === nomeKey,
            )
            if (index >= 0) frigorificos.splice(index, 1)
            continue
        }
        const frigorifico: FrigorificoImportado = {
            chave: `${frigorificosSheet.sheet}:${row.numero}`,
            nome,
            cidade: cidade.cidade,
            uf: cidade.uf,
        }
        frigorificosPorNomeCidade.set(nomeKey, frigorifico)
        frigorificos.push(frigorifico)
    }

    return { clientes, grupos, vinculos, frigorificos, problemas }
}

export async function lerPlanilhaCadastros(buffer: Uint8Array): Promise<CadastrosImportados> {
    let sheets: Awaited<ReturnType<typeof readXlsxFile>>
    try {
        sheets = await readXlsxFile(buffer)
    } catch {
        throw new PlanilhaInvalidaError("O arquivo não é uma planilha XLSX válida.")
    }
    return mapearPlanilhaCadastros(sheets)
}
