import { describe, it, expect } from "vitest"
import { fazendaSchema } from "@/lib/validacoes/fazenda"
import { opcoesFazendas, validarRemocaoFazenda } from "@/lib/fazendas"


describe("fazendaSchema", () => {
    it("aceita payload válido", () => {
        const resultado = fazendaSchema.safeParse({
            nome: "Fazenda Boa Vista",
            clienteId: "cliente-1",
            cidadeId: "cidade-1",
        })
        expect(resultado.success).toBe(true)
    })

    it("rejeita nome vazio", () => {
        const resultado = fazendaSchema.safeParse({
            nome: "",
            clienteId: "cliente-1",
            cidadeId: "cidade-1",
        })
        expect(resultado.success).toBe(false)
    })

    it("rejeita sem clienteId", () => {
        const resultado = fazendaSchema.safeParse({
            nome: "Fazenda Teste",
            clienteId: "",
            cidadeId: "cidade-1",
        })
        expect(resultado.success).toBe(false)
    })

    it("aceita sem cidadeId", () => {
        const resultado = fazendaSchema.safeParse({
            nome: "Fazenda Teste",
            clienteId: "cliente-1",
        })
        expect(resultado.success).toBe(true)
    })

    it("aceita cidadeId nulo", () => {
        const resultado = fazendaSchema.safeParse({
            nome: "Fazenda Teste",
            clienteId: "cliente-1",
            cidadeId: null,
        })
        expect(resultado.success).toBe(true)
    })
})

describe("validarRemocaoFazenda", () => {
    it("bloqueia com 404 se a fazenda não existe", () => {
        expect(validarRemocaoFazenda(null)).toEqual({
            pode: false,
            motivo: "Fazenda não encontrada.",
            status: 404,
        })

    })

    it("bloqueia com 404 se a fazenda já está soft-deletada", () => {
        const resultado = validarRemocaoFazenda({ deletedAt: new Date(), _count: { consultas: 0 } })
        expect(resultado).toMatchObject({ pode: false, status: 404 })
    })

    it("bloqueia com 409 se há consultas vinculadas", () => {
        const resultado = validarRemocaoFazenda({ deletedAt: null, _count: { consultas: 3 } })
        expect(resultado).toMatchObject({ pode: false, status: 409 })
        if (!resultado.pode) expect(resultado.motivo).toContain("3 registro(s) de abate")
    })

    it("permite remoção quando não há consultas vinculadas", () => {
        expect(validarRemocaoFazenda({ deletedAt: null, _count: { consultas: 0 } })).toEqual({ pode: true })
    })
})

describe("identificação de fazendas homônimas", () => {
    it("mostra cidade e UF quando distinguem fazendas de mesmo nome", () => {
        const opcoes = opcoesFazendas([
            { id: "fazenda-1", nome: "Santa Rita", cidade: { nome: "Salvador", estado: { uf: "BA" } } },
            { id: "fazenda-2", nome: "Santa Rita", cidade: { nome: "Recife", estado: { uf: "PE" } } },
        ])
        expect(opcoes.map((opcao) => opcao.sublabel)).toEqual(["Salvador/BA", "Recife/PE"])
    })

    it("distingue localizações ausentes ou iguais, inclusive códigos com sufixos iguais", () => {
        const opcoes = opcoesFazendas([
            { id: "um-123456", nome: "Santa Rita", cidade: null, pendente: true },
            { id: "dois-123456", nome: "santa rita" },
            { id: "outro-123456", nome: "Santa Rita", cidade: { nome: "Salvador", estado: { uf: "BA" } } },
            { id: "quarto-123456", nome: "Santa Rita", cidade: { nome: "Salvador", estado: { uf: "BA" } } },
        ])
        expect(opcoes[0].sublabel).toContain("Localização não informada")
        expect(opcoes[1].sublabel).toContain("Localização indisponível")
        expect(opcoes[0].sublabel).toContain("Pendente de sincronização")
        expect(opcoes[2].sublabel).toContain("Salvador/BA")
        const codigos = opcoes.map((opcao) => opcao.sublabel.match(/Código ([^ ·]+)/)?.[1])
        expect(codigos.every(Boolean)).toBe(true)
        expect(new Set(codigos).size).toBe(4)
    })
})