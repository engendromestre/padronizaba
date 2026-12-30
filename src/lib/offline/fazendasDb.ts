export interface FazendaLocal {
    id: string
    nome: string
    clienteId: string
    cidadeId: string | null
    cidade?: { nome: string; estado: { uf: string } } | null
    offlineUserId: string
    sincronizada: boolean
    erroSincronizacao?: string | null
}

const DB_NAME = "padroniza-fazendas"
const STORE = "fazendas"

function abrirDB(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, 1)
        request.onupgradeneeded = () => {
            if (!request.result.objectStoreNames.contains(STORE)) {
                request.result.createObjectStore(STORE, { keyPath: "id" })
            }
        }
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error ?? new Error("Erro ao abrir as fazendas locais."))
        request.onblocked = () => reject(new Error("Banco de fazendas bloqueado por outra aba."))
    })
}

async function executar<T>(
    modo: IDBTransactionMode,
    operacao: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
    const db = await abrirDB()
    return new Promise((resolve, reject) => {
        try {
            const tx = db.transaction(STORE, modo)
            const request = operacao(tx.objectStore(STORE))
            tx.oncomplete = () => { db.close(); resolve(request.result) }
            tx.onerror = () => { db.close(); reject(tx.error ?? new Error("Erro ao acessar as fazendas locais.")) }
            tx.onabort = () => { db.close(); reject(tx.error ?? new Error("Operação local cancelada.")) }
        } catch (error) {
            db.close()
            reject(error)
        }
    })
}

export function salvarFazendaLocal(fazenda: FazendaLocal): Promise<IDBValidKey> {
    return executar("readwrite", (store) => store.add(fazenda))
}

export function listarFazendasLocais(): Promise<FazendaLocal[]> {
    return executar("readonly", (store) => store.getAll())
}

export function buscarFazendaLocal(id: string): Promise<FazendaLocal | undefined> {
    return executar("readonly", (store) => store.get(id))
}

export function removerFazendaLocal(id: string): Promise<undefined> {
    return executar("readwrite", (store) => store.delete(id))
}
