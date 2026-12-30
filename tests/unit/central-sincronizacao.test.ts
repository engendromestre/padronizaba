// @vitest-environment jsdom
import { createElement } from "react"
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
    session: { user: { id: "usuario-1" } },
    fazendas: vi.fn(),
    consultas: vi.fn(),
    sincronizar: vi.fn(),
}))
vi.mock("next-auth/react", () => ({
    useSession: () => ({ data: mocks.session, status: "authenticated" }),
}))
vi.mock("@/lib/offline/fazendasDb", () => ({ listarFazendasLocais: mocks.fazendas }))
vi.mock("@/lib/schemas/offlineDb", () => ({ listarConsultasPendentes: mocks.consultas }))
vi.mock("@/lib/offline/sincronizacao", () => ({ sincronizarAgora: mocks.sincronizar }))

import { BottomNav } from "@/components/ui/Navigation"

let worker: EventTarget
beforeEach(() => {
    vi.resetAllMocks()
    mocks.session = { user: { id: "usuario-1" } }
    worker = new EventTarget()
    Object.defineProperty(navigator, "serviceWorker", { value: worker, configurable: true })
    HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", "") }
    mocks.fazendas.mockResolvedValue([
        { id: "faz-1", nome: "Fazenda A", offlineUserId: "usuario-1", sincronizada: false, erroSincronizacao: "Cliente inativo." },
        { id: "faz-2", nome: "Fazenda de outra pessoa", offlineUserId: "usuario-2", sincronizada: false },
        { id: "faz-3", nome: "Fazenda sincronizada", offlineUserId: "usuario-1", sincronizada: true },
    ])
    mocks.consultas.mockResolvedValue([
        { id: "abate-1", dataAbate: "2026-03-01", qtdAnimais: 5, offlineUserId: "usuario-1", erroSincronizacao: "Sessão expirada." },
        { id: "abate-2", dataAbate: "2026-03-02", qtdAnimais: 8, offlineUserId: "usuario-2" },
    ])
    mocks.sincronizar.mockResolvedValue(undefined)
})
afterEach(cleanup)

it("abre pelo botão Sync, mostra somente os registros do usuário e solicita a sincronização", async () => {
    render(createElement(BottomNav))
    fireEvent.click(screen.getByRole("button", { name: "Sync" }))
    const dialog = screen.getByRole("dialog", { name: "Central de sincronização" })
    expect(await within(dialog).findByText(/Fazenda A/)).toBeTruthy()
    expect(within(dialog).getByText("Cliente inativo.")).toBeTruthy()
    expect(within(dialog).getByText("Abate de 01/03/2026 · 5 animais")).toBeTruthy()
    expect(within(dialog).getByText("Sessão expirada.")).toBeTruthy()
    expect(within(dialog).queryByText(/outra pessoa|Fazenda sincronizada|abate-2/)).toBeNull()
    fireEvent.click(within(dialog).getByRole("button", { name: "Sincronizar agora" }))
    await waitFor(() => expect(mocks.sincronizar).toHaveBeenCalledOnce())
    expect(await within(dialog).findByText(/Sincronização solicitada/)).toBeTruthy()
    fireEvent.click(within(dialog).getByRole("button", { name: "Fechar" }))
    expect(screen.queryByRole("dialog")).toBeNull()
})

it("atualiza as pendências ao receber confirmação do service worker", async () => {
    render(createElement(BottomNav))
    fireEvent.click(screen.getByRole("button", { name: "Sync" }))
    expect(await screen.findByText(/Fazenda A/)).toBeTruthy()
    act(() => {
        worker.dispatchEvent(new MessageEvent("message", {
            data: { type: "CONSULTA_SYNC_FALHOU", offlineUserId: "usuario-1", mensagem: "Sem conexão." },
        }))
    })
    expect(await screen.findByText(/Não foi possível sincronizar: Sem conexão/)).toBeTruthy()
    mocks.fazendas.mockResolvedValue([])
    mocks.consultas.mockResolvedValue([])
    act(() => {
        worker.dispatchEvent(new MessageEvent("message", {
            data: { type: "CONSULTA_SINCRONIZADA", offlineUserId: "usuario-1" },
        }))
    })
    expect(await screen.findByText("Nenhuma pendência neste aparelho.")).toBeTruthy()
    expect(screen.queryByText(/Não foi possível sincronizar: Sem conexão/)).toBeNull()
    expect(screen.queryByRole("button", { name: "Sincronizar agora" })).toBeNull()
})

it("informa falhas de leitura e de solicitação sem indicar sucesso", async () => {
    mocks.consultas.mockRejectedValueOnce(new Error("Banco indisponível"))
    render(createElement(BottomNav))
    fireEvent.click(screen.getByRole("button", { name: "Sync" }))
    expect(await screen.findByRole("alert")).toHaveProperty("textContent", "Não foi possível carregar as pendências deste aparelho.")
    expect(screen.queryByText("Nenhuma pendência neste aparelho.")).toBeNull()
    cleanup()
    mocks.sincronizar.mockRejectedValue(new Error("Sincronização indisponível."))
    render(createElement(BottomNav))
    fireEvent.click(screen.getByRole("button", { name: "Sync" }))
    fireEvent.click(await screen.findByRole("button", { name: "Sincronizar agora" }))
    expect(await screen.findByRole("alert")).toHaveProperty("textContent", "Sincronização indisponível.")
    expect(screen.queryByText(/Sincronização solicitada/)).toBeNull()
})

it("não exibe pendências do usuário anterior durante troca de sessão", async () => {
    const { rerender } = render(createElement(BottomNav))
    fireEvent.click(screen.getByRole("button", { name: "Sync" }))
    expect(await screen.findByText(/Fazenda A/)).toBeTruthy()
    mocks.session = { user: { id: "usuario-2" } }
    mocks.fazendas.mockReturnValue(new Promise(() => {}))
    mocks.consultas.mockReturnValue(new Promise(() => {}))
    rerender(createElement(BottomNav))
    expect(screen.queryByText(/Fazenda A|abate-1/)).toBeNull()
    expect(screen.getByText("Carregando pendências...")).toBeTruthy()
})
