import {
    AbaPlanilha,
    mapearPlanilhaCadastros,
    normalizarNomeImportacao,
    PlanilhaInvalidaError,
} from "@/lib/importacao-cadastros"
import { describe, expect, it } from "vitest"

const CLIENTES_HEADER = ["ID", "CLIENTE"]
const GRUPOS_HEADER = [
    "GRUPO WPP", "ESTADO", "RESPONSÁVEL", "COBRANÇA", "PREÇO/CAB",
    "TAXA MÍN", "CPF/CNPJ", "Dados para NF", "COND. PAGTO",
]
const VINCULOS_HEADER = ["ID", null, "GRUPO WHATSAPP", "ISENTO COMPLEM. TAXA MÍN.", "VÍNCULO"]
const FRIGORIFICOS_HEADER = ["FRIGORÍFICO", "CIDADE", "FRIGO/CIDADE", "COR"]

function criarAbas(overrides: {
    clientes?: unknown[][]
    grupos?: unknown[][]
    vinculos?: unknown[][]
    frigorificos?: unknown[][]
} = {}): AbaPlanilha[] {
    return [
        { sheet: "CLIENTES", data: [[...CLIENTES_HEADER], ...(overrides.clientes ?? [[1, "Produtor de Teste"]])] },
        {
            sheet: "GRUPOS_WPP",
            data: [
                [...GRUPOS_HEADER],
                ...(overrides.grupos ?? [["Grupo Teste", "BA", "Responsável", "Mensal", 2.5, 5, null, null, null]]),
            ],
        },
        {
            sheet: "VINC_CLI_GRU",
            data: [
                [...VINCULOS_HEADER],
                ...(overrides.vinculos ?? [[1, "Produtor de Teste", "Grupo Teste", true, "vinculado"]]),
            ],
        },
        {
            sheet: "FRIGORIFICOS",
            data: [
                [...FRIGORIFICOS_HEADER],
                ...(overrides.frigorificos ?? [["Frigorífico Teste", "Feira de Santana - BA", null, null]]),
            ],
        },
    ]
}

describe("mapearPlanilhaCadastros", () => {
    it("mapeia clientes, dados de grupos, vínculos e cidades no formato da planilha", () => {
        const result = mapearPlanilhaCadastros(criarAbas())

        expect(result.problemas).toEqual([])
        expect(result.clientes).toEqual([
            { chave: "CLIENTES:2", idOrigem: "1", nome: "Produtor de Teste", requerRevisao: false },
        ])
        expect(result.grupos[0]).toMatchObject({
            chave: "GRUPOS_WPP:2",
            nome: "Grupo Teste",
            estado: "BA",
            precoKgCab: 2.5,
            taxaMinima: 5,
        })
        expect(result.vinculos[0]).toMatchObject({
            idClienteOrigem: "1",
            nomeCliente: "Produtor de Teste",
            nomeGrupo: "Grupo Teste",
            isentoComplementoTaxaMin: true,
        })
        expect(result.frigorificos[0]).toMatchObject({
            nome: "Frigorífico Teste",
            cidade: "Feira de Santana",
            uf: "BA",
        })
    })

    it("mantém o vínculo pelo ID quando o nome diverge e avisa sobre a divergência", () => {
        const result = mapearPlanilhaCadastros(criarAbas({
            clientes: [[10, "Nome Atualizado"]],
            vinculos: [[10, "Nome Antigo", "Grupo Teste", false, "vinculado"]],
        }))

        expect(result.vinculos).toHaveLength(1)
        expect(result.clientes[0].requerRevisao).toBe(false)
        expect(result.problemas).toEqual([
            expect.objectContaining({ severidade: "aviso", aba: "VINC_CLI_GRU" }),
        ])
    })

    it("consolida clientes com o mesmo nome e preserva os vínculos dos IDs de origem", () => {
        const result = mapearPlanilhaCadastros(criarAbas({
            clientes: [[10, "Mesmo Nome"], [11, "Mesmo Nome"]],
            vinculos: [
                [10, "Mesmo Nome", "Grupo Teste", false, "vinculado"],
                [11, "Mesmo Nome", "Grupo Teste", false, "vinculado"],
            ],
        }))

        expect(result.clientes).toEqual([
            expect.objectContaining({ idOrigem: "10", nome: "Mesmo Nome", requerRevisao: false }),
        ])
        expect(result.vinculos).toHaveLength(1)
        expect(result.vinculos[0].idClienteOrigem).toBe("10")
        expect(result.problemas).toContainEqual(expect.objectContaining({
            aba: "CLIENTES",
            severidade: "aviso",
        }))
    })

    it("exclui IDs de cliente ambíguos e rejeita os vínculos dependentes", () => {
        const result = mapearPlanilhaCadastros(criarAbas({
            clientes: [[1, "Primeiro"], [1, "Segundo"]],
            vinculos: [[1, "Primeiro", "Grupo Teste", false, "vinculado"]],
        }))

        expect(result.clientes).toHaveLength(0)
        expect(result.vinculos).toHaveLength(0)
        expect(result.problemas.filter((item) => item.severidade === "erro")).toHaveLength(3)
    })

    it("não escolhe arbitrariamente entre grupos repetidos sem ID de origem", () => {
        const result = mapearPlanilhaCadastros(criarAbas({
            grupos: [
                ["Grupo Teste", "BA", null, null, null, null, null, null, null],
                ["Grupo Teste", "ES", null, null, null, null, null, null, null],
            ],
        }))

        expect(result.grupos).toHaveLength(0)
        expect(result.vinculos).toHaveLength(0)
        expect(result.problemas.some((item) => item.mensagem.includes("grupo ausente ou ambíguo"))).toBe(true)
    })

    it("rejeita cabeçalhos incompatíveis e normaliza nomes para reconciliação", () => {
        const sheets = criarAbas()
        sheets[0].data[0][1] = "PRODUTOR"

        expect(() => mapearPlanilhaCadastros(sheets)).toThrow(PlanilhaInvalidaError)
        expect(normalizarNomeImportacao("  João  da Silva ")).toBe("joao da silva")
    })

})
