import { z } from "zod"

export const localidadesSchema = z.array(z.object({
    id: z.string(),
    nome: z.string(),
    uf: z.string(),
    cidades: z.array(z.object({ id: z.string(), nome: z.string() })),
}))

export type Localidades = z.infer<typeof localidadesSchema>

function abrirDB(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open("padroniza-localidades", 1)
        request.onupgradeneeded = () => {
            if (!request.result.objectStoreNames.contains("localidades")) {
                request.result.createObjectStore("localidades")
            }
        }
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error ?? new Error("Erro ao abrir localidades locais."))
        request.onblocked = () => reject(new Error("Banco de localidades bloqueado por outra aba."))
    })
}

async function executar<T>(modo: IDBTransactionMode, operacao: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    const db = await abrirDB()
    return new Promise((resolve, reject) => {
        try {
            const tx = db.transaction("localidades", modo)
            const request = operacao(tx.objectStore("localidades"))
            tx.oncomplete = () => { db.close(); resolve(request.result) }
            tx.onerror = () => { db.close(); reject(tx.error ?? new Error("Erro no banco de localidades.")) }
            tx.onabort = () => { db.close(); reject(tx.error ?? new Error("Operação de localidades cancelada.")) }
        } catch (error) {
            db.close()
            reject(error)
        }
    })
}

export async function lerLocalidades(): Promise<Localidades | null> {
    const dados: unknown = await executar("readonly", (store) => store.get("atual"))
    if (dados === undefined) return null
    return localidadesSchema.parse(dados)
}

export function salvarLocalidades(dados: Localidades): Promise<IDBValidKey> {
    return executar("readwrite", (store) => store.put(dados, "atual"))
}
