"use client"

import { DataTable } from "@/components/data-table/DataTable"
import { PageHeader } from "@/components/layout/PageHeader"
import { ConfirmModal } from "@/components/ui/ConfirmModal"
import { ToastList } from "@/components/ui/ToastList"
import { Button } from "@/components/ui/form/Button"
import { useToast } from "@/components/ui/useToast"
import { Plus } from "lucide-react"
import { useRouter } from "next/navigation"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { FazendaItem, createColumns } from "./columns"
import { ClienteOption, FazendaModal } from "./modals/FazendaModal"

interface EstadoOption {
    id: string
    nome: string
    uf: string
}

interface FazendasClientProps {
    initialData: FazendaItem[]
    initialHasMore: boolean
    clientes: ClienteOption[]
    estados: EstadoOption[]
}

interface FazendasPage {
    data: FazendaItem[]
    hasMore: boolean
}

const TAMANHO_PAGINA = 10

export function FazendasClient({ initialData, initialHasMore, clientes, estados }: FazendasClientProps) {
    const router = useRouter()
    const { toasts, addToast } = useToast()
    const [fazendas, setFazendas] = useState<FazendaItem[]>(initialData)
    const [hasMore, setHasMore] = useState(initialHasMore)
    const [search, setSearch] = useState("")
    const [isLoading, setIsLoading] = useState(false)
    const [isLoadingMore, setIsLoadingMore] = useState(false)
    const requestId = useRef(0)
    const currentSearch = useRef(search)
    const searchInitialized = useRef(false)

    const buscarPagina = useCallback(async (termo: string, offset: number): Promise<FazendasPage> => {
        const params = new URLSearchParams({
            limit: String(TAMANHO_PAGINA),
            offset: String(offset),
            search: termo,
        })
        const res = await fetch(`/api/fazendas?${params}`)
        const json = await res.json()
        if (!res.ok) throw new Error(json.error ?? "Erro ao carregar fazendas.")
        if (!Array.isArray(json.data) || typeof json.hasMore !== "boolean") {
            throw new Error("Resposta inesperada ao carregar fazendas.")
        }
        return json as FazendasPage
    }, [])

    const handleSearchChange = useCallback((value: string) => {
        currentSearch.current = value
        setSearch(value)
    }, [])

    useEffect(() => {
        if (!searchInitialized.current) {
            searchInitialized.current = true
            return
        }
        let cancelled = false
        const currentRequestId = ++requestId.current
        setIsLoading(true)
        const timeout = setTimeout(async () => {
            try {
                const page = await buscarPagina(search, 0)
                if (cancelled || currentRequestId !== requestId.current) return
                setFazendas(page.data)
                setHasMore(page.hasMore)
            } catch (error) {
                if (!cancelled && currentRequestId === requestId.current) {
                    addToast("error", error instanceof Error ? error.message : "Erro ao carregar fazendas.")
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
            const page = await buscarPagina(termo, fazendas.length)
            if (currentRequestId !== requestId.current || termo !== currentSearch.current) return
            setFazendas((prev) => [...prev, ...page.data])
            setHasMore(page.hasMore)
        } catch (error) {
            addToast("error", error instanceof Error ? error.message : "Erro ao carregar fazendas.")
        } finally {
            setIsLoadingMore(false)
        }
    }, [addToast, buscarPagina, fazendas.length, hasMore, isLoadingMore])

    const recarregar = useCallback(async () => {
        const currentRequestId = ++requestId.current
        setIsLoading(true)
        try {
            const page = await buscarPagina(currentSearch.current, 0)
            if (currentRequestId !== requestId.current) return
            setFazendas(page.data)
            setHasMore(page.hasMore)
        } catch (error) {
            addToast("error", error instanceof Error ? error.message : "Erro ao carregar fazendas.")
        } finally {
            if (currentRequestId === requestId.current) setIsLoading(false)
        }
    }, [addToast, buscarPagina])

    const [editModal, setEditModal] = useState<{
        isOpen: boolean
        fazenda: FazendaItem | null
    }>({ isOpen: false, fazenda: null })

    const [confirmDelete, setConfirmDelete] = useState<{
        isOpen: boolean
        fazenda: FazendaItem | null
        isLoading: boolean
    }>({ isOpen: false, fazenda: null, isLoading: false })

    const handleEdit = useCallback((fazenda: FazendaItem) => {
        setEditModal({ isOpen: true, fazenda })
    }, [])

    const handleNova = useCallback(() => {
        setEditModal({ isOpen: true, fazenda: null })
    }, [])

    const handleDelete = useCallback((fazenda: FazendaItem) => {
        setConfirmDelete({ isOpen: true, fazenda, isLoading: false })
    }, [])

    const handleSalvo = useCallback(() => {
        void recarregar()
        addToast("success", editModal.fazenda ? "Fazenda atualizada." : "Fazenda cadastrada.")
        router.refresh()
    }, [router, addToast, editModal.fazenda, recarregar])

    const confirmarDelete = useCallback(async () => {
        if (!confirmDelete.fazenda) return
        setConfirmDelete((prev) => ({ ...prev, isLoading: true }))

        try {
            const res = await fetch(`/api/fazendas/${confirmDelete.fazenda.id}`, {
                method: "DELETE",
            })
            const json = await res.json()

            if (!res.ok) {
                addToast("error", json.error ?? "Erro ao excluir fazenda.")
                return
            }

            addToast("success", `"${confirmDelete.fazenda.nome}" foi removida.`)
            await recarregar()
            router.refresh()
        } catch {
            addToast("error", "Erro de conexão. Tente novamente.")
        } finally {
            setConfirmDelete({ isOpen: false, fazenda: null, isLoading: false })
        }
    }, [confirmDelete.fazenda, router, addToast, recarregar])

    const columns = useMemo(() =>
        createColumns({ onEdit: handleEdit, onDelete: handleDelete }),
        [handleEdit, handleDelete]
    )

    const headerActions = (
        <Button onClick={handleNova} icon={Plus} size="md">
            Nova Fazenda
        </Button>
    )

    return (
        <div className="bg-background">
            <PageHeader
                title="Fazendas"
                subtitle="Cadastre as propriedades vinculadas a cada cliente."
            />

            <div className="px-4 pt-4">
                <DataTable
                    columns={columns}
                    data={fazendas}
                    searchPlaceholder="Buscar fazenda, cliente ou cidade..."
                    searchValue={search}
                    onSearchChange={handleSearchChange}
                    isLoading={isLoading}
                    hasMore={hasMore && !isLoading}
                    onLoadMore={carregarMais}
                    isLoadingMore={isLoadingMore}
                    headerActions={headerActions}
                />
            </div>

            {editModal.isOpen && (
                <FazendaModal
                    key={editModal.fazenda?.id ?? "nova"}
                    fazenda={editModal.fazenda}
                    clientes={clientes}
                    estados={estados}
                    onClose={() => setEditModal({ isOpen: false, fazenda: null })}
                    onSalvo={handleSalvo}
                />
            )}

            {confirmDelete.isOpen && (
                <ConfirmModal
                    isOpen={confirmDelete.isOpen}
                    title="Excluir Fazenda"
                    description={
                        <p>
                            Tem certeza que deseja excluir{" "}
                            <strong>&ldquo;{confirmDelete.fazenda?.nome}&rdquo;</strong>?{" "}
                            A exclusão será bloqueada se houver registros de abate vinculados.
                        </p>
                    }
                    label="Excluir"
                    variant="danger"
                    isLoading={confirmDelete.isLoading}
                    onConfirm={confirmarDelete}
                    onCancel={() => setConfirmDelete({ isOpen: false, fazenda: null, isLoading: false })}
                />
            )}

            <ToastList toasts={toasts} />
        </div>
    )
}
