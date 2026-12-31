import { expect, test } from "@playwright/test"
import { login } from "../../fixtures/auth"
import { ADMIN_EMAIL, ADMIN_PASSWORD } from "../../fixtures/credenciais"

let grupoVinculoId: string | undefined
let fazendaId: string | undefined

test.setTimeout(120_000)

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

test("exibe a nomenclatura de abates na navegação e no formulário", async ({ page }) => {
    await login(page, ADMIN_EMAIL, ADMIN_PASSWORD)
    await page.goto("/consulta/nova", { waitUntil: "networkidle" })

    await expect(page.getByRole("link", { name: "Novo abate" })).toBeVisible()
    await expect(page.getByRole("heading", { name: "Novo registro de abate" })).toBeVisible()
    await expect(page.getByText("Progresso do registro de abate")).toBeVisible()
})

test("abre a página do cliente e gerencia fazendas, grupos e consultas", async ({ page }) => {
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
    await page.getByPlaceholder("...").fill("Cliente Teste")
    const linhaCliente = page.getByRole("row").filter({ hasText: "Cliente Teste" })
    await expect(linhaCliente).toBeVisible()
    await linhaCliente.getByRole("button", { name: "Abrir menu de ações" }).click()
    await page.getByRole("button", { name: /abrir cadastro e vínculos/i }).click()

    await expect(page).toHaveURL(/\/config\/clientes\/cliente-test$/)
    await expect(page.getByRole("heading", { name: "Cliente Teste" })).toBeVisible()
    await expect(
        page.getByRole("navigation", { name: "Navegação estrutural" })
            .getByRole("link", { name: "Clientes" }),
    ).toBeVisible()

    const secoesCliente = page.getByRole("navigation", { name: "Seções do cliente" })
    await secoesCliente.getByRole("link", { name: /Grupos de WhatsApp/ }).click()
    await expect(page.getByText("Carregando grupos...")).toBeHidden({ timeout: 15000 })
    await expect(page.getByText("Grupo da tela de detalhes")).toBeVisible()

    await secoesCliente.getByRole("link", { name: /^Fazendas/ }).click()
    await expect(page.getByRole("heading", { name: "Fazendas" })).toBeVisible()
    await page.getByRole("button", { name: /nova fazenda/i }).click()
    await expect(page.getByRole("heading", { name: "Nova Fazenda" })).toBeVisible()

    const nomeFazenda = `Fazenda pelo detalhe ${Date.now()}`
    await page.getByLabel("Nome da fazenda").fill(nomeFazenda)
    await page.locator("select").selectOption({ label: "Bahia (BA)" })
    await page.getByRole("button", { name: /buscar cidade/i }).click()
    await page.getByRole("searchbox", { name: /buscar cidade/i }).fill("Salvador")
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

    await expect(page.getByText(nomeFazenda)).toBeVisible()
    const fazendaCriada = page.getByRole("listitem").filter({ hasText: nomeFazenda })
    await expect(fazendaCriada.getByText("Salvador / BA")).toBeVisible()

    await secoesCliente.getByRole("link", { name: /^Abates/ }).click()
    await expect(page.getByText("Nenhum abate registrado para este cliente.")).toBeVisible()
})

test("mantém as seções do cliente acessíveis em viewport mobile", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 })
    await login(page, ADMIN_EMAIL, ADMIN_PASSWORD)
    await page.goto("/config/clientes/cliente-test", { waitUntil: "domcontentloaded" })

    const secoesCliente = page.getByRole("navigation", { name: "Seções do cliente" })
    await expect(secoesCliente.getByRole("link")).toHaveCount(4)
    await expect(secoesCliente.getByRole("link", { name: "Resumo" })).toBeVisible()
    await expect(secoesCliente.getByRole("link", { name: /Fazendas/ })).toBeVisible()
    await expect(secoesCliente.getByRole("link", { name: /Grupos de WhatsApp/ })).toBeVisible()
    await expect(secoesCliente.getByRole("link", { name: /Abates/ })).toBeVisible()
    await expect.poll(() => secoesCliente.evaluate((nav) => nav.scrollWidth - nav.clientWidth))
        .toBeLessThanOrEqual(1)
})

test("mantém as ações do modal de cliente acima do rodapé em viewport mobile", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 })
    await login(page, ADMIN_EMAIL, ADMIN_PASSWORD)
    await page.route("**/api/evolution/grupos", (route) =>
        route.fulfill({ json: [] })
    )
    await page.goto("/config/clientes/cliente-test", { waitUntil: "domcontentloaded" })
    const editarCliente = page.getByRole("button", { name: "Editar cliente" })
    await expect(editarCliente).toBeVisible()
    await editarCliente.click()

    const modal = page.getByRole("dialog", { name: "Editar Cliente" })
    await expect(modal).toBeVisible()
    await expect(modal).toHaveAttribute("aria-modal", "true")
    const salvar = modal.getByRole("button", { name: "Salvar alterações" })
    await expect(salvar).toBeVisible()
    await expect(salvar).toBeInViewport()

    const [modalZIndex, navegacaoZIndex] = await Promise.all([
        modal.evaluate((element) => getComputedStyle(element.parentElement!).zIndex),
        page.locator("nav.fixed.bottom-0").evaluate((element) => getComputedStyle(element).zIndex),
    ])
    expect(Number(modalZIndex)).toBeGreaterThan(Number(navegacaoZIndex))
})

test.describe(() => {
    test.use({
        viewport: { width: 375, height: 667 },
        isMobile: true,
        hasTouch: true,
        actionTimeout: 15_000,
        navigationTimeout: 30_000,
    })

    test("abre os detalhes do cliente ao tocar na ação em dispositivo mobile", async ({ page }) => {
        await login(page, ADMIN_EMAIL, ADMIN_PASSWORD)
        await page.goto("/config/clientes", { waitUntil: "domcontentloaded" })

        const cliente = page.getByText("Cliente Teste", { exact: true }).filter({ visible: true })
        await expect(cliente).toBeVisible()
        const card = cliente.locator("xpath=ancestor::div[contains(@class,'rounded-2xl')][1]")
        await card.getByRole("button", { name: "Abrir menu de ações" }).tap()

        const abrirDetalhes = page.getByRole("button", { name: "Abrir cadastro e vínculos" })
        await expect(abrirDetalhes).toBeVisible()
        await abrirDetalhes.tap()
        await expect(page).toHaveURL(/\/config\/clientes\/cliente-test$/)
    })
})
