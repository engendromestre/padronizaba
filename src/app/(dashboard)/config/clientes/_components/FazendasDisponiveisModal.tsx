"use client"

import { DEFAULT_PAGE_SIZE } from "@/lib/pagination"
import { Search, X } from "lucide-react"
import { useEffect, useState } from "react"

interface FazendaDisponivel {
    id: string
    nome: string
    clientes: { clienteId: string; cliente: { nomeProdutor: string } }[]
    cidade: { nome: string; estado: { uf: string } } | null
}

interface PaginatedResponse<T> {
    data: T[]
    hasMore: boolean
}

interface FazendasDisponiveisModalProps {
    clienteId: string
    onClose: () => void
    onVinculada: () => void
}

export function FazendasDisponiveisModal({
    clienteId,
    onClose,
    onVinculada,
}: FazendasDisponiveisModalProps) {
    const [busca, setBusca] = useState("")
    const [fazendas, setFazendas] = useState<FazendaDisponivel[]>([])
    const [hasMore, setHasMore] = useState(false)
    const [offset, setOffset] = useState(0)
    const [loading, setLoading] = useState(true)
    const [loadingMore, setLoadingMore] = useState(false)
    const [vinculandoId, setVinculandoId] = useState<string | null>(null)
    const [erro, setErro] = useState<string | null>(null)

    useEffect(() => {
        const controller = new AbortController()
        const timeout = setTimeout(async () => {
            setLoading(true)
            setErro(null)
            try {
                const params = new URLSearchParams({
                    limit: String(DEFAULT_PAGE_SIZE),
                    offset: "0",
                    search: busca.trim(),
                })
                const response = await fetch(
                    `/api/clientes/${clienteId}/fazendas/disponiveis?${params}`,
                    { signal: controller.signal },
                )
                const json = await response.json()
                if (!response.ok) throw new Error(json.error ?? "Erro ao buscar fazendas.")
                if (!Array.isArray(json.data) || typeof json.hasMore !== "boolean") {
                    throw new Error("Resposta inesperada ao buscar fazendas.")
                }

                const page = json as PaginatedResponse<FazendaDisponivel>
                setFazendas(page.data)
                setHasMore(page.hasMore)
                setOffset(page.data.length)
            } catch (error) {
                if (controller.signal.aborted) return
                setErro(error instanceof Error ? error.message : "Erro de conexão ao buscar fazendas.")
                setFazendas([])
                setHasMore(false)
            } finally {
                if (!controller.signal.aborted) setLoading(false)
            }
        }, 250)

        return () => {
            clearTimeout(timeout)
            controller.abort()
        }
    }, [busca, clienteId])

    async function carregarMais() {
        setLoadingMore(true)
        setErro(null)
        try {
            const params = new URLSearchParams({
                limit: String(DEFAULT_PAGE_SIZE),
                offset: String(offset),
                search: busca.trim(),
            })
            const response = await fetch(`/api/clientes/${clienteId}/fazendas/disponiveis?${params}`)
            const json = await response.json()
            if (!response.ok) throw new Error(json.error ?? "Erro ao carregar mais fazendas.")
            if (!Array.isArray(json.data) || typeof json.hasMore !== "boolean") {
                throw new Error("Resposta inesperada ao carregar fazendas.")
            }

            const page = json as PaginatedResponse<FazendaDisponivel>
            setFazendas((atuais) => [...atuais, ...page.data])
            setHasMore(page.hasMore)
            setOffset((atual) => atual + page.data.length)
        } catch (error) {
            setErro(error instanceof Error ? error.message : "Erro de conexão ao carregar fazendas.")
        } finally {
            setLoadingMore(false)
        }
    }

    async function vincular(fazendaId: string) {
        setVinculandoId(fazendaId)
        setErro(null)
        try {
            const response = await fetch(`/api/clientes/${clienteId}/fazendas`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ fazendaId }),
            })
            const json = await response.json()
            if (!response.ok) throw new Error(json.error ?? "Erro ao vincular fazenda.")
            onVinculada()
        } catch (error) {
            setErro(error instanceof Error ? error.message : "Erro de conexão ao vincular fazenda.")
        } finally {
            setVinculandoId(null)
        }
    }

    return (
        <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/50 p-4 backdrop-blur-sm sm:items-center">
            <section
                role="dialog"
                aria-modal="true"
                aria-labelledby="fazendas-disponiveis-titulo"
                className="flex max-h-[85dvh] w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-white shadow-xl"
            >
                <header className="flex items-center justify-between border-b border-border p-5">
                    <div>
                        <h2 id="fazendas-disponiveis-titulo" className="text-sm font-bold text-foreground">
                            Vincular fazenda existente
                        </h2>
                        <p className="mt-1 text-xs text-muted">
                            Registros com nomes iguais continuam sendo fazendas distintas.
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Fechar"
                        className="rounded-xl p-1.5 text-muted hover:bg-muted/10 hover:text-foreground"
                    >
                        <X size={16} />
                    </button>
                </header>

                <div className="border-b border-border p-4">
                    <label className="sr-only" htmlFor="buscar-fazenda-disponivel">Buscar fazenda</label>
                    <div className="flex items-center gap-2 rounded-xl border border-border px-3">
                        <Search size={16} className="text-muted" />
                        <input
                            id="buscar-fazenda-disponivel"
                            value={busca}
                            onChange={(event) => setBusca(event.target.value)}
                            placeholder="Buscar fazenda ou cidade..."
                            className="w-full py-3 text-sm outline-none"
                        />
                    </div>
                </div>

                <div className="min-h-32 flex-1 overflow-y-auto p-4">
                    {erro && (
                        <p role="alert" className="mb-3 rounded-xl bg-destructive/5 p-3 text-sm text-destructive">
                            {erro}
                        </p>
                    )}
                    {loading ? (
                        <p className="py-8 text-center text-sm text-muted">Buscando fazendas...</p>
                    ) : fazendas.length === 0 ? (
                        <p className="py-8 text-center text-sm text-muted">Nenhuma fazenda disponível.</p>
                    ) : (
                        <ul className="divide-y divide-border rounded-xl border border-border">
                            {fazendas.map((fazenda) => (
                                <li key={fazenda.id} className="flex items-center justify-between gap-3 p-3">
                                    <div className="min-w-0">
                                        <p className="truncate text-sm font-semibold text-foreground">{fazenda.nome}</p>
                                        <p className="mt-1 truncate text-xs text-muted">
                                            {fazenda.cidade
                                                ? `${fazenda.cidade.nome} / ${fazenda.cidade.estado.uf}`
                                                : "Localidade não informada"}
                                            {fazenda.clientes.length > 0
                                                ? ` · ${fazenda.clientes.map(({ cliente }) => cliente.nomeProdutor).join(", ")}`
                                                : ""}
                                        </p>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => void vincular(fazenda.id)}
                                        disabled={vinculandoId !== null}
                                        className="shrink-0 rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
                                    >
                                        {vinculandoId === fazenda.id ? "Vinculando..." : "Vincular"}
                                    </button>
                                </li>
                            ))}
                        </ul>
                    )}
                </div>

                <footer className="flex items-center justify-between gap-3 border-t border-border p-4">
                    {hasMore && !loading ? (
                        <button
                            type="button"
                            onClick={() => void carregarMais()}
                            disabled={loadingMore}
                            className="text-sm font-semibold text-primary disabled:opacity-50"
                        >
                            {loadingMore ? "Carregando..." : "Carregar mais"}
                        </button>
                    ) : <span />}
                    <button
                        type="button"
                        onClick={onClose}
                        className="rounded-xl border border-border px-4 py-2 text-sm font-semibold text-muted"
                    >
                        Fechar
                    </button>
                </footer>
            </section>
        </div>
    )
}
