"use client"

import { DataTable } from "@/components/data-table/DataTable"
import { PageHeader } from "@/components/layout/PageHeader"
import { ToastList } from "@/components/ui/ToastList"
import { useToast } from "@/components/ui/useToast"
import { DEFAULT_PAGE_SIZE } from "@/lib/pagination"
import { useRouter } from "next/navigation"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { ClienteItem, createColumns } from "./columns"
import { ClienteModal } from "./modals/ClienteModal"
import { ClienteDetalhesModal } from "./modals/ClienteDetalhesModal"

interface ClientesPage {
    data: ClienteItem[]
    hasMore: boolean
}

interface Empresa {
    id: string
    nome: string
}

interface ClientesClientProps {
    initialClientes: ClienteItem[]
    initialHasMore: boolean
    empresas: Empresa[]
    isSuperAdmin: boolean
    isAdmin: boolean
}

export function ClientesClient({ initialClientes, initialHasMore, empresas, isSuperAdmin, isAdmin }: ClientesClientProps) {
    const router = useRouter()
    const { toasts, addToast } = useToast()

    const [clientes, setClientes] = useState<ClienteItem[]>(initialClientes ?? [])
    const [hasMore, setHasMore] = useState(initialHasMore)
    const [search, setSearch] = useState("")
    const [isLoading, setIsLoading] = useState(false)
    const [isLoadingMore, setIsLoadingMore] = useState(false)
    const [modalOpen, setModalOpen] = useState(false)
    const [clienteSelecionado, setClienteSelecionado] = useState<ClienteItem | null>(null)
    const [clienteDetalhes, setClienteDetalhes] = useState<ClienteItem | null>(null)
    const [confirmDelete, setConfirmDelete] = useState<ClienteItem | null>(null)
    const [isDeleting, setIsDeleting] = useState(false)
    const requestId = useRef(0)
    const currentSearch = useRef(search)
    const searchWasChanged = useRef(false)

    const buscarPagina = useCallback(async (termo: string, offset: number): Promise<ClientesPage> => {
        const params = new URLSearchParams({
            limit: String(DEFAULT_PAGE_SIZE),
            offset: String(offset),
            search: termo,
        })
        const res = await fetch(`/api/clientes?${params}`)
        const json = await res.json()

        if (!res.ok) {
            throw new Error(json.error ?? "Erro ao carregar clientes.")
        }
        if (!Array.isArray(json.data) || typeof json.hasMore !== "boolean") {
            throw new Error("Resposta inesperada ao carregar clientes.")
        }

        return json as ClientesPage
    }, [])

    const handleSearchChange = useCallback((value: string) => {
        currentSearch.current = value
        searchWasChanged.current = true
        setSearch(value)
    }, [])

    useEffect(() => {
        if (!searchWasChanged.current) return

        let cancelled = false
        const currentRequestId = ++requestId.current
        setIsLoading(true)
        const timeout = setTimeout(async () => {
            try {
                const page = await buscarPagina(search, 0)
                if (cancelled || currentRequestId !== requestId.current) return
                setClientes(page.data)
                setHasMore(page.hasMore)
            } catch (error) {
                if (!cancelled && currentRequestId === requestId.current) {
                    addToast("error", error instanceof Error ? error.message : "Erro de conexão ao carregar clientes.")
                }
            } finally {
                if (!cancelled && currentRequestId === requestId.current) setIsLoading(false)
            }
        }, 300)

        return () => {
            clearTimeout(timeout)
            cancelled = true
        }
    }, [search, buscarPagina, addToast])

    const carregarMais = useCallback(async () => {
        if (isLoadingMore || !hasMore) return
        const termo = currentSearch.current
        const currentRequestId = requestId.current
        setIsLoadingMore(true)
        try {
            const page = await buscarPagina(termo, clientes.length)
            if (currentRequestId !== requestId.current || termo !== currentSearch.current) return
            setClientes((prev) => [...prev, ...page.data])
            setHasMore(page.hasMore)
        } catch (error) {
            addToast("error", error instanceof Error ? error.message : "Erro de conexão ao carregar clientes.")
        } finally {
            setIsLoadingMore(false)
        }
    }, [addToast, buscarPagina, clientes.length, hasMore, isLoadingMore])

    const recarregar = useCallback(async () => {
        const currentRequestId = ++requestId.current
        setIsLoading(true)
        try {
            const page = await buscarPagina(currentSearch.current, 0)
            if (currentRequestId !== requestId.current) return
            setClientes(page.data)
            setHasMore(page.hasMore)
        } catch (error) {
            addToast("error", error instanceof Error ? error.message : "Erro ao carregar clientes.")
        } finally {
            if (currentRequestId === requestId.current) setIsLoading(false)
        }
    }, [addToast, buscarPagina])

    const handleEdit = useCallback((cliente: ClienteItem) => {
        setClienteSelecionado(cliente)
        setModalOpen(true)
    }, [])

    const handleView = useCallback((cliente: ClienteItem) => {
        setClienteDetalhes(cliente)
    }, [])

    const handleDelete = useCallback((cliente: ClienteItem) => {
        setConfirmDelete(cliente)
    }, [])

    async function confirmarDelete() {
        if (!confirmDelete) return
        setIsDeleting(true)
        try {
            const res = await fetch(`/api/clientes/${confirmDelete.id}`, { method: "DELETE" })
            if (!res.ok) {
                const json = await res.json()
                addToast("error", json.error ?? "Erro ao excluir cliente.")
                return
            }
            addToast("success", "Cliente desativado com sucesso.")
            setConfirmDelete(null)
            await recarregar()
            router.refresh()
        } catch {
            addToast("error", "Erro de conexão. Tente novamente.")
        } finally {
            setIsDeleting(false)
        }
    }

    const columns = useMemo(() =>
        createColumns({
            onView: handleView,
            onEdit: handleEdit,
            onDelete: handleDelete,
            canEdit: isSuperAdmin || isAdmin,
        }),
        [handleView, handleEdit, handleDelete, isSuperAdmin, isAdmin]
    )

    const podeGerenciar = isSuperAdmin || isAdmin

    const headerActions = podeGerenciar ? (
        <button
            onClick={() => { setClienteSelecionado(null); setModalOpen(true) }}
            className="flex items-center gap-2 px-5 py-3 bg-primary text-white rounded-xl text-sm font-semibold hover:bg-primary-700 active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap"
        >
            + Novo Cliente
        </button>
    ) : undefined


    return (
        <div className="bg-background">
            <PageHeader
                title="Clientes"
                subtitle="Gerencie os produtores vinculados à empresa."
            />

            <div className="px-4 pt-4">
                <DataTable
                    columns={columns}
                    data={clientes}
                    searchPlaceholder="Buscar produtor..."
                    searchValue={search}
                    onSearchChange={handleSearchChange}
                    isLoading={isLoading}
                    hasMore={hasMore && !isLoading}
                    onLoadMore={carregarMais}
                    isLoadingMore={isLoadingMore}
                    headerActions={headerActions}
                />
            </div>

            {/* Modal criar/editar */}
            {modalOpen && (
                <ClienteModal
                    cliente={clienteSelecionado}
                    empresas={empresas}
                    onClose={() => { setModalOpen(false); setClienteSelecionado(null) }}
                    onSuccess={async () => {
                        addToast("success", clienteSelecionado ? "Cliente atualizado!" : "Cliente cadastrado!")
                        await recarregar()
                        router.refresh()
                    }}
                />
            )}

            {clienteDetalhes && (
                <ClienteDetalhesModal
                    cliente={clienteDetalhes}
                    clientes={clientes}
                    onClose={() => setClienteDetalhes(null)}
                    onEdit={() => {
                        setClienteDetalhes(null)
                        handleEdit(clienteDetalhes)
                    }}
                />
            )}

            {/* Confirmação de exclusão */}
            {confirmDelete && (
                <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
                    <div className="bg-white rounded-2xl w-full max-w-sm p-6 shadow-xl space-y-4">
                        <h2 className="text-base font-bold text-foreground">Desativar empresa</h2>
                        <p className="text-sm text-muted">
                            Tem certeza que deseja desativar <strong>{confirmDelete.nomeProdutor}</strong>?
                            Ela não aparecerá mais nos cadastros.
                        </p>
                        <div className="flex gap-3 pt-2">
                            <button
                                onClick={() => setConfirmDelete(null)}
                                disabled={isDeleting}
                                className="flex-1 py-2.5 border border-border rounded-xl text-sm font-semibold text-muted hover:bg-muted/5 transition-all cursor-pointer disabled:opacity-50"
                            >
                                Cancelar
                            </button>
                            <button
                                onClick={confirmarDelete}
                                disabled={isDeleting}
                                className="flex-1 py-2.5 bg-red-500 text-white rounded-xl text-sm font-semibold hover:bg-red-600 active:scale-[0.98] transition-all cursor-pointer disabled:opacity-70"
                            >
                                {isDeleting ? "Desativando..." : "Desativar"}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            <ToastList toasts={toasts} />
        </div>
    )
}