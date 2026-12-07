import { expect, test } from "@playwright/test"
import { login } from "../../fixtures/auth"
import { ADMIN_EMAIL, ADMIN_PASSWORD } from "../../fixtures/credenciais"

test("permite vincular o mesmo grupo a mais de um cliente", async ({ page }) => {
    await login(page, ADMIN_EMAIL, ADMIN_PASSWORD)

    const api = page.context().request
    const groupIdWhatsapp = `grupo-e2e-${Date.now()}`
    const dadosGrupo = { groupIdWhatsapp, nomeGrupo: "Grupo compartilhado E2E" }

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
    expect(clientesComGrupos.find((cliente) => cliente.id === "cliente-test")
        ?.grupos.some((grupo) => grupo.groupIdWhatsapp === groupIdWhatsapp)).toBe(true)
    expect(clientesComGrupos.find((cliente) => cliente.id === "cliente-parceiro-test")
        ?.grupos.some((grupo) => grupo.groupIdWhatsapp === groupIdWhatsapp)).toBe(true)

    const desvincular = await api.delete(
        `/api/clientes/cliente-test/grupos/${primeiro.id}`
    )
    expect(desvincular.ok()).toBeTruthy()

    const primeiroCliente = await api.get("/api/clientes/cliente-test/grupos")
    const segundoCliente = await api.get("/api/clientes/cliente-parceiro-test/grupos")
    expect((await primeiroCliente.json() as unknown[])).toHaveLength(0)
    expect((await segundoCliente.json() as { id: string }[]).map((grupo) => grupo.id))
        .toContain(segundo.id)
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
