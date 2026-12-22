import { PrismaClient } from "@/generated/prisma/client"
import { PrismaPg } from "@prisma/adapter-pg"
import { expect, test } from "@playwright/test"
import { Pool } from "pg"
import { assertTestDatabase } from "../../db-helpers"
import { login } from "../../fixtures/auth"
import {
    ADMIN_A_EMAIL,
    ADMIN_A_PASSWORD,
    ADMIN_EMAIL,
    ADMIN_PASSWORD,
} from "../../fixtures/credenciais"

const clientesParaLimpar: string[] = []
let prisma: PrismaClient

test.beforeAll(() => {
    assertTestDatabase()
    const pool = new Pool({ connectionString: process.env.DATABASE_URL })
    prisma = new PrismaClient({ adapter: new PrismaPg(pool) })
})

test.afterAll(async () => {
    await prisma.$disconnect()
})

test.afterEach(async ({ page }) => {
    for (const clienteId of clientesParaLimpar.splice(0)) {
        const resposta = await page.context().request.delete(`/api/clientes/${clienteId}`)
        expect(resposta.ok()).toBeTruthy()
    }
})

test("cria um cliente pela UI e oferece vínculos opcionais", async ({ page }) => {
    await login(page, ADMIN_EMAIL, ADMIN_PASSWORD)
    await page.goto("/config/clientes", { waitUntil: "networkidle" })

    await page.getByRole("button", { name: /novo cliente/i }).click()

    await expect(page.getByRole("heading", { name: "Novo Cliente" })).toBeVisible()
    await expect(page.getByText("1. Dados")).toBeVisible()

    const nomeUnico = `Cliente Wizard E2E ${Date.now()}`
    const documentoUnico = String(Date.now()).slice(-11)
    await page.getByPlaceholder("000.000.000-00 ou 00.000.000/0000-00").fill(documentoUnico)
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
    clientesParaLimpar.push(cliente.id)

    await expect(page.getByRole("heading", { name: "Vínculos do cliente" })).toBeVisible()
    await expect(page.getByText(nomeUnico)).toBeVisible()
    await expect(page.getByText("Cadastro concluído. Os vínculos são opcionais.")).toBeVisible()
    await expect(page.getByRole("heading", { name: "Fazendas" })).toBeVisible()
    await expect(page.getByText("Nenhuma fazenda vinculada.")).toBeVisible()
    await expect(page.getByRole("button", { name: /fazenda/i })).toBeVisible()

    await page.getByRole("button", { name: "Concluir" }).click()

    await expect(page.getByRole("heading", { name: "Novo Cliente" })).toBeHidden()
})

test("sugere clientes com nome semelhante e diferencia documento de possível homônimo", async ({ page }) => {
    await login(page, ADMIN_A_EMAIL, ADMIN_A_PASSWORD)

    const api = page.context().request
    const nomeProdutor = `Produtor Sugestao ${Date.now()}`
    const documentoBase = Number(String(Date.now()).slice(-11))
    const documentos = [
        String(documentoBase).padStart(11, "0"),
        String(documentoBase + 1).padStart(11, "0"),
    ]
    for (const documento of documentos) {
        const resposta = await api.post("/api/clientes", {
            data: {
                nomeProdutor,
                documento,
            },
        })
        expect(resposta.status()).toBe(201)
        const cliente = await resposta.json() as { id: string }
        clientesParaLimpar.push(cliente.id)
    }

    await page.goto("/config/clientes", { waitUntil: "networkidle" })
    await page.getByRole("button", { name: /novo cliente/i }).click()
    await expect(page.getByRole("dialog", { name: "Novo Cliente" })).toBeVisible()

    const sugestoesResponse = page.waitForResponse((response) =>
        new URL(response.url()).pathname === "/api/clientes/sugestoes" &&
        new URL(response.url()).searchParams.get("nome") === nomeProdutor,
    )
    await page.getByPlaceholder("Ex: José da Silva").fill(nomeProdutor)
    await expect(page.getByText("Encontramos clientes com nome semelhante")).toBeVisible()
    const response = await sugestoesResponse
    expect(response.status()).toBe(200)
    await expect(page.getByText(`CPF/CNPJ: ${documentos[0]}`)).toBeVisible()
    await expect(page.getByText(`CPF/CNPJ: ${documentos[1]}`)).toBeVisible()
    await expect(page.getByText("Documento não cadastrado")).toHaveCount(2)
    await expect(page.getByRole("link", { name: "Ver cadastro" })).toHaveCount(0)

    await page.getByPlaceholder("000.000.000-00 ou 00.000.000/0000-00").fill(documentos[0])
    await expect(page.getByText("Documento já cadastrado")).toBeVisible()
    await expect(page.getByText("Possível homônimo")).toBeVisible()
})

test("limita sugestões de clientes à empresa do usuário administrativo", async ({ browser }) => {
    const nomeProdutor = `Cliente Outra Empresa ${Date.now()}`
    const clienteOutraEmpresa = await prisma.cliente.create({
        data: {
            nomeProdutor,
            empresaId: "empresa-outra-test",
            documento: null,
        },
    })
    const context = await browser.newContext()

    try {
        const adminPage = await context.newPage()
        await login(adminPage, ADMIN_A_EMAIL, ADMIN_A_PASSWORD)
        const resposta = await context.request.get(
            `/api/clientes/sugestoes?nome=${encodeURIComponent(nomeProdutor)}&empresaId=empresa-outra-test`,
        )
        expect(resposta.status()).toBe(200)
        const sugestoes = await resposta.json() as { id: string }[]
        expect(sugestoes).toEqual([])
    } finally {
        await context.close()
        await prisma.cliente.delete({ where: { id: clienteOutraEmpresa.id } })
    }
})

test("SUPER_ADMIN recebe sugestões entre empresas antes de selecionar uma", async ({ page }) => {
    const nomeProdutor = `Busca Global ${Date.now()}`
    const clientes = await Promise.all([
        prisma.cliente.create({
            data: { nomeProdutor, empresaId: "empresa-test", documento: null },
        }),
        prisma.cliente.create({
            data: { nomeProdutor, empresaId: "empresa-outra-test", documento: null },
        }),
    ])

    try {
        await login(page, ADMIN_EMAIL, ADMIN_PASSWORD)
        await page.goto("/config/clientes", { waitUntil: "networkidle" })
        await page.getByRole("button", { name: /novo cliente/i }).click()
        await expect(page.getByRole("dialog", { name: "Novo Cliente" })).toBeVisible()

        const campoNome = page.getByPlaceholder("Ex: José da Silva")
        await expect(campoNome).toHaveAttribute("autocomplete", "off")
        const respostaSugestoes = page.waitForResponse((response) =>
            new URL(response.url()).pathname === "/api/clientes/sugestoes" &&
            new URL(response.url()).searchParams.get("nome") === nomeProdutor,
        )
        await campoNome.fill(nomeProdutor)
        await expect(page.getByText("Encontramos clientes com nome semelhante")).toBeVisible()
        const response = await respostaSugestoes
        expect(response.status()).toBe(200)
        const suggestions = page.locator("section").filter({
            hasText: "Encontramos clientes com nome semelhante",
        })
        await expect(
            suggestions.getByText("Empresa Teste · Sem documento cadastrado · Ativo", { exact: true }),
        ).toBeVisible()
        await expect(
            suggestions.getByText("Outra Empresa Teste · Sem documento cadastrado · Ativo", { exact: true }),
        ).toBeVisible()
        await expect(page.getByText(/Buscando sugestões em todas as empresas/)).toBeVisible()
    } finally {
        await prisma.cliente.deleteMany({ where: { id: { in: clientes.map(({ id }) => id) } } })
    }
})
