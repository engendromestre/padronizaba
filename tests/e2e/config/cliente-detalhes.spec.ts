import { expect, test } from "@playwright/test"
import { login } from "../../fixtures/auth"
import { ADMIN_EMAIL, ADMIN_PASSWORD } from "../../fixtures/credenciais"

let grupoVinculoId: string | undefined
let fazendaId: string | undefined

test.afterEach(async ({ page }) => {
    const api = page.context().request

    if (fazendaId) {
        const resposta = await api.delete(`/api/fazendas/${fazendaId}`)
        expect(resposta.ok()).toBeTruthy()
        fazendaId = undefined
    }

    if (grupoVinculoId) {
        const resposta = await api.delete(
            `/api/clientes/cliente-test/grupos/${grupoVinculoId}`
        )
        expect(resposta.ok()).toBeTruthy()
        grupoVinculoId = undefined
    }
})

test("gerencia fazendas e grupos a partir dos detalhes do cliente", async ({ page }) => {
    await login(page, ADMIN_EMAIL, ADMIN_PASSWORD)

    const api = page.context().request
    const groupIdWhatsapp = `grupo-detalhes-e2e-${Date.now()}`
    const vinculoGrupo = await api.post("/api/clientes/cliente-test/grupos", {
        data: { groupIdWhatsapp, nomeGrupo: "Grupo da tela de detalhes" },
    })
    expect(vinculoGrupo.status()).toBe(201)
    grupoVinculoId = (await vinculoGrupo.json() as { id: string }).id

    await page.route("**/api/evolution/grupos", (route) =>
        route.fulfill({ json: [] })
    )
    await page.goto("/config/clientes", { waitUntil: "networkidle" })
    const linhaCliente = page.getByRole("row").filter({ hasText: "Cliente Teste" })
    await linhaCliente.getByRole("button").click()
    await page.getByRole("button", { name: /gerenciar fazendas e grupos/i }).click()

    const detalhes = page.getByRole("dialog", { name: /cliente teste/i })
    await expect(detalhes).toBeVisible()
    await expect(detalhes.getByText("Carregando grupos...")).toBeHidden({ timeout: 15000 })
    await expect(detalhes.getByText("Grupo da tela de detalhes")).toBeVisible()
    await expect(detalhes.getByRole("heading", { name: "Fazendas" })).toBeVisible()

    await detalhes.getByRole("button", { name: /nova fazenda/i }).click()
    await expect(page.getByRole("heading", { name: "Nova Fazenda" })).toBeVisible()

    const nomeFazenda = `Fazenda pelo detalhe ${Date.now()}`
    await page.getByLabel("Nome da fazenda").fill(nomeFazenda)
    await page.locator("select").selectOption({ label: "Bahia (BA)" })
    await page.getByRole("button", { name: /buscar cidade/i }).click()
    await page.getByPlaceholder("Buscar...").fill("Salvador")
    await page.getByRole("button", { name: /^salvador$/i }).click()
    const formularioFazenda = page.locator("form").last()
    const cadastrarFazenda = formularioFazenda.locator('button[type="submit"]')
    await expect(cadastrarFazenda).toBeEnabled()
    const respostaCriacao = page.waitForResponse((response) =>
        new URL(response.url()).pathname === "/api/fazendas" &&
        response.request().method() === "POST"
    )
    await cadastrarFazenda.click()
    const fazendaCriadaResponse = await respostaCriacao
    expect(fazendaCriadaResponse.status()).toBe(201)
    fazendaId = (await fazendaCriadaResponse.json() as { id: string }).id

    await expect(detalhes.getByText(nomeFazenda)).toBeVisible()
    const fazendaCriada = detalhes.getByRole("listitem").filter({ hasText: nomeFazenda })
    await expect(fazendaCriada.getByText("Salvador / BA")).toBeVisible()
})
