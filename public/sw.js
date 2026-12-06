// Service Worker para cache de assets estáticos e sincronização offline
// v3 — sem cache de APIs, fallback offline corrigido, logout não apaga assets

const CACHE_NAME = "padroniza-v3"
const SYNC_TAG = "sync-consultas"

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
    let pendentes
    try {
        pendentes = await lerConsultasPendentes()
    } catch (err) {
        console.error("[SW] Erro ao ler consultas pendentes:", err)
        return
    }

    if (pendentes.length === 0) return

    const resultados = await Promise.allSettled(
        pendentes.map((consulta) => enviarConsulta(consulta))
    )

    for (let i = 0; i < resultados.length; i++) {
        if (resultados[i].status === "fulfilled") {
            try {
                await removerConsultaPendente(pendentes[i].id)
            } catch (err) {
                console.error("[SW] Erro ao remover consulta pendente:", pendentes[i].id, err)
            }
        } else {
            console.warn("[SW] Falha ao sincronizar consulta:", pendentes[i].id, resultados[i].reason)
        }
    }

    const sincronizadas = resultados.filter((r) => r.status === "fulfilled").length
    if (sincronizadas > 0) {
        const clients = await self.clients.matchAll()
        clients.forEach((client) =>
            client.postMessage({ type: "SYNC_COMPLETO", sincronizadas })
        )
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
        const erroTexto = await res.text()
        throw new Error(`Erro ${res.status}: ${erroTexto}`)
    }

    return res.json()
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
    })
}

async function lerConsultasPendentes() {
    const db = await abrirDB()
    return new Promise((resolve, reject) => {
        const tx = db.transaction("consultas-pendentes", "readonly")
        const req = tx.objectStore("consultas-pendentes").getAll()
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
    })
}

async function removerConsultaPendente(id) {
    const db = await abrirDB()
    return new Promise((resolve, reject) => {
        const tx = db.transaction("consultas-pendentes", "readwrite")
        tx.objectStore("consultas-pendentes").delete(id)
        tx.oncomplete = () => resolve()
        tx.onerror = () => reject(tx.error)
    })
}
