import { expect, test } from "@playwright/test"
import { login } from "../../fixtures/auth"
import { ADMIN_EMAIL, ADMIN_PASSWORD } from "../../fixtures/credenciais"

test("pagina os frigorificos em lotes de 20", async ({ page }) => {
    await login(page, ADMIN_EMAIL, ADMIN_PASSWORD)

    const api = page.context().request
    const estados = await api.get("/api/estados")
    expect(estados.ok()).toBeTruthy()
    const listaEstados = await estados.json() as { id: string }[]
    expect(listaEstados.length).toBeGreaterThan(0)

    const cidades = await api.get(`/api/cidades?estadoId=${listaEstados[0].id}`)
    expect(cidades.ok()).toBeTruthy()
    const listaCidades = await cidades.json() as { id: string }[]
    expect(listaCidades.length).toBeGreaterThan(0)

    const unique = Date.now()
    for (let index = 0; index < 21; index++) {
        const criado = await api.post("/api/frigorificos", {
            data: {
                nome: `Frigorífico E2E ${unique}-${index}`,
                cnpj: `E2E-${unique}-${index}`,
                cidadeId: listaCidades[0].id,
            },
        })
        expect(criado.status()).toBe(201)
    }

    const primeiraPagina = await api.get("/api/frigorificos?limit=20&offset=0")
    expect(primeiraPagina.ok()).toBeTruthy()
    const primeira = await primeiraPagina.json() as {
        data: unknown[]
        hasMore: boolean
    }
    expect(primeira.data).toHaveLength(20)
    expect(primeira.hasMore).toBe(true)

    const segundaPagina = await api.get("/api/frigorificos?limit=20&offset=20")
    expect(segundaPagina.ok()).toBeTruthy()
    const segunda = await segundaPagina.json() as {
        data: unknown[]
        hasMore: boolean
    }
    expect(segunda.data.length).toBeGreaterThanOrEqual(2)
    expect(segunda.hasMore).toBe(false)

    const parametrosInvalidos = await api.get("/api/frigorificos?limit=0&offset=-1")
    expect(parametrosInvalidos.status()).toBe(400)
})
