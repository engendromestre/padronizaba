// @vitest-environment jsdom
import { createElement } from "react"
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, expect, it } from "vitest"
import { Etapa6Confirmacao } from "@/app/(dashboard)/consulta/_components/form/Etapa6Confirmacao"
import { calcularTotais, consultaSchema } from "@/lib/schemas/consulta"

afterEach(cleanup)

it("identifica a fazenda homônima selecionada no resumo", () => {
    const consulta = consultaSchema.parse({
        clienteId: "cliente-1", fazendaId: "fazenda-1", grupoWhatsappId: ["grupo-1"],
        frigorificoId: "frigo-1", categoriaAnimalId: "categoria-1", dataAbate: "2026-01-01",
        qtdAnimais: 1, sexoLote: "MACHO", pesoVivoKg: 500, pesoTotalLoteKg: 250, pesoCarcacaKg: 250,
        dentes0: 1, dentes2: 0, dentes4: 0, dentes6: 0, dentes8: 0,
        gordura1: 0, gordura2: 0, gordura3: 1, gordura4: 0, gordura5: 0,
        bezerrosP: 0, bezerrosM: 0, bezerrosG: 0,
    })
    const cidade = { nome: "Salvador", estado: { uf: "BA" } }
    render(createElement(Etapa6Confirmacao, {
        dados: { ...consulta, ...calcularTotais(consulta) },
        clientes: [{
            id: "cliente-1", nomeProdutor: "Cliente", grupos: [],
            fazendas: [{ id: "fazenda-1", nome: "Santa Rita", cidade }, { id: "fazenda-2", nome: "Santa Rita", cidade }],
        }],
        frigorificos: [], categorias: [], gruposParceria: [],
    }))
    expect(screen.getByText("Santa Rita — Código enda-1 · Salvador/BA")).toBeTruthy()
})
