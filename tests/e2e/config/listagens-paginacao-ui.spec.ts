import { PrismaClient } from "@/generated/prisma/client"
import { PrismaPg } from "@prisma/adapter-pg"
import { expect, test } from "@playwright/test"
import { Pool } from "pg"
import { assertTestDatabase } from "../../db-helpers"
import { login } from "../../fixtures/auth"
import { ADMIN_EMAIL, ADMIN_PASSWORD } from "../../fixtures/credenciais"

const BASE_URL = "http://localhost:3001"
let prisma: PrismaClient
let prefixoParaLimpar: string | null = null

test.setTimeout(120_000)

test.beforeAll(async () => {
    assertTestDatabase()
    const pool = new Pool({ connectionString: process.env.DATABASE_URL })
    prisma = new PrismaClient({ adapter: new PrismaPg(pool) })
})

test.afterAll(async () => {
    await prisma.$disconnect()
})

test.beforeEach(async ({ page }) => {
    await login(page, ADMIN_EMAIL, ADMIN_PASSWORD)
})

test.afterEach(async () => {
    if (!prefixoParaLimpar) return

    await Promise.all([
        prisma.empresa.deleteMany({ where: { nome: { startsWith: prefixoParaLimpar } } }),
        prisma.user.deleteMany({ where: { email: { startsWith: prefixoParaLimpar } } }),
        prisma.evolutionGrupoCache.deleteMany({
            where: { groupIdWhatsapp: { startsWith: prefixoParaLimpar } },
        }),
    ])
    prefixoParaLimpar = null
})

test("empresas pesquisam, carregam a próxima página sem duplicar e reiniciam a busca", async ({ page }) => {
    const prefixo = `Paginacao empresa ${Date.now()}`
    prefixoParaLimpar = prefixo
    const estado = await prisma.estado.findFirstOrThrow()

    await prisma.empresa.createMany({
        data: Array.from({ length: 11 }, (_, index) => ({
            nome: `${prefixo} ${index.toString().padStart(2, "0")}`,
            estadoId: estado.id,
        })),
    })

    await page.goto(`${BASE_URL}/config/empresas`, { waitUntil: "networkidle" })
    const tabela = page.locator("table")
    const busca = page.getByPlaceholder("Buscar por nome ou estado")
    await busca.fill(prefixo)

    await expect(tabela.getByText(`${prefixo} 09`, { exact: true })).toBeVisible({ timeout: 20_000 })
    await expect(tabela.getByText(`${prefixo} 10`, { exact: true })).toHaveCount(0)
    await page.getByRole("button", { name: /carregar mais resultados/i }).click()
    await expect(tabela.getByText(`${prefixo} 10`, { exact: true })).toBeVisible()
    await expect(tabela.getByText(`${prefixo} 00`, { exact: true })).toHaveCount(1)

    await busca.fill(`${prefixo} 03`)
    await expect(tabela.getByText(`${prefixo} 03`, { exact: true })).toBeVisible()
    await expect(tabela.getByText(`${prefixo} 00`, { exact: true })).toHaveCount(0)
    await expect(page.getByRole("button", { name: /carregar mais resultados/i })).toHaveCount(0)
})

test("usuários aplicam filtros de perfil e status nas páginas e permitem limpá-los", async ({ page }) => {
    const prefixo = `paginacao-user-${Date.now()}`
    prefixoParaLimpar = prefixo
    const nomes = Array.from({ length: 11 }, (_, index) => ({
        nome: `${prefixo} ativo ${index.toString().padStart(2, "0")}`,
        email: `${prefixo}-${index.toString().padStart(2, "0")}@example.test`,
        senhaHash: "e2e-unused-hash",
        role: "CONSULTOR" as const,
        ativo: true,
        empresaId: "empresa-test",
    }))
    nomes.push({
        nome: `${prefixo} inativo`,
        email: `${prefixo}-inativo@example.test`,
        senhaHash: "e2e-unused-hash",
        role: "CONSULTOR",
        ativo: false,
        empresaId: "empresa-test",
    })
    await prisma.user.createMany({ data: nomes })

    await page.goto(`${BASE_URL}/usuarios`, { waitUntil: "networkidle" })
    await page.getByRole("button", { name: "Filtros" }).click()
    await page.locator("select").selectOption("CONSULTOR")
    await page.getByRole("button", { name: "Ativos", exact: true }).click()
    await page.getByPlaceholder("Buscar por nome, e-mail ou papel").fill(prefixo)

    const tabela = page.locator("table")
    await expect(tabela.locator("tbody tr")).toHaveCount(10, { timeout: 20_000 })
    await expect(tabela.getByText(`${prefixo} inativo`, { exact: true })).toHaveCount(0)
    await page.getByRole("button", { name: /carregar mais resultados/i }).click()
    await expect(tabela.locator("tbody tr")).toHaveCount(11, { timeout: 20_000 })

    await page.getByRole("button", { name: "Inativos", exact: true }).click()
    await expect(tabela.locator("tbody tr")).toHaveCount(1, { timeout: 20_000 })
    await expect(tabela.getByText(`${prefixo} inativo`, { exact: true })).toBeVisible()
    await expect(page.getByRole("button", { name: "Limpar 2 filtros" })).toBeVisible()
    await page.getByRole("button", { name: "Limpar 2 filtros" }).click()

    await expect(page.locator("select")).toHaveValue("")
    await expect(page.getByRole("button", { name: "Limpar 2 filtros" })).toHaveCount(0)
})

test("grupos filtram habilitados, paginam e respeitam a aba Todos", async ({ page }) => {
    const prefixo = `paginacao-grupo-${Date.now()}`
    prefixoParaLimpar = prefixo
    await prisma.evolutionGrupoCache.createMany({
        data: [
            ...Array.from({ length: 11 }, (_, index) => ({
                groupIdWhatsapp: `${prefixo}-${index.toString().padStart(2, "0")}`,
                nomeGrupo: `${prefixo} ${index.toString().padStart(2, "0")}`,
                visivelParaVinculo: true,
            })),
            {
                groupIdWhatsapp: `${prefixo}-inativo`,
                nomeGrupo: `${prefixo} 11 inativo`,
                visivelParaVinculo: false,
            },
        ],
    })

    await page.goto(`${BASE_URL}/config/grupos-whatsapp`, { waitUntil: "networkidle" })
    const busca = page.getByPlaceholder("Buscar grupo...")
    const respostaBusca = page.waitForResponse((response) => {
        const url = new URL(response.url())
        return url.pathname === "/api/evolution/grupos/cache"
            && url.searchParams.get("search") === prefixo
            && url.searchParams.get("visivel") === "true"
    })
    await busca.fill(prefixo)
    const resposta = await respostaBusca
    expect(resposta.ok()).toBe(true)
    const pagina = await resposta.json() as { data: { nomeGrupo: string }[]; hasMore: boolean }
    expect(pagina.data).toHaveLength(10)
    expect(pagina.hasMore).toBe(true)

    await expect(page.getByText(`${prefixo} 09`, { exact: true })).toBeVisible({ timeout: 20_000 })
    await expect(page.getByText(`${prefixo} 10`, { exact: true })).toHaveCount(0)
    await page.getByRole("button", { name: /carregar mais resultados/i }).click()
    await expect(page.getByText(`${prefixo} 10`, { exact: true })).toBeVisible()
    await expect(page.getByText(`${prefixo} 00`, { exact: true })).toHaveCount(1)

    await page.getByRole("button", { name: /^Todos/ }).click()
    await expect(page.getByText(`${prefixo} 11 inativo`, { exact: true })).toHaveCount(0)
    await page.getByRole("button", { name: /carregar mais resultados/i }).click()
    await expect(page.getByText(`${prefixo} 11 inativo`, { exact: true })).toBeVisible()

    await busca.fill(`${prefixo} 03`)
    await expect(page.getByText(`${prefixo} 03`, { exact: true })).toBeVisible()
    await expect(page.getByText(`${prefixo} 00`, { exact: true })).toHaveCount(0)
    await expect(page.getByRole("button", { name: /carregar mais resultados/i })).toHaveCount(0)
})
