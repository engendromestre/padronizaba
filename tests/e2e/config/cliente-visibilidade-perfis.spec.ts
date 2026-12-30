import { PrismaClient } from "@/generated/prisma/client"
import { PrismaPg } from "@prisma/adapter-pg"
import { expect, test } from "@playwright/test"
import { Pool } from "pg"
import { assertTestDatabase } from "../../db-helpers"
import { login } from "../../fixtures/auth"
import {
    ADMIN_A_EMAIL,
    ADMIN_A_PASSWORD,
    ADMIN_B_EMAIL,
    ADMIN_B_PASSWORD,
    ADMIN_OTHER_EMAIL,
    ADMIN_OTHER_PASSWORD,
    CONSULTOR_EMAIL,
    CONSULTOR_PASSWORD,
} from "../../fixtures/credenciais"

const BASE_URL = "http://localhost:3001"

let prisma: PrismaClient
let clienteId: string | undefined
let fazendaId: string | undefined
let grupoVinculoId: string | undefined
let groupIdWhatsappParaLimpar: string | undefined
let consultasOfflineIdPrefix: string | undefined

test.setTimeout(180_000)

test.beforeAll(async () => {
    assertTestDatabase()
    const pool = new Pool({ connectionString: process.env.DATABASE_URL })
    prisma = new PrismaClient({ adapter: new PrismaPg(pool) })
})

test.afterAll(async () => {
    await prisma.$disconnect()
})

test.afterEach(async ({ page }) => {
    if (consultasOfflineIdPrefix) {
        await prisma.consulta.deleteMany({
            where: { offlineId: { startsWith: consultasOfflineIdPrefix } },
        })
        consultasOfflineIdPrefix = undefined
    }

    const api = page.context().request
    if (fazendaId) {
        const resposta = await api.delete(`/api/fazendas/${fazendaId}`)
        expect(resposta.ok()).toBeTruthy()
        fazendaId = undefined
    }
    if (grupoVinculoId && clienteId) {
        const resposta = await api.delete(
            `/api/clientes/${clienteId}/grupos/${grupoVinculoId}`,
        )
        expect(resposta.ok()).toBeTruthy()
        grupoVinculoId = undefined
    }
    if (groupIdWhatsappParaLimpar) {
        await prisma.grupoWhatsapp.deleteMany({
            where: { groupIdWhatsapp: groupIdWhatsappParaLimpar },
        })
        await prisma.evolutionGrupoCache.deleteMany({
            where: { groupIdWhatsapp: groupIdWhatsappParaLimpar },
        })
        groupIdWhatsappParaLimpar = undefined
    }
    if (clienteId) {
        const resposta = await api.delete(`/api/clientes/${clienteId}`)
        expect(resposta.ok()).toBeTruthy()
        clienteId = undefined
    }
})

test("compartilha cliente e vínculos entre administradores, e exibe na consulta do consultor", async ({
    page,
    browser,
}) => {
    const nomeCliente = `Cliente Compartilhado ${Date.now()}`
    const nomeFazenda = `Fazenda Compartilhada ${Date.now()}`
    const nomeGrupo = `Grupo Compartilhado ${Date.now()}`
    const groupIdWhatsapp = `grupo-compartilhado-${Date.now()}`
    groupIdWhatsappParaLimpar = groupIdWhatsapp

    await login(page, ADMIN_A_EMAIL, ADMIN_A_PASSWORD)
    await expect(page.getByText("Administrador", { exact: true })).toBeVisible()
    await prisma.evolutionGrupoCache.create({
        data: { groupIdWhatsapp, nomeGrupo, visivelParaVinculo: true },
    })
    await page.goto(`${BASE_URL}/config/clientes`, { waitUntil: "networkidle" })
    await expect(page.getByRole("heading", { name: "Clientes" })).toBeVisible()
    await expect(page.getByRole("button", { name: /novo cliente/i })).toBeVisible()

    await page.getByRole("button", { name: /novo cliente/i }).click()
    await page.getByPlaceholder("Ex: José da Silva").fill(nomeCliente)
    await page.locator("select").first().selectOption({ label: "Empresa Teste" })

    const respostaCriacaoCliente = page.waitForResponse((response) =>
        new URL(response.url()).pathname === "/api/clientes" &&
        response.request().method() === "POST",
    )
    await page.getByRole("button", { name: "Cadastrar cliente" }).click()
    const clienteCriadoResponse = await respostaCriacaoCliente
    expect(clienteCriadoResponse.status()).toBe(201)
    const clienteCriadoId = (await clienteCriadoResponse.json() as { id: string }).id
    clienteId = clienteCriadoId

    await expect(page.getByText("Carregando grupos...")).toBeHidden()
    const seletorGrupo = page.locator("select").last()
    await expect(seletorGrupo.locator("option").filter({ hasText: nomeGrupo })).toHaveCount(1)
    const respostaGrupo = page.waitForResponse((response) =>
        new URL(response.url()).pathname === `/api/clientes/${clienteCriadoId}/grupos` &&
        response.request().method() === "POST",
    )
    await seletorGrupo.selectOption({ label: nomeGrupo })
    const grupoCriadoResponse = await respostaGrupo
    expect(grupoCriadoResponse.status()).toBe(201)
    grupoVinculoId = (await grupoCriadoResponse.json() as { id: string }).id
    await expect(page.getByText(nomeGrupo)).toBeVisible()

    await page.getByRole("button", { name: "Fazenda", exact: true }).click()
    await expect(page.getByRole("heading", { name: "Nova Fazenda" })).toBeVisible()
    await page.getByPlaceholder(/ex: fazenda santa rita/i).fill(nomeFazenda)
    const respostaCriacaoFazenda = page.waitForResponse((response) =>
        new URL(response.url()).pathname === "/api/fazendas" &&
        response.request().method() === "POST",
    )
    await page.getByRole("button", { name: /cadastrar fazenda/i }).click()
    const fazendaCriadaResponse = await respostaCriacaoFazenda
    expect(fazendaCriadaResponse.status()).toBe(201)
    const fazendaCriada = await fazendaCriadaResponse.json() as {
        id: string
        nome: string
        clientes: { clienteId: string }[]
    }
    const fazendaCriadaId = fazendaCriada.id
    fazendaId = fazendaCriadaId
    expect(fazendaCriada.nome).toBe(nomeFazenda)
    expect(fazendaCriada.clientes.map(({ clienteId }) => clienteId)).toContain(clienteCriadoId)
    await page.getByRole("button", { name: "Concluir" }).click()

    const adminBContext = await browser.newContext()
    const consultorContext = await browser.newContext()
    const outroAdminContext = await browser.newContext()

    try {
        let adminBPage = await adminBContext.newPage()
        await login(adminBPage, ADMIN_B_EMAIL, ADMIN_B_PASSWORD)
        await expect(adminBPage.getByText("Administrador", { exact: true })).toBeVisible()
        await adminBPage.goto(`${BASE_URL}/config/clientes`, { waitUntil: "networkidle" })
        const linhaCliente = adminBPage.getByRole("row").filter({ hasText: nomeCliente })
        await expect(linhaCliente).toBeVisible()

        const respostaFazendasAdminB = await adminBContext.request.get(
            `${BASE_URL}/api/clientes/${clienteCriadoId}/fazendas?limit=10&offset=0`,
        )
        expect(respostaFazendasAdminB.ok()).toBeTruthy()
        const fazendasAdminB = await respostaFazendasAdminB.json() as {
            data: { nome: string }[]
            hasMore: boolean
        }
        expect(fazendasAdminB.data.map((fazenda) => fazenda.nome)).toContain(nomeFazenda)
        expect(fazendasAdminB.hasMore).toBe(false)
        const paginacaoFazendasInvalida = await adminBContext.request.get(
            `${BASE_URL}/api/clientes/${clienteCriadoId}/fazendas?limit=0`,
        )
        expect(paginacaoFazendasInvalida.status()).toBe(400)

        await adminBPage.goto(`${BASE_URL}/config/clientes/${clienteCriadoId}`, { waitUntil: "networkidle" })
        await expect(adminBPage.getByRole("heading", { name: nomeCliente })).toBeVisible()
        const abas = adminBPage.getByRole("navigation", { name: "Seções do cliente" })
        await expect(abas.getByRole("link", { name: /Fazendas \(1\)/ })).toBeVisible()
        await expect(abas.getByRole("link", { name: /Grupos de WhatsApp \(1\)/ })).toBeVisible()

        const respostaListaFazendas = adminBPage.waitForResponse((response) =>
            new URL(response.url()).pathname === `/api/clientes/${clienteCriadoId}/fazendas`,
        )
        await abas.getByRole("link", { name: /Fazendas/ }).click()
        const respostaFazendasUi = await respostaListaFazendas
        const fazendasUiJson = await respostaFazendasUi.json() as {
            data: { nome: string }[]
            hasMore: boolean
        }
        expect(fazendasUiJson.data.map((fazenda) => fazenda.nome)).toContain(nomeFazenda)
        await expect(adminBPage.getByText(nomeFazenda)).toBeVisible()
        await abas.getByRole("link", { name: /Grupos de WhatsApp/ }).click()
        await expect(adminBPage.getByText(nomeGrupo)).toBeVisible()
        await adminBPage.close()

        const consultorPage = await consultorContext.newPage()
        await login(consultorPage, CONSULTOR_EMAIL, CONSULTOR_PASSWORD)
        await expect(consultorPage.getByText("Consultor", { exact: true })).toBeVisible()
        const respostasListas = Promise.all(["/api/grupos", "/api/frigorificos", "/api/categorias"].map((path) =>
            consultorPage.waitForResponse((response) =>
                new URL(response.url()).pathname === path && response.status() === 200,
            ),
        ))
        await consultorPage.goto(`${BASE_URL}/consulta/nova`, { waitUntil: "networkidle" })
        await respostasListas
        if (!process.env.CI) {
            // Reinicia o HMR após a compilação inicial das rotas, antes de preencher a consulta.
            await consultorPage.reload({ waitUntil: "networkidle" })
        }
        const clienteCombobox = consultorPage.getByRole("button", {
            name: /cliente \/ produtor.*buscar ou selecionar cliente/i,
        })
        await clienteCombobox.click()
        const buscaCliente = consultorPage.getByRole("searchbox", { name: /buscar cliente \/ produtor/i })
        await buscaCliente.fill(nomeCliente)
        await consultorPage.getByRole("button", { name: new RegExp(nomeCliente, "i") }).click()

        const fazendaCombobox = consultorPage.getByRole("button", {
            name: /fazenda origem.*buscar ou selecionar fazenda/i,
        })
        await fazendaCombobox.click()
        const buscaFazenda = consultorPage.getByRole("searchbox", { name: /buscar fazenda origem/i })
        await buscaFazenda.fill(nomeFazenda)
        await consultorPage.getByRole("button", { name: new RegExp(nomeFazenda, "i") }).click()
        await consultorPage.setViewportSize({ width: 375, height: 667 })
        const nomeGrupoSelecionado = consultorPage.getByText(nomeGrupo, { exact: true })
        await expect(nomeGrupoSelecionado).toBeVisible()
        await expect(nomeGrupoSelecionado.locator("..").getByText(`Produtores: ${nomeCliente}`, { exact: true })).toBeVisible()

        for (const recurso of ["fazendas", "consultas"]) {
            const resposta = await consultorContext.request.get(
                `${BASE_URL}/api/clientes/${clienteCriadoId}/${recurso}`,
            )
            expect(resposta.status()).toBe(403)
        }
        const acessoConfiguracao = await consultorContext.request.get(
            `${BASE_URL}/config/clientes`,
            { maxRedirects: 0 },
        )
        expect(acessoConfiguracao.status()).toBe(307)
        expect(acessoConfiguracao.headers().location).toContain("/dashboard")
        await consultorPage.close()

        const prefixo = `cliente-historico-${Date.now()}`
        consultasOfflineIdPrefix = prefixo
        const [frigorifico, categoria] = await Promise.all([
            prisma.frigorifico.findFirstOrThrow(),
            prisma.categoriaAnimal.findFirstOrThrow(),
        ])
        await prisma.consulta.createMany({
            data: Array.from({ length: 11 }, (_, index) => ({
                empresaId: "empresa-test",
                clienteId: clienteCriadoId,
                fazendaId: fazendaCriadaId,
                consultorId: "consultor-test",
                frigorificoId: frigorifico.id,
                categoriaAnimalId: categoria.id,
                offlineId: `${prefixo}-${index}`,
                dataAbate: new Date(Date.UTC(2026, 0, index + 1)),
                qtdAnimais: index + 1,
                sexoAnimais: "MACHO",
                pesoVivoKg: 500,
                pesoTotalLoteKg: 5000,
                pesoCarcacaKg: 2500,
                mediaArroba: 16.6,
                rcPercentual: 50,
            })),
        })

        const primeiraPagina = await adminBContext.request.get(
            `${BASE_URL}/api/clientes/${clienteCriadoId}/consultas?limit=5&offset=0`,
        )
        expect(primeiraPagina.ok()).toBeTruthy()
        const primeiraPaginaJson = await primeiraPagina.json() as {
            data: { id: string }[]
            hasMore: boolean
        }
        expect(primeiraPaginaJson.data).toHaveLength(5)
        expect(primeiraPaginaJson.hasMore).toBe(true)

        const ultimaPagina = await adminBContext.request.get(
            `${BASE_URL}/api/clientes/${clienteCriadoId}/consultas?limit=5&offset=10`,
        )
        expect(ultimaPagina.ok()).toBeTruthy()
        const ultimaPaginaJson = await ultimaPagina.json() as {
            data: { id: string }[]
            hasMore: boolean
        }
        expect(ultimaPaginaJson.data).toHaveLength(1)
        expect(ultimaPaginaJson.hasMore).toBe(false)

        const paginacaoInvalida = await adminBContext.request.get(
            `${BASE_URL}/api/clientes/${clienteCriadoId}/consultas?limit=0`,
        )
        expect(paginacaoInvalida.status()).toBe(400)

        adminBPage = await adminBContext.newPage()
        await adminBPage.goto(`${BASE_URL}/config/clientes/${clienteCriadoId}?aba=consultas`, {
            waitUntil: "networkidle",
        })
        const historico = adminBPage.locator('section[aria-labelledby="consultas-titulo"] ul > li')
        await expect(historico).toHaveCount(10)
        await adminBPage.getByRole("button", { name: "Carregar mais abates" }).click()
        await expect(historico).toHaveCount(11)
        await adminBPage.close()

        const outroAdminPage = await outroAdminContext.newPage()
        await login(outroAdminPage, ADMIN_OTHER_EMAIL, ADMIN_OTHER_PASSWORD)
        const clientesOutraEmpresa = await outroAdminContext.request.get(`${BASE_URL}/api/clientes`)
        expect(clientesOutraEmpresa.ok()).toBeTruthy()
        const clientesOutraEmpresaJson = await clientesOutraEmpresa.json() as {
            id: string
            nomeProdutor: string
        }[]
        expect(clientesOutraEmpresaJson.some((cliente) => cliente.id === clienteCriadoId)).toBe(false)

        for (const recurso of ["fazendas", "consultas"]) {
            const resposta = await outroAdminContext.request.get(
                `${BASE_URL}/api/clientes/${clienteCriadoId}/${recurso}`,
            )
            expect(resposta.status()).toBe(404)
        }
    } finally {
        await Promise.all([
            adminBContext.close(),
            consultorContext.close(),
            outroAdminContext.close(),
        ])
    }
})
