import { test, expect } from "@playwright/test"
import { login } from "../../fixtures/auth"
import { ADMIN_EMAIL, ADMIN_PASSWORD } from "../../fixtures/credenciais"

const BASE_URL = "http://localhost:3001"

test.describe("Categorias de Animal", () => {
    test.beforeEach(async ({ page }) => {
        await login(page, ADMIN_EMAIL, ADMIN_PASSWORD)
    })

    test("deve exibir a listagem de categorias", async ({ page }) => {
        await page.goto(`${BASE_URL}/config/categorias`, { waitUntil: "domcontentloaded" })
        await expect(page.locator("table")).toBeVisible()
    })

    test("deve abrir modal de nova categoria", async ({ page }) => {
        await page.goto(`${BASE_URL}/config/categorias`, { waitUntil: "domcontentloaded" })
        await page.getByRole("button", { name: /nova categoria/i }).click()
        await expect(page.getByRole("heading", { name: "Nova Categoria" })).toBeVisible() // ← heading específico
    })

    test("deve criar uma nova categoria", async ({ page }) => {
        await page.goto(`${BASE_URL}/config/categorias`, { waitUntil: "domcontentloaded" })
        await page.getByRole("button", { name: /nova categoria/i }).click()

        const nomeUnico = `Teste E2E ${Date.now()}`
        await page.getByPlaceholder(/nelore, angus/i).fill(nomeUnico)
        await page.getByRole("button", { name: /criar/i }).click()

        await expect(page.getByText("Categoria criada.")).toBeVisible({ timeout: 8000 })
    })

    test("deve abrir modal de edição ao clicar em editar", async ({ page }) => {
        await page.goto(`${BASE_URL}/config/categorias`, { waitUntil: "domcontentloaded" })

        // Garante que a tabela e as linhas carregaram
        const tabela = page.locator("table")
        await expect(tabela).toBeVisible()

        // Em vez de pegar qualquer botão da tela, pegamos o primeiro botão de dentro da tabela
        const botaoAcoes = tabela.locator("button.rounded-full").first()
        await botaoAcoes.waitFor({ state: "visible", timeout: 10000 })
        await botaoAcoes.click()

        // Usa o Locator nativo com auto-wait estendido para o portal abrir
        const botaoEditar = page.getByRole("menuitem", { name: /editar/i }).or(page.getByRole("button", { name: "Editar" }))
        await botaoEditar.waitFor({ state: "visible", timeout: 10000 })
        await botaoEditar.click()

        // Valida se o modal abriu
        await expect(page.getByRole("heading", { name: "Editar Categoria" })).toBeVisible({ timeout: 10000 })
    })
})