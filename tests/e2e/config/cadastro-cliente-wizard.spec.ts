import { expect, test } from "@playwright/test"
import { login } from "../../fixtures/auth"
import { ADMIN_EMAIL, ADMIN_PASSWORD } from "../../fixtures/credenciais"

let clienteIdCriado: string | undefined

test.afterEach(async ({ page }) => {
    if (!clienteIdCriado) return

    const resposta = await page.context().request.delete(`/api/clientes/${clienteIdCriado}`)
    expect(resposta.ok()).toBeTruthy()
    clienteIdCriado = undefined
})

test("cria um cliente pela UI e oferece vínculos opcionais", async ({ page }) => {
    await login(page, ADMIN_EMAIL, ADMIN_PASSWORD)
    await page.goto("/config/clientes", { waitUntil: "networkidle" })

    await page.getByRole("button", { name: /novo cliente/i }).click()

    await expect(page.getByRole("heading", { name: "Novo Cliente" })).toBeVisible()
    await expect(page.getByText("1. Dados")).toBeVisible()

    const nomeUnico = `Cliente Wizard E2E ${Date.now()}`
    await page.getByPlaceholder("000.000.000-00 ou 00.000.000/0000-00").fill("123.456.789-00")
    await page.getByPlaceholder("Ex: José da Silva").fill(nomeUnico)
    await page.locator("select").selectOption({ label: "Empresa Teste" })

    const respostaCriacao = page.waitForResponse((response) =>
        new URL(response.url()).pathname === "/api/clientes" &&
        response.request().method() === "POST"
    )

    await page.getByRole("button", { name: "Cadastrar cliente" }).click()
    const criado = await respostaCriacao
    expect(criado.status()).toBe(201)

    const cliente = await criado.json() as { id: string }
    clienteIdCriado = cliente.id

    await expect(page.getByRole("heading", { name: "Vínculos do cliente" })).toBeVisible()
    await expect(page.getByText(nomeUnico)).toBeVisible()
    await expect(page.getByText("Cadastro concluído. Os vínculos são opcionais.")).toBeVisible()
    await expect(page.getByRole("heading", { name: "Fazendas" })).toBeVisible()
    await expect(page.getByText("Nenhuma fazenda vinculada.")).toBeVisible()
    await expect(page.getByRole("button", { name: /fazenda/i })).toBeVisible()

    await page.getByRole("button", { name: "Concluir" }).click()

    await expect(page.getByRole("heading", { name: "Novo Cliente" })).toBeHidden()
})
