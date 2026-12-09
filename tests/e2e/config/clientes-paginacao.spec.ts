import { expect, test } from "@playwright/test"
import { login } from "../../fixtures/auth"
import { ADMIN_EMAIL, ADMIN_PASSWORD } from "../../fixtures/credenciais"

test.setTimeout(90_000)

const clientesCriados: string[] = []

test.afterEach(async ({ page }) => {
    for (const clienteId of clientesCriados.splice(0)) {
        const resposta = await page.context().request.delete(`/api/clientes/${clienteId}`)
        expect(resposta.ok()).toBeTruthy()
    }
})

test("carrega clientes em páginas e pesquisa no servidor", async ({ page }) => {
    await login(page, ADMIN_EMAIL, ADMIN_PASSWORD)

    const api = page.context().request
    const sufixo = Date.now()
    const nomes = Array.from({ length: 21 }, (_, index) =>
        `zz Paginação E2E ${sufixo} ${index.toString().padStart(2, "0")}`
    )

    for (const nomeProdutor of nomes) {
        const resposta = await api.post("/api/clientes", {
            data: {
                nomeProdutor,
                empresaId: "empresa-test",
                documento: null,
            },
        })
        expect(resposta.status()).toBe(201)
        clientesCriados.push((await resposta.json() as { id: string }).id)
    }

    const primeiraResposta = await api.get("/api/clientes?limit=10&offset=0")
    expect(primeiraResposta.ok()).toBeTruthy()
    const primeira = await primeiraResposta.json() as {
        data: { id: string }[]
        hasMore: boolean
    }
    expect(primeira.data).toHaveLength(10)
    expect(primeira.hasMore).toBe(true)

    const segundaResposta = await api.get("/api/clientes?limit=10&offset=10")
    expect(segundaResposta.ok()).toBeTruthy()
    const segunda = await segundaResposta.json() as {
        data: { id: string }[]
        hasMore: boolean
    }
    expect(segunda.data).toHaveLength(10)
    expect(segunda.hasMore).toBe(true)

    const terceiraResposta = await api.get("/api/clientes?limit=10&offset=20")
    expect(terceiraResposta.ok()).toBeTruthy()
    const terceira = await terceiraResposta.json() as {
        data: { id: string }[]
        hasMore: boolean
    }
    expect(terceira.hasMore).toBe(false)
    expect([...primeira.data, ...segunda.data, ...terceira.data].map((cliente) => cliente.id))
        .toEqual(expect.arrayContaining(clientesCriados))

    await page.goto("/config/clientes", { waitUntil: "networkidle" })
    await expect(page.getByRole("row").filter({ hasText: nomes[20] })).toHaveCount(0)
    await page.getByRole("button", { name: /carregar mais resultados/i }).click()
    await expect(page.getByRole("row").filter({ hasText: nomes[20] })).toHaveCount(0)
    await page.getByRole("button", { name: /carregar mais resultados/i }).click()
    await expect(page.getByRole("row").filter({ hasText: nomes[20] })).toBeVisible()

    const busca = page.getByPlaceholder("Buscar produtor...")
    await busca.fill(nomes[20])
    await expect(page.getByRole("row").filter({ hasText: nomes[20] })).toBeVisible()
    await expect(page.getByRole("button", { name: /carregar mais resultados/i })).toHaveCount(0)

    await busca.fill("Empresa Teste")
    await expect(page.getByRole("row")).toHaveCount(11)
    await expect(page.getByRole("button", { name: /carregar mais resultados/i })).toBeVisible()
})
