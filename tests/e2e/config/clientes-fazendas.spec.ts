import { expect, test } from "@playwright/test"
import { assertTestDatabase } from "../../db-helpers"
import { login } from "../../fixtures/auth"
import { ADMIN_EMAIL, ADMIN_PASSWORD } from "../../fixtures/credenciais"

const fazendasCriadas: string[] = []

test.beforeEach(() => {
    assertTestDatabase()
})

test.afterEach(async ({ page }) => {
    const api = page.context().request
    for (const id of fazendasCriadas.splice(0)) {
        const response = await api.delete(`/api/fazendas/${id}`)
        expect(response.ok()).toBeTruthy()
    }
})

test("vincula e desvincula fazendas existentes sem confundir nomes iguais", async ({ page }) => {
    await login(page, ADMIN_EMAIL, ADMIN_PASSWORD)

    const api = page.context().request
    const nome = `Fazenda compartilhável ${Date.now()}`
    const idsFazendas: string[] = []

    for (let index = 0; index < 2; index++) {
        const response = await api.post("/api/fazendas", {
            data: { nome, clienteId: "cliente-test", cidadeId: null },
        })
        expect(response.status()).toBe(201)
        const fazenda = await response.json() as { id: string }
        idsFazendas.push(fazenda.id)
        fazendasCriadas.push(fazenda.id)
    }
    expect(idsFazendas[0]).not.toBe(idsFazendas[1])

    await page.goto("/config/clientes/cliente-parceiro-test?aba=fazendas", {
        waitUntil: "networkidle",
    })
    await expect(page.getByRole("heading", { name: "Fazendas" })).toBeVisible()
    await page.getByRole("button", { name: "Vincular existente" }).click()

    const dialog = page.getByRole("dialog", { name: "Vincular fazenda existente" })
    await expect(dialog).toBeVisible()
    await dialog.getByLabel("Buscar fazenda").fill(nome)
    const resultados = dialog.getByRole("listitem").filter({ hasText: nome })
    await expect(resultados).toHaveCount(2)
    await resultados.first().getByRole("button", { name: "Vincular" }).click()
    await expect(dialog).toBeHidden()

    const respostaParceiro = await api.get(
        "/api/clientes/cliente-parceiro-test/fazendas?limit=20&offset=0",
    )
    const fazendasParceiro = await respostaParceiro.json() as {
        data: { id: string; nome: string }[]
    }
    expect(fazendasParceiro.data).toHaveLength(1)
    expect(idsFazendas).toContain(fazendasParceiro.data[0].id)

    const fazendasDonoResponse = await api.get(
        "/api/clientes/cliente-test/fazendas?limit=20&offset=0",
    )
    const fazendasDono = await fazendasDonoResponse.json() as {
        data: { id: string; nome: string }[]
    }
    expect(fazendasDono.data.filter((fazenda) => fazenda.nome === nome)).toHaveLength(2)

    const linhaFazenda = page.getByRole("listitem").filter({ hasText: nome })
    await expect(linhaFazenda).toHaveCount(1)
    await linhaFazenda.getByRole("button", { name: "Desvincular" }).click()
    const confirmacao = page.getByRole("alertdialog", { name: "Desvincular fazenda?" })
    await confirmacao.getByRole("button", { name: "Desvincular" }).click()
    await expect(linhaFazenda).toHaveCount(0)

    const respostaParceiroAtualizada = await api.get(
        "/api/clientes/cliente-parceiro-test/fazendas?limit=20&offset=0",
    )
    expect((await respostaParceiroAtualizada.json() as { data: unknown[] }).data).toHaveLength(0)

    const respostaDonoAtualizada = await api.get(
        "/api/clientes/cliente-test/fazendas?limit=20&offset=0",
    )
    expect((await respostaDonoAtualizada.json() as { data: { id: string }[] }).data)
        .toEqual(expect.arrayContaining([
            expect.objectContaining({ id: idsFazendas[0] }),
            expect.objectContaining({ id: idsFazendas[1] }),
        ]))
})
