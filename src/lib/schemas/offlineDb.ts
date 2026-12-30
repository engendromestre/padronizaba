import type { ConsultaForm } from "@/lib/schemas/consulta";

export interface PayloadOffline extends ConsultaForm {
    id: string;
    offlineId?: string;
    offlineUserId?: string;
    _savedAt: string;
    erroSincronizacao?: string | null;
}

function abrirBancoConsultas(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open("padroniza-offline", 2);
        request.onupgradeneeded = () => {
            const db = request.result;
            if (!db.objectStoreNames.contains("consultas-pendentes")) {
                db.createObjectStore("consultas-pendentes", { keyPath: "id" });
            }
        };
        request.onerror = () => reject(request.error ?? new Error("Erro ao abrir o banco offline."));
        request.onblocked = () => reject(new Error("Banco offline bloqueado por outra aba."));
        request.onsuccess = () => resolve(request.result);
    });
}

async function executar<T>(
    modo: IDBTransactionMode,
    operacao: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
    const db = await abrirBancoConsultas();
    return new Promise((resolve, reject) => {
        try {
            const tx = db.transaction("consultas-pendentes", modo);
            const request = operacao(tx.objectStore("consultas-pendentes"));
            tx.oncomplete = () => { db.close(); resolve(request.result); };
            tx.onerror = () => { db.close(); reject(tx.error ?? new Error("Erro no banco offline.")); };
            tx.onabort = () => { db.close(); reject(tx.error ?? new Error("Operação offline cancelada.")); };
        } catch (error) {
            db.close();
            reject(error);
        }
    });
}

export async function salvarConsultaOffline(data: PayloadOffline): Promise<void> {
    await executar("readwrite", (store) => store.put({
        ...data,
        offlineId: data.offlineId ?? data.id,
    }));
}

export function listarConsultasPendentes(): Promise<PayloadOffline[]> {
    return executar("readonly", (store) => store.getAll());
}
