"use client"

import { DataTable } from "@/components/data-table/DataTable"
import { PageHeader } from "@/components/layout/PageHeader"
import { ConfirmModal } from "@/components/ui/ConfirmModal"
import { Button } from "@/components/ui/form/Button"
import { ToastList } from "@/components/ui/ToastList"
import { useToast } from "@/components/ui/useToast"
import { Plus } from "lucide-react"
import { useRouter } from "next/navigation"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { CategoriaItem, createColumns } from "./columns"
import { EditCategoriaModal } from "./modals/EditCategoriaModal"

interface CategoriasClientProps {
    initialData: CategoriaItem[]
    initialHasMore: boolean
}

interface CategoriasPage {
    data: CategoriaItem[]
    hasMore: boolean
}

const TAMANHO_PAGINA = 10

export function CategoriasClient({ initialData, initialHasMore }: CategoriasClientProps) {
    const router = useRouter()
    const { toasts, addToast } = useToast()
    const [categorias, setCategorias] = useState<CategoriaItem[]>(initialData)
    const [hasMore, setHasMore] = useState(initialHasMore)
    const [search, setSearch] = useState("")
    const [isLoading, setIsLoading] = useState(false)
    const [isLoadingMore, setIsLoadingMore] = useState(false)
    const requestId = useRef(0)
    const currentSearch = useRef(search)
    const searchInitialized = useRef(false)

    const buscarPagina = useCallback(async (termo: string, offset: number): Promise<CategoriasPage> => {
        const params = new URLSearchParams({
            limit: String(TAMANHO_PAGINA),
            offset: String(offset),
            search: termo,
        })
        const res = await fetch(`/api/categorias?${params}`)
        const json = await res.json()
        if (!res.ok) throw new Error(json.error ?? "Erro ao carregar categorias.")
        if (!Array.isArray(json.data) || typeof json.hasMore !== "boolean") {
            throw new Error("Resposta inesperada ao carregar categorias.")
        }
        return json as CategoriasPage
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
                setCategorias(page.data)
                setHasMore(page.hasMore)
            } catch (error) {
                if (!cancelled && currentRequestId === requestId.current) {
                    addToast("error", error instanceof Error ? error.message : "Erro ao carregar categorias.")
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
            const page = await buscarPagina(termo, categorias.length)
            if (currentRequestId !== requestId.current || termo !== currentSearch.current) return
            setCategorias((prev) => [...prev, ...page.data])
            setHasMore(page.hasMore)
        } catch (error) {
            addToast("error", error instanceof Error ? error.message : "Erro ao carregar categorias.")
        } finally {
            setIsLoadingMore(false)
        }
    }, [addToast, buscarPagina, categorias.length, hasMore, isLoadingMore])

    const recarregar = useCallback(async () => {
        const currentRequestId = ++requestId.current
        setIsLoading(true)
        try {
            const page = await buscarPagina(currentSearch.current, 0)
            if (currentRequestId !== requestId.current) return
            setCategorias(page.data)
            setHasMore(page.hasMore)
        } catch (error) {
            addToast("error", error instanceof Error ? error.message : "Erro ao carregar categorias.")
        } finally {
            if (currentRequestId === requestId.current) setIsLoading(false)
        }
    }, [addToast, buscarPagina])

    const [editModal, setEditModal] = useState<{
        isOpen: boolean
        categoria: CategoriaItem | null
    }>({ isOpen: false, categoria: null })

    const [confirmDelete, setConfirmDelete] = useState<{
        isOpen: boolean
        categoria: CategoriaItem | null
        isLoading: boolean
    }>({ isOpen: false, categoria: null, isLoading: false })

    const handleEdit = useCallback((categoria: CategoriaItem) => {
        setEditModal({ isOpen: true, categoria })
    }, [])

    const handleNova = useCallback(() => {
        setEditModal({ isOpen: true, categoria: null })
    }, [])

    const handleDelete = useCallback((categoria: CategoriaItem) => {
        setConfirmDelete({ isOpen: true, categoria, isLoading: false })
    }, [])

    const handleSalvo = useCallback(() => {
        void recarregar()
        router.refresh()
    }, [router, recarregar])

    const confirmarDelete = useCallback(async () => {
        if (!confirmDelete.categoria) return
        setConfirmDelete((prev) => ({ ...prev, isLoading: true }))

        try {
            const res = await fetch(`/api/categorias/${confirmDelete.categoria.id}`, {
                method: "DELETE",
            })
            const json = await res.json()

            if (!res.ok) {
                addToast("error", json.error ?? "Erro ao excluir categoria.")
                return
            }

            addToast("success", `"${confirmDelete.categoria.nome}" foi removida.`)
            await recarregar()
            router.refresh()
        } catch {
            addToast("error", "Erro de conexão. Tente novamente.")
        } finally {
            setConfirmDelete({ isOpen: false, categoria: null, isLoading: false })
        }
    }, [confirmDelete.categoria, router, addToast, recarregar])

    const columns = useMemo(() =>
        createColumns({ onEdit: handleEdit, onDelete: handleDelete }),
        [handleEdit, handleDelete]
    )

    const headerActions = (
        <Button onClick={handleNova} icon={Plus} size="md">
            Nova Categoria
        </Button>
    )

    return (
        <div className="bg-background">
            <PageHeader
                title="Categorias de Animal"
                subtitle="Defina as categorias usadas na classificação dos lotes de abate."
            />

            <div className="px-4 pt-4">
                <DataTable
                    columns={columns}
                    data={categorias}
                    searchPlaceholder="Buscar categoria..."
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
                <EditCategoriaModal
                    key={editModal.categoria?.id ?? "novo"}
                    categoria={editModal.categoria}
                    onClose={() => setEditModal({ isOpen: false, categoria: null })}
                    onSalvo={handleSalvo}
                    addToast={addToast}
                />
            )}

            {confirmDelete.isOpen && (
                <ConfirmModal
                    isOpen={confirmDelete.isOpen}
                    title="Excluir Categoria"
                    description={
                        <p>
                            Tem certeza que deseja excluir{" "}
                            <strong>&ldquo;{confirmDelete.categoria?.nome}&rdquo;</strong>?{" "}
                            Esta ação não pode ser desfeita.
                        </p>
                    }
                    label="Excluir"
                    variant="danger"
                    isLoading={confirmDelete.isLoading}
                    onConfirm={confirmarDelete}
                    onCancel={() => setConfirmDelete({ isOpen: false, categoria: null, isLoading: false })}
                />
            )}

            <ToastList toasts={toasts} />
        </div>
    )
}