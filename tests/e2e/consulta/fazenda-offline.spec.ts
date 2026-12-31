import { expect, test, type Page } from "@playwright/test"
import { PrismaPg } from "@prisma/adapter-pg"
import { PrismaClient } from "../../../src/generated/prisma/client"
import { assertTestDatabase } from "../../db-helpers"
import { login } from "../../fixtures/auth"
import { ADMIN_B_EMAIL, ADMIN_B_PASSWORD, CONSULTOR_EMAIL, CONSULTOR_PASSWORD } from "../../fixtures/credenciais"

test.use({ viewport: { width: 390, height: 844 } })
test.setTimeout(120_000)

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) })
const grupoId = "grupo-fazenda-offline-e2e"
const grupoSemVinculoOffline = "parceria-sem-vinculo-offline-e2e"
const fazendasCriadas: string[] = []
const consultasCriadas: string[] = []

async function limparConsultasCriadas() {
    const consulta = { offlineId: { in: consultasCriadas } }
    await expect(async () => {
        const registros = await prisma.consulta.findMany({
            where: consulta,
            select: {
                gruposNotificados: { select: { id: true } },
                whatsappLogs: { select: { grupoId: true, status: true } },
            },
        })
        for (const registro of registros) {
            expect(registro.whatsappLogs).toHaveLength(registro.gruposNotificados.length)
            expect(registro.whatsappLogs.every((log) => log.status === "FAILED")).toBe(true)
        }
    }).toPass({ timeout: 10_000 })
    await prisma.auditoriaLog.deleteMany({ where: { consulta } })
    await prisma.whatsAppLog.deleteMany({ where: { consulta } })
    await prisma.consulta.deleteMany({ where: consulta })
}

test.beforeAll(async () => {
    assertTestDatabase()
    await prisma.grupoWhatsapp.create({
        data: {
            id: grupoId, nomeGrupo: "Grupo Offline E2E", groupIdWhatsapp: "grupo-offline-e2e",
            clientes: { create: { clienteId: "cliente-test" } },
        },
    })
    await prisma.evolutionGrupoCache.create({
        data: { groupIdWhatsapp: "grupo-offline-e2e", nomeGrupo: "Grupo Offline E2E", visivelParaVinculo: true },
    })
    await prisma.evolutionGrupoCache.create({
        data: { groupIdWhatsapp: grupoSemVinculoOffline, nomeGrupo: "Parceria sem vínculo offline", visivelParaVinculo: true },
    })
})

test.afterAll(async () => {
    assertTestDatabase()
    await limparConsultasCriadas()
    await prisma.fazenda.deleteMany({ where: { id: { in: fazendasCriadas } } })
    await prisma.grupoWhatsapp.deleteMany({ where: { id: grupoId } })
    await prisma.evolutionGrupoCache.deleteMany({ where: { groupIdWhatsapp: "grupo-offline-e2e" } })
    await prisma.grupoWhatsapp.deleteMany({ where: { groupIdWhatsapp: grupoSemVinculoOffline } })
    await prisma.evolutionGrupoCache.deleteMany({ where: { groupIdWhatsapp: grupoSemVinculoOffline } })
    await prisma.$disconnect()
})

async function registrarWorker(page: Page) {
    await page.evaluate(async () => {
        await navigator.serviceWorker.register("/sw.js")
        await navigator.serviceWorker.ready
    })
}

async function obterRegistroLocal(page: Page, database: string, store: string, key: string) {
    return page.evaluate(async ({ database, store, key }) => {
        if (!(await indexedDB.databases()).some((item) => item.name === database)) return undefined
        return new Promise<unknown>((resolve, reject) => {
            const request = indexedDB.open(database)
            request.onerror = () => reject(request.error)
            request.onsuccess = () => {
                const db = request.result
                if (!db.objectStoreNames.contains(store)) { db.close(); resolve(undefined); return }
                const tx = db.transaction(store, "readonly")
                const get = tx.objectStore(store).get(key)
                tx.oncomplete = () => { db.close(); resolve(get.result) }
                tx.onerror = () => { db.close(); reject(tx.error) }
            }
        })
    }, { database, store, key })
}

async function forcarSincronizacao(page: Page) {
    await expect(async () => {
        await page.evaluate(async () => (await navigator.serviceWorker.ready).active?.postMessage({ type: "FORCE_SYNC" }))
    }).toPass({ timeout: 15_000 })
}

async function preencherRestante(page: Page) {
    await page.getByRole("button", { name: /Frigorífico:/ }).click()
    await page.getByRole("button", { name: /Frigorífico Teste/ }).click()
    await page.locator("select").selectOption({ label: "Nelore" })
    await page.getByRole("button", { name: "Próxima Etapa" }).click()
    await page.locator("input").nth(0).fill("1")
    await page.getByRole("button", { name: "Machos" }).click()
    await page.locator("input").nth(1).fill("500")
    await page.locator("input").nth(2).fill("250")
    await page.getByRole("button", { name: "Próxima Etapa" }).click()
    await page.locator("input").first().fill("1")
    await page.getByRole("button", { name: "Próxima Etapa" }).click()
    await page.locator("input").first().fill("1")
    await page.getByRole("button", { name: "Próxima Etapa" }).click()
    await page.getByRole("button", { name: "Salvar", exact: true }).click()
}

test("cadastra offline em mobile, protege a troca de usuário e sincroniza na ordem", async ({ page, browser }) => {
    await login(page, CONSULTOR_EMAIL, CONSULTOR_PASSWORD)
    await registrarWorker(page)
    const cookiesConsultor = await page.context().cookies()

    await page.goto("/consulta/nova")
    await expect.poll(() => obterRegistroLocal(page, "padroniza-localidades", "localidades", "atual")).not.toBeUndefined()
    await expect(page.getByRole("button", { name: /Cliente \/ Produtor:/ })).toBeVisible()
    await page.getByRole("button", { name: /Cliente \/ Produtor:/ }).click()
    await page.getByRole("button", { name: /Cliente Teste/ }).click()
    await page.context().setOffline(true)
    await page.getByRole("button", { name: /Incluir grupo de parceria/ }).click()
    await page.getByRole("button", { name: "Parceria sem vínculo offline" }).click()

    const nome = `Fazenda offline ${Date.now()}`
    await page.getByRole("button", { name: "Nova fazenda" }).click()
    const dialog = page.getByRole("dialog", { name: "Nova fazenda" })
    await dialog.getByPlaceholder("Nome da fazenda").fill(nome)
    await dialog.getByRole("button", { name: /Estado \(opcional\):/ }).click()
    await dialog.getByRole("button", { name: "Bahia (BA)" }).click()
    await dialog.getByRole("button", { name: /Cidade \(opcional\):/ }).click()
    await dialog.getByRole("button", { name: "Salvador" }).click()
    await dialog.getByRole("button", { name: "Cadastrar", exact: true }).click()
    await expect(page.getByText(/Salvador\/BA.*Pendente de sincronização/)).toBeVisible()
    const fazendaId = await page.evaluate(async () => new Promise<string>((resolve, reject) => {
        const req = indexedDB.open("padroniza-fazendas", 1)
        req.onerror = () => reject(req.error)
        req.onsuccess = () => {
            const db = req.result
            const tx = db.transaction("fazendas", "readonly")
            const get = tx.objectStore("fazendas").getAll()
            tx.oncomplete = () => { db.close(); resolve(get.result[0].id) }
            tx.onerror = () => reject(tx.error)
        }
    }))
    fazendasCriadas.push(fazendaId)
    await preencherRestante(page)
    await expect(page.getByText(/Registro salvo neste aparelho/)).toBeVisible()
    await expect(page.getByText(new RegExp(`${nome}.*Salvador/BA`))).toBeVisible()

    const consultaId = await page.evaluate(async () => new Promise<string>((resolve, reject) => {
        const req = indexedDB.open("padroniza-offline", 2)
        req.onerror = () => reject(req.error)
        req.onsuccess = () => {
            const db = req.result
            const tx = db.transaction("consultas-pendentes", "readonly")
            const get = tx.objectStore("consultas-pendentes").getAll()
            tx.oncomplete = () => { db.close(); resolve(get.result[0].offlineId) }
            tx.onerror = () => reject(tx.error)
        }
    }))
    consultasCriadas.push(consultaId)

    await page.getByRole("button", { name: "Sync" }).click()
    const central = page.getByRole("dialog", { name: "Central de sincronização" })
    await expect(central.getByText(nome, { exact: false })).toBeVisible()
    await expect(central.getByText(consultaId, { exact: false })).toBeVisible()
    await central.getByRole("button", { name: "Sincronizar agora" }).click()
    await expect(central.getByRole("status")).toContainText(/Sincronização solicitada|Não foi possível sincronizar/)
    await expect(central.getByText("Sem conexão com o servidor. Tente novamente quando houver rede.", { exact: true })).toHaveCount(2)
    await central.getByRole("button", { name: "Fechar" }).click()
    await page.getByRole("button", { name: "Sync" }).click()
    await expect(central.getByText("Sem conexão com o servidor. Tente novamente quando houver rede.", { exact: true })).toHaveCount(2)
    await central.getByRole("button", { name: "Fechar" }).click()

    const outroContexto = await browser.newContext({ baseURL: new URL(page.url()).origin })
    const outraPagina = await outroContexto.newPage()
    await login(outraPagina, ADMIN_B_EMAIL, ADMIN_B_PASSWORD)
    const cookiesOutroUsuario = await outroContexto.cookies()
    await page.context().addCookies(cookiesOutroUsuario)
    await page.context().setOffline(false)
    await expect(async () => {
        await forcarSincronizacao(page)
        const local = await obterRegistroLocal(page, "padroniza-fazendas", "fazendas", fazendaId) as { erroSincronizacao?: string } | undefined
        expect(local?.erroSincronizacao).toContain("Sessão ou permissão inválida")
    }).toPass({ timeout: 30_000, intervals: [1_000] })
    expect(await prisma.fazenda.findUnique({ where: { id: fazendaId } })).toBeNull()
    expect(await prisma.consulta.findFirst({ where: { offlineId: consultaId } })).toBeNull()

    await page.goto("/dashboard")
    await expect(page.getByText(nome)).toHaveCount(0)
    await page.getByRole("button", { name: "Sync" }).click()
    const centralOutroUsuario = page.getByRole("dialog", { name: "Central de sincronização" })
    await expect(centralOutroUsuario.getByText("Nenhuma pendência neste aparelho.")).toBeVisible({ timeout: 15_000 })
    await expect(centralOutroUsuario.getByText(nome, { exact: false })).toHaveCount(0)
    await centralOutroUsuario.getByRole("button", { name: "Fechar" }).click()
    await prisma.evolutionGrupoCache.update({
        where: { groupIdWhatsapp: "grupo-offline-e2e" },
        data: { visivelParaVinculo: false },
    })
    await page.context().addCookies(cookiesConsultor)
    await forcarSincronizacao(page)
    try {
        await expect(async () => {
            const local = await obterRegistroLocal(page, "padroniza-offline", "consultas-pendentes", consultaId) as { erroSincronizacao?: string } | undefined
            expect(local?.erroSincronizacao).toContain("grupos do abate não estão habilitados")
        }).toPass({ timeout: 30_000, intervals: [1_000] })
        expect(await prisma.consulta.findFirst({ where: { offlineId: consultaId } })).toBeNull()
    } finally {
        await prisma.evolutionGrupoCache.update({
            where: { groupIdWhatsapp: "grupo-offline-e2e" },
            data: { visivelParaVinculo: true },
        })
    }
    await forcarSincronizacao(page)
    await expect.poll(() => prisma.consulta.count({ where: { offlineId: consultaId, fazendaId } }), { timeout: 20_000 }).toBe(1)
    expect(await prisma.fazenda.findUnique({ where: { id: fazendaId } })).not.toBeNull()
    const consultaSincronizada = await prisma.consulta.findFirstOrThrow({
        where: { offlineId: consultaId },
        include: { gruposNotificados: true },
    })
    expect(consultaSincronizada.gruposNotificados.map((grupo) => grupo.groupIdWhatsapp).sort())
        .toEqual(["grupo-offline-e2e", grupoSemVinculoOffline].sort())
    await expect.poll(() => obterRegistroLocal(page, "padroniza-offline", "consultas-pendentes", consultaId)).toBeUndefined()
    await page.reload()
    await page.getByRole("button", { name: "Sync" }).click()
    await expect(page.getByRole("dialog", { name: "Central de sincronização" }).getByText("Nenhuma pendência neste aparelho.")).toBeVisible()
    await outroContexto.close()
})

test("oferece apenas grupos habilitados e salva exatamente os selecionados", async ({ page }) => {
    const parceiros = [
        { id: "grupo-parceria-e2e", whatsapp: "parceria-e2e", nome: "Grupo Parceria E2E", visivel: true },
        { id: "grupo-desabilitado-e2e", whatsapp: "desabilitado-e2e", nome: "Grupo Desabilitado E2E", visivel: false },
    ]
    const extra = { id: "grupo-extra-e2e", whatsapp: "extra-e2e", nome: "Grupo Extra E2E" }
    const externo = { id: "grupo-externo-e2e", whatsapp: "externo-e2e", clienteId: "cliente-externo-e2e" }
    const semVinculo = { whatsapp: "sem-vinculo-e2e", nome: "Grupo Sem Vínculo E2E" }
    try {
        for (const grupo of parceiros) {
            await prisma.grupoWhatsapp.create({
                data: {
                    id: grupo.id, groupIdWhatsapp: grupo.whatsapp, nomeGrupo: grupo.nome,
                    clientes: { create: { clienteId: "cliente-parceiro-test" } },
                },
            })
            await prisma.evolutionGrupoCache.create({
                data: { groupIdWhatsapp: grupo.whatsapp, nomeGrupo: grupo.nome, visivelParaVinculo: grupo.visivel },
            })
        }
        await prisma.cliente.create({
            data: { id: externo.clienteId, empresaId: "empresa-outra-test", nomeProdutor: "Cliente externo" },
        })
        await prisma.grupoWhatsapp.create({
            data: {
                id: externo.id, groupIdWhatsapp: externo.whatsapp, nomeGrupo: "Grupo externo",
                clientes: { create: { clienteId: externo.clienteId } },
            },
        })
        await prisma.evolutionGrupoCache.createMany({
            data: [
                { groupIdWhatsapp: externo.whatsapp, nomeGrupo: "Grupo externo", visivelParaVinculo: true },
                { groupIdWhatsapp: semVinculo.whatsapp, nomeGrupo: semVinculo.nome, visivelParaVinculo: true },
            ],
        })
        await login(page, CONSULTOR_EMAIL, CONSULTOR_PASSWORD)
        await page.goto("/consulta/nova")
        await expect.poll(async () => {
            const copia = await obterRegistroLocal(page, "padroniza-lookups", "listas", "consultor-test") as { versaoGrupos?: number } | undefined
            return copia?.versaoGrupos
        }).toBe(2)
        await page.evaluate(async () => new Promise<void>((resolve, reject) => {
            const request = indexedDB.open("padroniza-lookups", 1)
            request.onerror = () => reject(request.error)
            request.onsuccess = () => {
                const db = request.result
                const tx = db.transaction("listas", "readwrite")
                const store = tx.objectStore("listas")
                const get = store.get("consultor-test")
                get.onsuccess = () => {
                    delete get.result.versaoGrupos
                    store.put(get.result)
                }
                tx.oncomplete = () => { db.close(); resolve() }
                tx.onerror = () => { db.close(); reject(tx.error) }
            }
        }))
        await page.route("**/api/grupos", (route) => route.abort())
        await page.reload()
        await expect(page.getByText("A cópia dos grupos neste aparelho precisa ser atualizada.", { exact: false })).toBeVisible()
        await page.getByRole("button", { name: /Cliente \/ Produtor:/ }).click()
        await expect(page.getByRole("button", { name: "Cliente Teste" })).toHaveCount(0)
        await page.unroute("**/api/grupos")
        await page.reload()
        await page.getByRole("button", { name: /Cliente \/ Produtor:/ }).click()
        await page.getByRole("button", { name: /Cliente Teste/ }).click()
        await page.getByRole("button", { name: /Fazenda Origem:/ }).click()
        await page.getByRole("button", { name: /Fazenda Teste.*Salvador\/BA/ }).click()
        await page.getByRole("button", { name: /Incluir grupo de parceria/ }).click()
        const seletor = page.getByRole("dialog")
        await expect(seletor.getByRole("button", { name: /Grupo Parceria E2E/ })).toBeVisible()
        await expect(seletor.getByRole("button", { name: /Grupo Desabilitado E2E/ })).toHaveCount(0)
        await expect(seletor.getByRole("button", { name: semVinculo.nome })).toBeVisible()
        await expect(seletor.getByRole("button", { name: "Grupo externo" })).toBeVisible()
        await seletor.getByRole("button", { name: /Grupo Parceria E2E/ }).click()
        await page.getByRole("button", { name: /Incluir grupo de parceria/ }).click()
        await seletor.getByRole("button", { name: semVinculo.nome }).click()
        await page.getByRole("button", { name: /Incluir grupo de parceria/ }).click()
        await seletor.getByRole("button", { name: "Grupo externo" }).click()

        await prisma.grupoWhatsapp.create({
            data: {
                id: extra.id, groupIdWhatsapp: extra.whatsapp, nomeGrupo: extra.nome,
                clientes: { create: { clienteId: "cliente-test" } },
            },
        })
        await prisma.evolutionGrupoCache.create({
            data: { groupIdWhatsapp: extra.whatsapp, nomeGrupo: extra.nome, visivelParaVinculo: true },
        })
        const requisicao = page.waitForRequest((req) => req.url().endsWith("/api/consultas") && req.method() === "POST")
        const respostaEnvio = page.waitForResponse((response) =>
            response.url().endsWith("/api/consultas") && response.request().method() === "POST"
        )
        await preencherRestante(page)
        const dados = (await requisicao).postDataJSON() as { offlineId: string; grupoWhatsappId: string[] }
        consultasCriadas.push(dados.offlineId)
        const resposta = await respostaEnvio
        expect(resposta.status()).toBe(201)
        await expect(page.getByText(/registro de abate foi gravado com sucesso/i)).toBeVisible({ timeout: 15_000 })
        const consulta = await prisma.consulta.findFirstOrThrow({
            where: { offlineId: dados.offlineId },
            include: { gruposNotificados: { select: { id: true } } },
        })
        const grupoCriado = await prisma.grupoWhatsapp.findUniqueOrThrow({
            where: { groupIdWhatsapp: semVinculo.whatsapp },
            include: { clientes: true },
        })
        expect(grupoCriado.clientes).toHaveLength(0)
        expect(consulta.gruposNotificados.map((grupo) => grupo.id).sort()).toEqual([grupoId, parceiros[0].id, externo.id, grupoCriado.id].sort())
        expect(dados.grupoWhatsappId).toHaveLength(4)

        const recusado = await page.request.post("/api/consultas", {
            data: { ...dados, offlineId: crypto.randomUUID(), grupoWhatsappId: [parceiros[1].id] },
        })
        expect(recusado.status()).toBe(422)
        const idExterno = crypto.randomUUID()
        consultasCriadas.push(idExterno)
        const foraDaEmpresa = await page.request.post("/api/consultas", {
            data: { ...dados, offlineId: idExterno, grupoWhatsappId: [externo.id] },
        })
        expect(foraDaEmpresa.status()).toBe(201)
    } finally {
        await limparConsultasCriadas()
        await prisma.grupoWhatsapp.deleteMany({ where: { groupIdWhatsapp: { in: [...parceiros.map((grupo) => grupo.whatsapp), extra.whatsapp, externo.whatsapp, semVinculo.whatsapp] } } })
        await prisma.evolutionGrupoCache.deleteMany({ where: { groupIdWhatsapp: { in: [...parceiros.map((grupo) => grupo.whatsapp), extra.whatsapp, externo.whatsapp, semVinculo.whatsapp] } } })
        await prisma.cliente.deleteMany({ where: { id: externo.clienteId } })
    }
})

test("resposta perdida após gravação online não duplica o abate no reenvio", async ({ page }) => {
    await login(page, CONSULTOR_EMAIL, CONSULTOR_PASSWORD)
    await page.goto("/consulta/nova")
    await page.getByRole("button", { name: /Cliente \/ Produtor:/ }).click()
    await page.getByRole("button", { name: /Cliente Teste/ }).click()
    await page.getByRole("button", { name: /Fazenda Origem:/ }).click()
    await page.getByRole("button", { name: /Fazenda Teste.*Salvador\/BA/ }).click()

    let offlineId = ""
    await page.route("**/api/consultas", async (route) => {
        if (route.request().method() !== "POST") { await route.continue(); return }
        const dados = route.request().postDataJSON() as { id: string; offlineId?: string }
        expect(dados.offlineId).toBe(dados.id)
        offlineId = dados.id
        consultasCriadas.push(offlineId)
        const resposta = await route.fetch()
        expect(resposta.status()).toBe(201)
        await route.abort("failed")
    })
    await preencherRestante(page)
    await expect(page.getByText(/Registro salvo neste aparelho/)).toBeVisible()
    expect(offlineId).not.toBe("")
    const pendente = await obterRegistroLocal(page, "padroniza-offline", "consultas-pendentes", offlineId) as { offlineId: string }
    expect(pendente.offlineId).toBe(offlineId)
    await page.unroute("**/api/consultas")
    await registrarWorker(page)
    await forcarSincronizacao(page)
    await expect.poll(() => obterRegistroLocal(page, "padroniza-offline", "consultas-pendentes", offlineId)).toBeUndefined()
    expect(await prisma.consulta.count({ where: { offlineId } })).toBe(1)
})

test("reenvios e solicitações simultâneas produzem um único abate", async ({ page }) => {
    await login(page, CONSULTOR_EMAIL, CONSULTOR_PASSWORD)
    const [frigorifico, categoria] = await Promise.all([
        prisma.frigorifico.findFirstOrThrow(), prisma.categoriaAnimal.findFirstOrThrow(),
    ])
    const offlineId = crypto.randomUUID()
    consultasCriadas.push(offlineId)
    const dados = {
        offlineId, offlineUserId: "consultor-test",
        clienteId: "cliente-test", fazendaId: "fazenda-test", grupoWhatsappId: [grupoId],
        frigorificoId: frigorifico.id, categoriaAnimalId: categoria.id, dataAbate: "2026-01-01",
        qtdAnimais: 1, sexoLote: "MACHO", pesoVivoKg: 500, pesoTotalLoteKg: 250, pesoCarcacaKg: 250,
        dentes0: 1, dentes2: 0, dentes4: 0, dentes6: 0, dentes8: 0,
        gordura1: 0, gordura2: 0, gordura3: 1, gordura4: 0, gordura5: 0,
        bezerrosP: 0, bezerrosM: 0, bezerrosG: 0,
    }
    const respostas = await Promise.all([
        page.request.post("/api/consultas", { data: dados }),
        page.request.post("/api/consultas", { data: dados }),
    ])
    expect(respostas.map((resposta) => resposta.status()).sort()).toEqual([200, 201])
    const repeticao = await page.request.post("/api/consultas", { data: dados })
    expect(repeticao.status()).toBe(200)
    expect(await prisma.consulta.count({ where: { offlineId } })).toBe(1)
})
