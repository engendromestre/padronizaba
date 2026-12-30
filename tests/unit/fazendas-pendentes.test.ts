// @vitest-environment jsdom
import { createElement } from "react"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({ listar: vi.fn(), sincronizar: vi.fn() }))
vi.mock("@/lib/offline/fazendasDb", () => ({ listarFazendasLocais: mocks.listar }))
vi.mock("@/lib/offline/sincronizacao", () => ({
    sincronizarAgora: mocks.sincronizar,
    useSincronizarAoVoltarOnline: () => {},
}))
import { FazendasPendentes } from "@/app/(dashboard)/dashboard/_components/FazendasPendentes"

beforeEach(() => {
    vi.resetAllMocks()
    mocks.listar.mockResolvedValue([
        { id: "um", nome: "Fazenda do usuário", offlineUserId: "usuario-1", sincronizada: false, erroSincronizacao: "Cliente inativo." },
        { id: "dois", nome: "Fazenda de outra pessoa", offlineUserId: "usuario-2", sincronizada: false },
        { id: "tres", nome: "Fazenda sincronizada", offlineUserId: "usuario-1", sincronizada: true },
    ])
    mocks.sincronizar.mockResolvedValue(undefined)
})
afterEach(cleanup)

it("mostra somente pendências do usuário e permite solicitar nova tentativa", async () => {
    render(createElement(FazendasPendentes, { usuarioId: "usuario-1" }))
    expect(await screen.findByText("Fazenda do usuário — Localização indisponível")).toBeTruthy()
    expect(screen.getByText("Cliente inativo.")).toBeTruthy()
    expect(screen.queryByText(/outra pessoa/)).toBeNull()
    expect(screen.queryByText(/Fazenda sincronizada/)).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }))
    await waitFor(() => expect(mocks.sincronizar).toHaveBeenCalledOnce())
    expect(await screen.findByRole("status")).toHaveProperty("textContent", "Sincronização solicitada. Acompanhe o resultado abaixo.")
})
