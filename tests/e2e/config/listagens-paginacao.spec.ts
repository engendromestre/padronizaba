import { expect, test } from "@playwright/test"
import { login } from "../../fixtures/auth"
import { ADMIN_EMAIL, ADMIN_PASSWORD } from "../../fixtures/credenciais"

test.setTimeout(120_000)

test("endpoints das listagens paginadas retornam envelope consistente", async ({ page }) => {
    await login(page, ADMIN_EMAIL, ADMIN_PASSWORD)

    const api = page.context().request
    const rotas = [
        "/api/categorias?limit=10&offset=0&search=",
        "/api/empresas?limit=10&offset=0&search=",
        "/api/fazendas?limit=10&offset=0&search=",
        "/api/admin/users?limit=10&offset=0&search=",
        "/api/evolution/grupos/cache?limit=10&offset=0&search=",
    ]

    for (const rota of rotas) {
        const resposta = await api.get(rota)
        expect(resposta.ok(), rota).toBeTruthy()
        const pagina = await resposta.json() as {
            data: unknown[]
            hasMore: boolean
        }
        expect(Array.isArray(pagina.data), rota).toBe(true)
        expect(typeof pagina.hasMore, rota).toBe("boolean")
        expect(pagina.data.length, rota).toBeLessThanOrEqual(10)
    }

})

test("endpoints preservam o formato legado quando não recebem parâmetros", async ({ page }) => {
    await login(page, ADMIN_EMAIL, ADMIN_PASSWORD)

    const api = page.context().request
    const rotas = [
        "/api/categorias",
        "/api/empresas",
        "/api/fazendas",
        "/api/admin/users",
        "/api/evolution/grupos/cache",
    ]

    for (const rota of rotas) {
        const resposta = await api.get(rota)
        expect(resposta.ok(), rota).toBeTruthy()
        expect(Array.isArray(await resposta.json()), rota).toBe(true)
    }
})
