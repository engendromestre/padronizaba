// @vitest-environment jsdom
import { createElement, useState } from "react"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { FormProvider, useForm } from "react-hook-form"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { ConsultaForm } from "@/lib/schemas/consulta"
import type { FazendaLocal } from "@/lib/offline/fazendasDb"
import type { FazendaIdentificacao } from "@/lib/fazendas"

const mocks = vi.hoisted(() => ({ salvar: vi.fn(), sincronizar: vi.fn() }))
vi.mock("@/lib/offline/fazendasDb", () => ({ salvarFazendaLocal: mocks.salvar }))
vi.mock("@/lib/offline/sincronizacao", () => ({ solicitarSincronizacao: mocks.sincronizar }))

import { Etapa1Identificacao } from "@/app/(dashboard)/consulta/_components/form/Etapa1Identificacao"

const idFazenda = "c104c067-c35f-41a6-a526-73953d43742d"
const grupo = { id: "grupo-1", nomeGrupo: "Grupo um", groupIdWhatsapp: "whatsapp-1" }

function Formulario({ fazendasIniciais = [], gruposIniciais = [grupo], gruposParceria = gruposIniciais }: {
    fazendasIniciais?: FazendaIdentificacao[], gruposIniciais?: typeof grupo[], gruposParceria?: typeof grupo[],
}) {
    const methods = useForm<ConsultaForm>({ defaultValues: { clienteId: "", fazendaId: "", frigorificoId: "", grupoWhatsappId: [] } })
    const [fazendas, setFazendas] = useState<FazendaIdentificacao[]>(fazendasIniciais)
    // React Hook Form declares children as a required prop.
    // eslint-disable-next-line react/no-children-prop
    return createElement(FormProvider<ConsultaForm>, { ...methods, children:
        createElement("form", null,
            createElement(Etapa1Identificacao, {
                usuarioId: "usuario-1",
                localidades: [{ id: "ba", nome: "Bahia", uf: "BA", cidades: [{ id: "ssa", nome: "Salvador" }] }],
                avisoLocalidades: "",
                gruposParceria,
                clientes: [
                    { id: "cliente-1", nomeProdutor: "Com grupo", fazendas, grupos: gruposIniciais },
                    { id: "cliente-2", nomeProdutor: "Sem grupo", fazendas: [{ id: "outra", nome: "Outra fazenda" }], grupos: [] },
                ],
                frigorificos: [
                    { id: "frigo-1", nome: "Frigorífico Azul", cidade: { nome: "Salvador", estado: { uf: "BA" } } },
                    { id: "frigo-2", nome: "Frigorífico Verde", cidade: { nome: "Recife", estado: { uf: "PE" } } },
                ],
                categorias: [],
                onFazendaSalva: (fazenda: FazendaLocal) => setFazendas([{ ...fazenda, pendente: true }]),
            }),
        ),
    })
}

beforeEach(() => {
    mocks.salvar.mockResolvedValue(undefined)
    mocks.sincronizar.mockResolvedValue(undefined)
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => [] }))
    vi.stubGlobal("matchMedia", vi.fn().mockReturnValue({ matches: false }))
    Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
        configurable: true,
        value: function (this: HTMLDialogElement) { this.setAttribute("open", "") },
    })
    vi.spyOn(crypto, "randomUUID").mockReturnValue(idFazenda)
})

afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    Reflect.deleteProperty(HTMLDialogElement.prototype, "showModal")
})

describe("identificação da consulta", () => {
    it("permite cliente com grupo e sem fazenda, cadastra e seleciona a nova fazenda", async () => {
        render(createElement(Formulario))
        fireEvent.click(screen.getByRole("button", { name: /Cliente \/ Produtor:/ }))
        expect(screen.getByText("Com grupo")).toBeTruthy()
        expect(screen.queryByText("Sem grupo")).toBeNull()
        fireEvent.click(screen.getByText("Com grupo"))
        fireEvent.click(screen.getByRole("button", { name: /Nova fazenda/i }))
        fireEvent.change(screen.getByPlaceholderText("Nome da fazenda"), { target: { value: "Fazenda Nova" } })
        fireEvent.click(screen.getByRole("button", { name: "Cadastrar" }))
        await waitFor(() => expect(mocks.salvar).toHaveBeenCalledWith(expect.objectContaining({
            id: idFazenda, clienteId: "cliente-1", nome: "Fazenda Nova", sincronizada: false,
        })))
        expect(screen.getByRole("button", { name: /Fazenda Origem: Fazenda Nova/ })).toBeTruthy()
        expect(screen.getByText(/pendente de sincronização/i)).toBeTruthy()
        expect(document.querySelector("form form")).toBeNull()
    })

    it("permite pesquisar o frigorífico", () => {
        render(createElement(Formulario))
        fireEvent.click(screen.getByRole("button", { name: /Frigorífico:/ }))
        fireEvent.change(screen.getByRole("searchbox", { name: "Buscar frigorífico" }), { target: { value: "Recife" } })
        expect(screen.getByText(/Frigorífico Verde/)).toBeTruthy()
        expect(screen.queryByText(/Frigorífico Azul/)).toBeNull()
        fireEvent.click(screen.getByText(/Frigorífico Verde/))
        expect(screen.getByRole("button", { name: /Frigorífico: Frigorífico Verde/ })).toBeTruthy()
    })

    it("avisa e permite remover um grupo que deixou de estar disponível", () => {
        const { rerender } = render(createElement(Formulario))
        fireEvent.click(screen.getByRole("button", { name: /Cliente \/ Produtor:/ }))
        fireEvent.click(screen.getByText("Com grupo"))
        expect(screen.getByText("Grupo um")).toBeTruthy()
        rerender(createElement(Formulario, { gruposIniciais: [] }))
        expect(screen.getByRole("alert").textContent).toContain("grupos selecionados não estão disponíveis")
        fireEvent.click(screen.getByRole("button", { name: "Remover grupos indisponíveis" }))
        expect(screen.queryByText("Um ou mais grupos selecionados não estão disponíveis.")).toBeNull()
    })

    it("permite adicionar grupo habilitado sem vínculo com os clientes acessíveis", () => {
        const externo = { id: "cache:outro", nomeGrupo: "Grupo parceiro", groupIdWhatsapp: "outro-whatsapp" }
        render(createElement(Formulario, { gruposParceria: [grupo, externo] }))
        fireEvent.click(screen.getByRole("button", { name: /Cliente \/ Produtor:/ }))
        fireEvent.click(screen.getByText("Com grupo"))
        fireEvent.click(screen.getByRole("button", { name: /Incluir grupo de parceria/ }))
        fireEvent.click(screen.getByRole("button", { name: "Grupo parceiro" }))
        expect(screen.getByText("Grupo parceiro")).toBeTruthy()
    })

    it("mantém o seletor visível com explicação quando não há outros grupos", () => {
        render(createElement(Formulario))
        fireEvent.click(screen.getByRole("button", { name: /Cliente \/ Produtor:/ }))
        fireEvent.click(screen.getByText("Com grupo"))
        fireEvent.click(screen.getByRole("button", { name: /Incluir grupo de parceria/ }))
        expect(screen.getByText("Nenhum outro grupo habilitado disponível.")).toBeTruthy()
    })

    it("preserva o grupo escolhido quando a cópia offline é atualizada", () => {
        const { rerender } = render(createElement(Formulario))
        fireEvent.click(screen.getByRole("button", { name: /Cliente \/ Produtor:/ }))
        fireEvent.click(screen.getByText("Com grupo"))
        rerender(createElement(Formulario, { gruposParceria: [{ ...grupo, id: "cache:novo" }] }))
        expect(screen.getByText("Grupo um")).toBeTruthy()
        expect(screen.queryByText("Um ou mais grupos selecionados não estão disponíveis.")).toBeNull()
        fireEvent.click(screen.getByRole("button", { name: /Incluir grupo de parceria/ }))
        expect(screen.getByText("Nenhum outro grupo habilitado disponível.")).toBeTruthy()
    })

    it("exibe e pesquisa a localização das homônimas e mantém a identificação selecionada", () => {
        render(createElement(Formulario, { fazendasIniciais: [
            { id: "fazenda-1", nome: "Santa Rita", cidade: { nome: "Salvador", estado: { uf: "BA" } } },
            { id: "fazenda-2", nome: "Santa Rita", cidade: { nome: "Recife", estado: { uf: "PE" } } },
            { id: "fazenda-3", nome: "Santa Rita", cidade: null },
        ] }))
        fireEvent.click(screen.getByRole("button", { name: /Cliente \/ Produtor:/ }))
        fireEvent.click(screen.getByText("Com grupo"))
        fireEvent.click(screen.getByRole("button", { name: /Fazenda Origem:/ }))
        expect(screen.getByText(/Código enda-3 · Localização não informada/)).toBeTruthy()
        fireEvent.change(screen.getByRole("searchbox", { name: "Buscar fazenda origem" }), { target: { value: "Recife" } })
        expect(screen.queryByText("Salvador/BA")).toBeNull()
        fireEvent.click(screen.getByRole("button", { name: /Santa Rita.*Recife\/PE/ }))
        expect(screen.getByText("Recife/PE")).toBeTruthy()
    })

    it("guarda a cidade selecionada na fazenda local", async () => {
        render(createElement(Formulario))
        fireEvent.click(screen.getByRole("button", { name: /Cliente \/ Produtor:/ }))
        fireEvent.click(screen.getByText("Com grupo"))
        fireEvent.click(screen.getByRole("button", { name: /Nova fazenda/i }))
        fireEvent.change(screen.getByPlaceholderText("Nome da fazenda"), { target: { value: "Santa Rita" } })
        fireEvent.click(screen.getByRole("button", { name: /Estado \(opcional\):/ }))
        fireEvent.click(await screen.findByRole("button", { name: "Bahia (BA)" }))
        fireEvent.click(screen.getByRole("button", { name: /Cidade \(opcional\):/ }))
        fireEvent.click(await screen.findByRole("button", { name: "Salvador" }))
        fireEvent.click(screen.getByRole("button", { name: "Cadastrar" }))
        await waitFor(() => expect(mocks.salvar).toHaveBeenCalledWith(expect.objectContaining({
            cidadeId: "ssa", cidade: { nome: "Salvador", estado: { uf: "BA" } },
        })))
        expect(screen.getByText(/Salvador\/BA/)).toBeTruthy()
    })

    it("mantém o diálogo aberto quando o armazenamento local falha", async () => {
        mocks.salvar.mockRejectedValueOnce(new Error("Sem armazenamento"))
        render(createElement(Formulario))
        fireEvent.click(screen.getByRole("button", { name: /Cliente \/ Produtor:/ }))
        fireEvent.click(screen.getByText("Com grupo"))
        fireEvent.click(screen.getByRole("button", { name: /Nova fazenda/i }))
        fireEvent.change(screen.getByPlaceholderText("Nome da fazenda"), { target: { value: "Fazenda Nova" } })
        fireEvent.click(screen.getByRole("button", { name: "Cadastrar" }))
        expect((await screen.findByRole("alert")).textContent).toContain("Não foi possível salvar")
        expect(screen.getByRole("button", { name: "Cadastrar" })).toBeTruthy()
    })
})
