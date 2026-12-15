import { expect, test } from "@playwright/test"
import { login } from "../../fixtures/auth"
import { ADMIN_EMAIL, ADMIN_PASSWORD } from "../../fixtures/credenciais"

const BASE_URL = "http://localhost:3001"

const CONFIG_LINKS = [
    "Clientes",
    "Fazendas",
    "Empresas",
    "Grupos de WhatsApp",
    "Categorias",
    "Frigoríficos",
    "Localização",
]

test("exibe a hierarquia administrativa e todas as áreas de configuração", async ({ page }) => {
    await login(page, ADMIN_EMAIL, ADMIN_PASSWORD)
    await page.goto(`${BASE_URL}/config/clientes`, { waitUntil: "domcontentloaded" })

    const breadcrumb = page.getByRole("navigation", { name: "Navegação estrutural" })
    await expect(breadcrumb.getByRole("link", { name: "Painel Administrativo" })).toHaveAttribute(
        "href",
        "/admin",
    )
    await expect(breadcrumb.getByRole("link", { name: "Configurações" })).toHaveAttribute(
        "href",
        "/config/categorias",
    )
    await expect(breadcrumb.locator('[aria-current="page"]')).toHaveText("Clientes")

    const configNav = page.getByRole("navigation", { name: "Navegação das configurações" })
    await expect(configNav.getByRole("link")).toHaveCount(CONFIG_LINKS.length)
    for (const label of CONFIG_LINKS) {
        await expect(configNav.getByRole("link", { name: label, exact: true })).toBeVisible()
    }
    await expect(configNav.getByRole("link", { name: "Clientes" })).toHaveAttribute(
        "aria-current",
        "page",
    )

    await page.goto(`${BASE_URL}/config/clientes/cliente-test`, { waitUntil: "domcontentloaded" })
    const detalheBreadcrumb = page.getByRole("navigation", { name: "Navegação estrutural" })
    await expect(detalheBreadcrumb.getByRole("link", { name: "Painel Administrativo" })).toBeVisible()
    await expect(detalheBreadcrumb.getByRole("link", { name: "Configurações" })).toBeVisible()
    await expect(detalheBreadcrumb.getByRole("link", { name: "Clientes" })).toBeVisible()
    await expect(detalheBreadcrumb.locator('[aria-current="page"]')).toHaveText("Cliente Teste")
})

test("mantém breadcrumb e links de configuração acessíveis sem overflow no mobile", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 })
    await login(page, ADMIN_EMAIL, ADMIN_PASSWORD)
    await page.goto(`${BASE_URL}/config/clientes`, { waitUntil: "domcontentloaded" })

    const breadcrumb = page.getByRole("navigation", { name: "Navegação estrutural" })
    const configNav = page.getByRole("navigation", { name: "Navegação das configurações" })
    await expect(breadcrumb).toBeVisible()

    for (const label of CONFIG_LINKS) {
        await expect(configNav.getByRole("link", { name: label, exact: true })).toBeVisible()
    }

    await expect.poll(() =>
        configNav.evaluate((nav) => nav.scrollWidth - nav.clientWidth),
    ).toBeLessThanOrEqual(1)
    await expect.poll(() =>
        breadcrumb.evaluate((nav) => nav.scrollWidth - nav.clientWidth),
    ).toBeLessThanOrEqual(1)
})
