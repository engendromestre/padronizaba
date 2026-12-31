import { PrismaClient } from "@/generated/prisma/client"
import { PrismaPg } from "@prisma/adapter-pg"
import { expect, test } from "@playwright/test"
import { Pool } from "pg"
import { login } from "../../fixtures/auth"
import { ADMIN_EMAIL, ADMIN_PASSWORD } from "../../fixtures/credenciais"
import { assertTestDatabase } from "../../db-helpers"

let prisma: PrismaClient

test.beforeAll(async () => {
    assertTestDatabase()
    const pool = new Pool({ connectionString: process.env.DATABASE_URL })
    prisma = new PrismaClient({ adapter: new PrismaPg(pool) })
})

test.afterAll(async () => {
    await prisma.$disconnect()
})

test("mostra clientes já vinculados primeiro no modal", async ({ page }) => {
    await login(page, ADMIN_EMAIL, ADMIN_PASSWORD)

    const prefixo = `ZZZ cliente vinculado ${Date.now()}`
    const groupIdWhatsapp = `grupo-ordem-e2e-${Date.now()}`
    const nomes = Array.from({ length: 4 }, (_, index) =>
        `${prefixo} ${String(index + 1).padStart(2, "0")}`,
    )
    const clienteIds: string[] = []

    await prisma.evolutionGrupoCache.create({
        data: {
            groupIdWhatsapp,
            nomeGrupo: "Grupo ordenação E2E",
            visivelParaVinculo: true,
        },
    })

    try {
        for (const nomeProdutor of nomes) {
            const cliente = await prisma.cliente.create({
                data: {
                    empresaId: "empresa-test",
                    nomeProdutor,
                    documento: null,
                },
                select: { id: true },
            })
            clienteIds.push(cliente.id)
        }

        const api = page.context().request
        const vinculo = await api.post("/api/grupos/vinculos", {
            data: { groupIdWhatsapp, clientIds: clienteIds },
        })
        expect(vinculo.status()).toBe(200)

        for (const [offset, firstName] of [[0, nomes[0]], [2, nomes[2]]] as const) {
            const params = new URLSearchParams({
                groupIdWhatsapp,
                limit: "2",
                offset: String(offset),
            })
            const resposta = await api.get(`/api/grupos/vinculos?${params}`)
            expect(resposta.ok()).toBeTruthy()
            const pagina = await resposta.json() as {
                data: { nomeProdutor: string; vinculado: boolean }[]
            }
            expect(pagina.data.map((cliente) => cliente.nomeProdutor)).toEqual([
                firstName,
                nomes[offset + 1],
            ])
            expect(pagina.data.every((cliente) => cliente.vinculado)).toBe(true)
        }

        await page.goto("/config/grupos-whatsapp", { waitUntil: "networkidle" })
        await page.getByPlaceholder("Buscar grupo...").fill("Grupo ordenação E2E")
        await expect(page.getByText("Grupo ordenação E2E", { exact: true })).toBeVisible({ timeout: 15_000 })
        await page.locator("label").filter({ hasText: "Grupo ordenação E2E" })
            .locator("..").getByRole("button", { name: "Vincular clientes" }).click()

        const dialog = page.getByRole("dialog")
        const clientesNoModal = dialog.locator("label")
        for (const [index, nome] of nomes.entries()) {
            const linha = clientesNoModal.nth(index)
            await expect(linha).toContainText(nome)
            await expect(linha.getByRole("checkbox")).toBeChecked()
            await expect(linha.getByRole("checkbox")).toBeDisabled()
        }
    } finally {
        await prisma.clienteGrupo.deleteMany({
            where: { grupo: { groupIdWhatsapp } },
        })
        await prisma.grupoWhatsapp.deleteMany({ where: { groupIdWhatsapp } })
        if (clienteIds.length > 0) {
            await prisma.cliente.deleteMany({ where: { id: { in: clienteIds } } })
        }
        await prisma.evolutionGrupoCache.deleteMany({ where: { groupIdWhatsapp } })
    }
})

test("vincula vários clientes a um grupo em lote sem duplicar relações", async ({ page }) => {
    await login(page, ADMIN_EMAIL, ADMIN_PASSWORD)

    const groupIdWhatsapp = `grupo-lote-e2e-${Date.now()}`
    await prisma.evolutionGrupoCache.create({
        data: {
            groupIdWhatsapp,
            nomeGrupo: "Grupo em lote E2E",
            visivelParaVinculo: true,
        },
    })

    try {
        const api = page.context().request
        const idsClientes = ["cliente-test", "cliente-parceiro-test"]
        const params = new URLSearchParams({
            groupIdWhatsapp,
            limit: "20",
            offset: "0",
        })

        const listagemInicial = await api.get(`/api/grupos/vinculos?${params}`)
        expect(listagemInicial.ok()).toBeTruthy()
        const clientesIniciais = await listagemInicial.json() as {
            data: { id: string; vinculado: boolean }[]
        }
        expect(clientesIniciais.data.filter((cliente) => idsClientes.includes(cliente.id) && !cliente.vinculado))
            .toHaveLength(idsClientes.length)

        await page.goto("/config/grupos-whatsapp", { waitUntil: "domcontentloaded" })
        await page.getByPlaceholder("Buscar grupo...").fill("Grupo em lote E2E")
        await expect(page.getByText("Grupo em lote E2E", { exact: true })).toBeVisible()
        await page.locator("label").filter({ hasText: "Grupo em lote E2E" })
            .locator("..").getByRole("button", { name: "Vincular clientes" }).click()

        const dialog = page.getByRole("dialog")
        await expect(dialog.getByRole("button", { name: "Selecionar clientes desta página" })).toBeVisible()
        await dialog.getByRole("button", { name: "Selecionar clientes desta página" }).click()
        await dialog.getByRole("button", { name: "Vincular 2 clientes" }).click()
        await expect(dialog).toBeHidden()
        await expect(page.getByText("2 clientes vinculados com sucesso.")).toBeVisible()

        const segundoVinculo = await api.post("/api/grupos/vinculos", {
            data: { groupIdWhatsapp, clientIds: idsClientes },
        })
        expect(segundoVinculo.status()).toBe(200)
        expect(await segundoVinculo.json()).toEqual({ createdCount: 0, alreadyLinkedCount: 2 })

        const listagemAtualizada = await api.get(`/api/grupos/vinculos?${params}`)
        const clientesAtualizados = await listagemAtualizada.json() as {
            data: { id: string; vinculado: boolean }[]
        }
        expect(clientesAtualizados.data.filter((cliente) => idsClientes.includes(cliente.id) && cliente.vinculado))
            .toHaveLength(idsClientes.length)
    } finally {
        await prisma.clienteGrupo.deleteMany({
            where: { grupo: { groupIdWhatsapp } },
        })
        await prisma.grupoWhatsapp.deleteMany({ where: { groupIdWhatsapp } })
        await prisma.evolutionGrupoCache.deleteMany({ where: { groupIdWhatsapp } })
    }
})

test("permite vincular o mesmo grupo a mais de um cliente", async ({ page }) => {
    await login(page, ADMIN_EMAIL, ADMIN_PASSWORD)

    const api = page.context().request
    const groupIdWhatsapp = `grupo-e2e-${Date.now()}`
    const dadosGrupo = { groupIdWhatsapp, nomeGrupo: "Grupo compartilhado E2E" }

    try {
        await prisma.evolutionGrupoCache.create({
            data: { ...dadosGrupo, visivelParaVinculo: true },
        })

        const primeiroVinculo = await api.post("/api/clientes/cliente-test/grupos", {
            data: dadosGrupo,
        })
        expect(primeiroVinculo.status()).toBe(201)
        const primeiro = await primeiroVinculo.json() as { id: string }

        const segundoVinculo = await api.post("/api/clientes/cliente-parceiro-test/grupos", {
            data: { ...dadosGrupo, isentoComplementoTaxaMin: true },
        })
        expect(segundoVinculo.status()).toBe(201)
        const segundo = await segundoVinculo.json() as { id: string; isentoComplementoTaxaMin: boolean }
        expect(segundo.isentoComplementoTaxaMin).toBe(true)
        expect(segundo.id).not.toBe(primeiro.id)

        const clientes = await api.get("/api/grupos")
        expect(clientes.ok()).toBeTruthy()
        const clientesComGrupos = await clientes.json() as {
            id: string
            grupos: { groupIdWhatsapp: string }[]
        }[]
        for (const id of ["cliente-test", "cliente-parceiro-test"]) {
            expect(clientesComGrupos.find((cliente) => cliente.id === id)
                ?.grupos.some((grupo) => grupo.groupIdWhatsapp === groupIdWhatsapp)).toBe(true)
        }

        await prisma.evolutionGrupoCache.update({
            where: { groupIdWhatsapp },
            data: { visivelParaVinculo: false },
        })
        const clientesAposDesabilitar = await api.get("/api/grupos")
        expect(clientesAposDesabilitar.ok()).toBeTruthy()
        const clientesSemGrupo = await clientesAposDesabilitar.json() as typeof clientesComGrupos
        for (const id of ["cliente-test", "cliente-parceiro-test"]) {
            expect(clientesSemGrupo.find((cliente) => cliente.id === id)
                ?.grupos.some((grupo) => grupo.groupIdWhatsapp === groupIdWhatsapp)).toBe(false)
        }

        const desvincular = await api.delete(
            `/api/clientes/cliente-test/grupos/${primeiro.id}`
        )
        expect(desvincular.ok()).toBeTruthy()

        const primeiroCliente = await api.get("/api/clientes/cliente-test/grupos")
        const segundoCliente = await api.get("/api/clientes/cliente-parceiro-test/grupos")
        expect((await primeiroCliente.json() as unknown[])).toHaveLength(0)
        expect((await segundoCliente.json() as { id: string }[]).map((grupo) => grupo.id))
            .toContain(segundo.id)
    } finally {
        await prisma.grupoWhatsapp.deleteMany({ where: { groupIdWhatsapp } })
        await prisma.evolutionGrupoCache.deleteMany({ where: { groupIdWhatsapp } })
    }
})

test("rejeita vínculo inválido e atualiza a isenção sem duplicar", async ({ page }) => {
    await login(page, ADMIN_EMAIL, ADMIN_PASSWORD)

    const api = page.context().request

    const dadosInvalidos = await api.post("/api/clientes/cliente-test/grupos", {
        data: { groupIdWhatsapp: "", nomeGrupo: "" },
    })
    expect(dadosInvalidos.status()).toBe(400)

    const dados = {
        groupIdWhatsapp: `grupo-exclusivo-e2e-${Date.now()}`,
        nomeGrupo: "Grupo exclusivo E2E",
    }

    const primeiro = await api.post("/api/clientes/cliente-test/grupos", { data: dados })
    expect(primeiro.status()).toBe(201)
    const vinculo = await primeiro.json() as { id: string; isentoComplementoTaxaMin: boolean }
    expect(vinculo.isentoComplementoTaxaMin).toBe(false)

    const atualizado = await api.post("/api/clientes/cliente-test/grupos", {
        data: { ...dados, isentoComplementoTaxaMin: true },
    })
    expect(atualizado.status()).toBe(200)
    const vinculoAtualizado = await atualizado.json() as { id: string; isentoComplementoTaxaMin: boolean }
    expect(vinculoAtualizado.id).toBe(vinculo.id)
    expect(vinculoAtualizado.isentoComplementoTaxaMin).toBe(true)

    const grupos = await api.get("/api/clientes/cliente-test/grupos")
    const vinculos = await grupos.json() as { id: string }[]
    expect(vinculos.filter((grupo) => grupo.id === vinculo.id)).toHaveLength(1)
})

test("cliente pode ser criado sem CPF/CNPJ", async ({ page }) => {
    await login(page, ADMIN_EMAIL, ADMIN_PASSWORD)

    const api = page.context().request
    const nomeProdutor = `Cliente sem documento ${Date.now()}`
    const criado = await api.post("/api/clientes", {
        data: {
            nomeProdutor,
            empresaId: "empresa-test",
            documento: null,
        },
    })

    expect(criado.status()).toBe(201)
    const cliente = await criado.json() as { id: string; documento: string | null }
    expect(cliente.documento).toBeNull()

    const listado = await api.get("/api/clientes")
    expect(listado.ok()).toBeTruthy()
    const clientes = await listado.json() as { id: string; nomeProdutor: string }[]
    expect(clientes.some((item) => item.id === cliente.id && item.nomeProdutor === nomeProdutor)).toBe(true)
})
