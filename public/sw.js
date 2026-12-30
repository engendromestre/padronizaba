// Service Worker para cache de assets estáticos e sincronização offline
// v3 — sem cache de APIs, fallback offline corrigido, logout não apaga assets

const CACHE_NAME = "padroniza-v3"
const SYNC_TAG = "sync-consultas"
const fazendasEmSincronizacao = new Map()

const ASSETS_ESTATICOS = [
    "/",
    "/dashboard",
    "/consulta/nova",
    "/login",
    "/manifest.json",
    "/icons/icon-192x192.svg",
    "/icons/icon-512x512.svg",
]

// Install: pre-cache assets estáticos
self.addEventListener("install", (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS_ESTATICOS))
    )
    self.skipWaiting()
})

// Activate: limpa apenas caches antigos do Padroniza, preserva caches de outras origens
self.addEventListener("activate", (event) => {
    event.waitUntil(
        (async () => {
            const keys = await caches.keys()
            await Promise.all(
                keys
                    .filter((key) => key.startsWith("padroniza-") && key !== CACHE_NAME)
                    .map((key) => caches.delete(key))
            )
            await self.clients.claim()
        })()
    )
})

// Fetch: estratégias por tipo de request
self.addEventListener("fetch", (event) => {
    const { request } = event
    const url = new URL(request.url)

    if (request.method !== "GET") return
    if (url.origin !== self.location.origin) return

    // Navegação de páginas — fallback explícito quando offline
    if (request.mode === "navigate") {
        event.respondWith(
            (async () => {
                try {
                    return await fetch(request)
                } catch {
                    const cachedPage = await caches.match(request)
                    if (cachedPage) return cachedPage

                    const dashboard = await caches.match("/dashboard")
                    if (dashboard) return dashboard

                    return new Response("Offline", { status: 503 })
                }
            })()
        )
        return
    }

    // Todas as rotas de API → sempre busca da rede, NUNCA cacheia
    // Dados de usuário não podem ser compartilhados entre sessões via Cache Storage
    if (url.pathname.startsWith("/api/")) {
        event.respondWith(fetch(request))
        return
    }

    // Assets estáticos → Cache First
    event.respondWith(cacheFirst(request))
})

// Background Sync
self.addEventListener("sync", (event) => {
    if (event.tag === SYNC_TAG) {
        event.waitUntil(sincronizarConsultas())
    }
})

// Mensagens do app
self.addEventListener("message", (event) => {
    if (!event.data) return

    // Fallback para Safari/iOS que não suporta Background Sync
    if (event.data.type === "FORCE_SYNC") {
        console.log("[SW] Sincronização forçada solicitada")
        event.waitUntil(sincronizarConsultas())
    }

    // Logout: NÃO apaga o cache de assets — apenas dados específicos do usuário
    // O IndexedDB é preservado: consultas pendentes não devem ser perdidas no logout
    if (event.data.type === "LOGOUT") {
        console.log("[SW] Logout detectado — sem limpeza de cache necessária")
        // APIs já não são cacheadas, então não há dados de usuário no Cache Storage
        // Consultas pendentes no IndexedDB são preservadas intencionalmente
    }
})

// Estratégia: Cache First com fallback explícito
async function cacheFirst(request) {
    const cached = await caches.match(request)
    if (cached) return cached

    try {
        const response = await fetch(request)
        if (response.ok && response.type !== "opaqueredirect") {
            const cache = await caches.open(CACHE_NAME)
            await cache.put(request, response.clone())
        }
        return response
    } catch {
        const dashboard = await caches.match("/dashboard")
        return dashboard ?? new Response("Offline", { status: 503 })
    }
}

// Sincronização de consultas pendentes
// IMPORTANTE: cada consulta deve ter usuarioId para evitar sincronização cruzada entre usuários
async function sincronizarConsultas() {
    let pendentes, fazendas
    try {
        fazendas = await lerFazendasLocais()
        pendentes = await lerConsultasPendentes()
    } catch (err) {
        console.error("[SW] Erro ao ler pendências:", err)
        throw err
    }

    const resultadosFazendas = await Promise.allSettled(
        fazendas.filter((fazenda) => !fazenda.sincronizada).map(sincronizarFazenda)
    )

    const resultados = await Promise.allSettled(
        pendentes.map(async (consulta) => {
            const fazenda = await buscarFazendaLocal(consulta.fazendaId)
            if (fazenda && !fazenda.sincronizada) await sincronizarFazenda(fazenda)
            return enviarConsulta(consulta)
        })
    )

    let sincronizadas = 0
    let falhaRemocao = false
    for (let i = 0; i < resultados.length; i++) {
        const consulta = pendentes[i]
        if (resultados[i].status === "fulfilled") {
            try {
                await removerConsultaPendente(consulta.id)
                sincronizadas++
            } catch (err) {
                console.error("[SW] Erro ao remover consulta pendente:", consulta.id, err)
                falhaRemocao = true
                const motivo = "Registro enviado, mas não foi possível atualizar a fila neste aparelho."
                try {
                    await registrarErroConsulta(consulta.id, motivo)
                } catch (erroLocal) {
                    console.error("[SW] Erro ao registrar falha do abate:", erroLocal)
                }
                await notificarConsulta("CONSULTA_SYNC_FALHOU", consulta, motivo)
                continue
            }
            await notificarConsulta("CONSULTA_SINCRONIZADA", consulta)
        } else {
            const erro = resultados[i].reason
            console.warn("[SW] Falha ao sincronizar consulta:", consulta.id, erro)
            const motivo = erro instanceof TypeError
                ? "Sem conexão com o servidor. Tente novamente quando houver rede."
                : erro instanceof Error ? erro.message : "Não foi possível sincronizar o registro de abate."
            try {
                await registrarErroConsulta(consulta.id, motivo)
            } catch (erroLocal) {
                console.error("[SW] Erro ao registrar falha do abate:", erroLocal)
            }
            await notificarConsulta("CONSULTA_SYNC_FALHOU", consulta, motivo)
        }
    }

    if (sincronizadas > 0) {
        const clients = await self.clients.matchAll()
        clients.forEach((client) =>
            client.postMessage({ type: "SYNC_COMPLETO", sincronizadas })
        )
    }

    if (falhaRemocao || [...resultadosFazendas, ...resultados].some(
        (r) => r.status === "rejected" && r.reason?.retryable !== false
    )) {
        throw new Error("Ainda há pendências para sincronizar.")
    }
}

async function notificarConsulta(type, consulta, mensagem) {
    const clients = await self.clients.matchAll()
    clients.forEach((client) => client.postMessage({
        type, id: consulta.id, offlineUserId: consulta.offlineUserId, mensagem,
    }))
}

async function notificarFazenda(type, fazenda, mensagem) {
    const clients = await self.clients.matchAll()
    clients.forEach((client) => client.postMessage({
        type, id: fazenda.id, offlineUserId: fazenda.offlineUserId, mensagem,
    }))
}

function sincronizarFazenda(fazenda) {
    const emAndamento = fazendasEmSincronizacao.get(fazenda.id)
    if (emAndamento) return emAndamento
    const operacao = enviarFazenda(fazenda).finally(() => fazendasEmSincronizacao.delete(fazenda.id))
    fazendasEmSincronizacao.set(fazenda.id, operacao)
    return operacao
}

async function enviarFazenda(fazenda) {
    try {
        const res = await fetch("/api/fazendas/sincronizar", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(fazenda),
        })
        if (!res.ok) {
            const mensagens = {
                400: "Dados da fazenda ou cidade inválidos. Contate um administrador.",
                401: "Sessão expirada. Entre novamente com o usuário que cadastrou a fazenda.",
                403: "Sessão ou permissão inválida. Entre com o usuário que cadastrou a fazenda.",
                404: "Cliente não encontrado ou inativo. Contate um administrador.",
                409: "Conflito no cadastro da fazenda. Contate um administrador.",
                429: "Muitas tentativas. Tente novamente mais tarde.",
            }
            const erro = new Error(mensagens[res.status] ?? "Não foi possível conectar ao servidor. Tente novamente.")
            erro.retryable = res.status >= 500 || res.status === 408 || res.status === 429
            throw erro
        }
        await marcarFazendaSincronizada(fazenda.id)
        await notificarFazenda("FAZENDA_SINCRONIZADA", fazenda)
    } catch (err) {
        console.error("[SW] Erro ao sincronizar fazenda:", fazenda.id, err)
        const motivo = err instanceof TypeError
            ? "Sem conexão com o servidor. Tente novamente quando houver rede."
            : err instanceof Error ? err.message : "Não foi possível sincronizar a fazenda. Tente novamente."
        try {
            await registrarErroFazenda(fazenda.id, motivo)
        } catch (erroLocal) {
            console.error("[SW] Erro ao registrar falha da fazenda:", erroLocal)
        }
        await notificarFazenda("FAZENDA_SYNC_FALHOU", fazenda, motivo)
        throw err
    }
}

async function enviarConsulta(consulta) {
    console.log(`[SW] Tentando sincronizar consulta: ${consulta.id}`)
    const res = await fetch("/api/consultas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(consulta),
    })

    if (!res.ok) {
        const mensagens = {
            400: "Dados do abate recusados. Contate um administrador.",
            401: "Sessão expirada. Entre novamente com o usuário que registrou o abate.",
            403: "Sessão ou permissão inválida. Entre com o usuário que registrou o abate.",
            404: "Dados do abate não encontrados. Contate um administrador.",
            409: "Conflito no registro de abate. Contate um administrador.",
            422: "Um ou mais grupos do abate não estão habilitados ou disponíveis. Contate um administrador para reativá-los e tente novamente.",
            429: "Muitas tentativas. Tente novamente mais tarde.",
        }
        const erro = new Error(mensagens[res.status] ?? "Não foi possível sincronizar o registro de abate. Tente novamente.")
        erro.retryable = res.status >= 500 || res.status === 408 || res.status === 429
        throw erro
    }

    return res.json()
}

function abrirFazendasDB() {
    return new Promise((resolve, reject) => {
        const req = indexedDB.open("padroniza-fazendas", 1)
        req.onupgradeneeded = () => {
            if (!req.result.objectStoreNames.contains("fazendas")) {
                req.result.createObjectStore("fazendas", { keyPath: "id" })
            }
        }
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
        req.onblocked = () => reject(new Error("Banco de fazendas bloqueado."))
    })
}

async function lerFazendasLocais() {
    const db = await abrirFazendasDB()
    return new Promise((resolve, reject) => {
        const tx = db.transaction("fazendas", "readonly")
        const req = tx.objectStore("fazendas").getAll()
        tx.oncomplete = () => { db.close(); resolve(req.result) }
        tx.onerror = () => { db.close(); reject(tx.error) }
        tx.onabort = () => { db.close(); reject(tx.error ?? new Error("Leitura cancelada.")) }
    })
}

async function buscarFazendaLocal(id) {
    const db = await abrirFazendasDB()
    return new Promise((resolve, reject) => {
        const tx = db.transaction("fazendas", "readonly")
        const req = tx.objectStore("fazendas").get(id)
        tx.oncomplete = () => { db.close(); resolve(req.result) }
        tx.onerror = () => { db.close(); reject(tx.error) }
        tx.onabort = () => { db.close(); reject(tx.error ?? new Error("Leitura cancelada.")) }
    })
}

async function marcarFazendaSincronizada(id) {
    const db = await abrirFazendasDB()
    return new Promise((resolve, reject) => {
        const tx = db.transaction("fazendas", "readwrite")
        const store = tx.objectStore("fazendas")
        const req = store.get(id)
        req.onsuccess = () => {
            if (req.result) store.put({ ...req.result, sincronizada: true, erroSincronizacao: null })
        }
        tx.oncomplete = () => { db.close(); resolve() }
        tx.onerror = () => { db.close(); reject(tx.error) }
        tx.onabort = () => { db.close(); reject(tx.error ?? new Error("Gravação cancelada.")) }
    })
}

async function registrarErroFazenda(id, motivo) {
    const db = await abrirFazendasDB()
    return new Promise((resolve, reject) => {
        const tx = db.transaction("fazendas", "readwrite")
        const store = tx.objectStore("fazendas")
        const req = store.get(id)
        req.onsuccess = () => {
            if (req.result && !req.result.sincronizada) store.put({ ...req.result, erroSincronizacao: motivo })
        }
        tx.oncomplete = () => { db.close(); resolve() }
        tx.onerror = () => { db.close(); reject(tx.error) }
        tx.onabort = () => { db.close(); reject(tx.error ?? new Error("Gravação cancelada.")) }
    })
}

// IndexedDB helpers com tratamento de erro
function abrirDB() {
    return new Promise((resolve, reject) => {
        const req = indexedDB.open("padroniza-offline", 2)
        req.onupgradeneeded = () => {
            if (!req.result.objectStoreNames.contains("consultas-pendentes")) {
                req.result.createObjectStore("consultas-pendentes", { keyPath: "id" })
            }
        }
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
        req.onblocked = () => reject(new Error("Banco offline bloqueado."))
    })
}

async function lerConsultasPendentes() {
    const db = await abrirDB()
    return new Promise((resolve, reject) => {
        const tx = db.transaction("consultas-pendentes", "readonly")
        const req = tx.objectStore("consultas-pendentes").getAll()
        tx.oncomplete = () => { db.close(); resolve(req.result) }
        tx.onerror = () => { db.close(); reject(tx.error) }
        tx.onabort = () => { db.close(); reject(tx.error ?? new Error("Leitura cancelada.")) }
    })
}

async function registrarErroConsulta(id, motivo) {
    const db = await abrirDB()
    return new Promise((resolve, reject) => {
        const tx = db.transaction("consultas-pendentes", "readwrite")
        const store = tx.objectStore("consultas-pendentes")
        const req = store.get(id)
        req.onsuccess = () => {
            if (req.result) store.put({ ...req.result, erroSincronizacao: motivo })
        }
        tx.oncomplete = () => { db.close(); resolve() }
        tx.onerror = () => { db.close(); reject(tx.error) }
        tx.onabort = () => { db.close(); reject(tx.error ?? new Error("Gravação cancelada.")) }
    })
}

async function removerConsultaPendente(id) {
    const db = await abrirDB()
    return new Promise((resolve, reject) => {
        const tx = db.transaction("consultas-pendentes", "readwrite")
        tx.objectStore("consultas-pendentes").delete(id)
        tx.oncomplete = () => { db.close(); resolve() }
        tx.onerror = () => { db.close(); reject(tx.error) }
        tx.onabort = () => { db.close(); reject(tx.error ?? new Error("Remoção cancelada.")) }
    })
}
