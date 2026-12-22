"use client"

import { Search, UserPlus, X } from "lucide-react"
import { useCallback, useEffect, useRef, useState } from "react"

interface GrupoParaVincular {
    groupIdWhatsapp: string
    nomeGrupo: string
}

interface ClienteVinculoOption {
    id: string
    nomeProdutor: string
    documento: string | null
    empresa: { nome: string }
    vinculado: boolean
}

interface ClientesPage {
    data: ClienteVinculoOption[]
    hasMore: boolean
}

interface VincularClientesModalProps {
    grupo: GrupoParaVincular
    onClose: () => void
    onSuccess: (createdCount: number, alreadyLinkedCount: number) => void
}

const TAMANHO_PAGINA = 50
const MAX_CLIENTES_POR_LOTE = 500

export function VincularClientesModal({ grupo, onClose, onSuccess }: VincularClientesModalProps) {
    const [busca, setBusca] = useState("")
    const [clientes, setClientes] = useState<ClienteVinculoOption[]>([])
    const [hasMore, setHasMore] = useState(false)
    const [selecionados, setSelecionados] = useState<Set<string>>(new Set())
    const [carregando, setCarregando] = useState(true)
    const [carregandoMais, setCarregandoMais] = useState(false)
    const [salvando, setSalvando] = useState(false)
    const [erro, setErro] = useState<string | null>(null)
    const requestId = useRef(0)

    const carregarClientes = useCallback(async (termo: string, offset: number) => {
        const id = ++requestId.current
        if (offset === 0) setCarregando(true)
        else setCarregandoMais(true)

        try {
            const params = new URLSearchParams({
                groupIdWhatsapp: grupo.groupIdWhatsapp,
                search: termo,
                limit: String(TAMANHO_PAGINA),
                offset: String(offset),
            })
            const res = await fetch(`/api/grupos/vinculos?${params}`)
            const json = await res.json()
            if (!res.ok) throw new Error(json.error ?? "Erro ao carregar clientes.")
            if (!Array.isArray(json.data) || typeof json.hasMore !== "boolean") {
                throw new Error("Resposta inesperada ao carregar clientes.")
            }
            if (id !== requestId.current) return

            const page = json as ClientesPage
            setClientes((atuais) => offset === 0 ? page.data : [...atuais, ...page.data])
            setHasMore(page.hasMore)
            setErro(null)
        } catch (error) {
            if (id === requestId.current) {
                setErro(error instanceof Error ? error.message : "Erro ao carregar clientes.")
            }
        } finally {
            if (id === requestId.current) {
                setCarregando(false)
                setCarregandoMais(false)
            }
        }
    }, [grupo.groupIdWhatsapp])

    useEffect(() => {
        const timeout = setTimeout(() => void carregarClientes(busca, 0), busca ? 250 : 0)
        return () => {
            clearTimeout(timeout)
            requestId.current += 1
        }
    }, [busca, carregarClientes])

    function alternarSelecao(clienteId: string, selecionado: boolean) {
        setSelecionados((atuais) => {
            const novos = new Set(atuais)
            if (selecionado) novos.add(clienteId)
            else novos.delete(clienteId)
            return novos
        })
    }

    function selecionarClientesVisiveis() {
        setSelecionados((atuais) => {
            const novos = new Set(atuais)
            for (const cliente of clientes) {
                if (!cliente.vinculado && novos.size < MAX_CLIENTES_POR_LOTE) {
                    novos.add(cliente.id)
                }
            }
            return novos
        })
    }

    async function vincularSelecionados() {
        if (selecionados.size === 0) return
        setSalvando(true)
        setErro(null)
        try {
            const res = await fetch("/api/grupos/vinculos", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    groupIdWhatsapp: grupo.groupIdWhatsapp,
                    clientIds: [...selecionados],
                }),
            })
            const json = await res.json()
            if (!res.ok) throw new Error(json.error ?? "Erro ao vincular clientes.")
            if (typeof json.createdCount !== "number" || typeof json.alreadyLinkedCount !== "number") {
                throw new Error("Resposta inesperada ao vincular clientes.")
            }
            onSuccess(json.createdCount, json.alreadyLinkedCount)
        } catch (error) {
            setErro(error instanceof Error ? error.message : "Erro de conexão ao vincular clientes.")
        } finally {
            setSalvando(false)
        }
    }

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
            <section
                role="dialog"
                aria-modal="true"
                aria-labelledby="vincular-clientes-titulo"
                className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl bg-card shadow-xl"
            >
                <header className="flex items-start justify-between gap-4 border-b border-border p-5">
                    <div className="min-w-0">
                        <h2 id="vincular-clientes-titulo" className="text-lg font-bold text-foreground">
                            Vincular clientes
                        </h2>
                        <p className="mt-1 truncate text-sm text-muted">{grupo.nomeGrupo}</p>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={salvando}
                        aria-label="Fechar"
                        className="rounded-lg p-2 text-muted hover:bg-muted/10 disabled:opacity-50"
                    >
                        <X size={18} />
                    </button>
                </header>

                <div className="space-y-3 p-5 pb-3">
                    <p className="text-sm text-muted">
                        Busque e selecione os clientes que devem receber este grupo. Vínculos existentes serão mantidos.
                    </p>
                    <div className="relative">
                        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
                        <input
                            type="search"
                            value={busca}
                            onChange={(event) => {
                                requestId.current += 1
                                setCarregando(true)
                                setErro(null)
                                setBusca(event.target.value)
                            }}
                            placeholder="Buscar por cliente, documento ou empresa..."
                            aria-label="Buscar clientes"
                            className="w-full rounded-xl border border-border bg-background py-2.5 pl-9 pr-3 text-sm"
                        />
                    </div>
                    <div className="flex items-center justify-between gap-3">
                        <span className="text-xs text-muted">
                            {selecionados.size} selecionado(s)
                        </span>
                        <button
                            type="button"
                            onClick={selecionarClientesVisiveis}
                            disabled={clientes.length === 0 || selecionados.size >= MAX_CLIENTES_POR_LOTE}
                            className="text-xs font-semibold text-primary hover:underline disabled:opacity-50"
                        >
                            Selecionar clientes desta página
                        </button>
                    </div>
                    <p className="text-[11px] text-muted">
                        A seleção permanece ao buscar e carregar mais clientes.
                    </p>
                </div>

                <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-4">
                    {erro && (
                        <p role="alert" className="mb-3 rounded-xl border border-destructive/20 bg-destructive/10 p-3 text-sm text-destructive">
                            {erro}
                        </p>
                    )}
                    {carregando ? (
                        <p className="py-8 text-center text-sm text-muted">Buscando clientes...</p>
                    ) : clientes.length > 0 ? (
                        <div className="space-y-1.5">
                            {clientes.map((cliente) => {
                                const checked = cliente.vinculado || selecionados.has(cliente.id)
                                const disabled = cliente.vinculado
                                    || (!selecionados.has(cliente.id) && selecionados.size >= MAX_CLIENTES_POR_LOTE)

                                return (
                                    <label
                                        key={cliente.id}
                                        className={`flex items-center gap-3 rounded-xl border border-border p-3 ${disabled ? "cursor-default" : "cursor-pointer hover:bg-muted/5"}`}
                                    >
                                        <input
                                            type="checkbox"
                                            checked={checked}
                                            disabled={disabled || salvando}
                                            onChange={(event) => alternarSelecao(cliente.id, event.target.checked)}
                                            className="h-4 w-4 shrink-0 accent-primary"
                                        />
                                        <span className="min-w-0 flex-1">
                                            <span className="block truncate text-sm font-semibold text-foreground">
                                                {cliente.nomeProdutor}
                                            </span>
                                            <span className="block truncate text-xs text-muted">
                                                {cliente.empresa.nome}
                                                {cliente.documento ? ` · ${cliente.documento}` : ""}
                                            </span>
                                        </span>
                                        {cliente.vinculado && (
                                            <span className="shrink-0 rounded-full bg-primary/10 px-2 py-1 text-[10px] font-bold text-primary">
                                                Vinculado
                                            </span>
                                        )}
                                    </label>
                                )
                            })}
                        </div>
                    ) : (
                        <p className="py-8 text-center text-sm text-muted">
                            Nenhum cliente encontrado.
                        </p>
                    )}

                    {hasMore && !carregando && (
                        <button
                            type="button"
                            onClick={() => void carregarClientes(busca, clientes.length)}
                            disabled={carregandoMais}
                            className="mt-3 w-full rounded-xl border border-border py-2.5 text-sm font-semibold text-foreground disabled:opacity-50"
                        >
                            {carregandoMais ? "Carregando..." : "Carregar mais clientes"}
                        </button>
                    )}
                </div>

                <footer className="flex items-center justify-between gap-3 border-t border-border p-5">
                    <span className="text-xs text-muted">Até {MAX_CLIENTES_POR_LOTE} por operação</span>
                    <div className="flex gap-2">
                        <button
                            type="button"
                            onClick={onClose}
                            disabled={salvando}
                            className="rounded-xl border border-border px-4 py-2.5 text-sm font-semibold text-muted disabled:opacity-50"
                        >
                            Cancelar
                        </button>
                        <button
                            type="button"
                            onClick={vincularSelecionados}
                            disabled={selecionados.size === 0 || salvando}
                            className="flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
                        >
                            <UserPlus size={15} />
                            {salvando ? "Vinculando..." : `Vincular ${selecionados.size || ""} cliente${selecionados.size === 1 ? "" : "s"}`}
                        </button>
                    </div>
                </footer>
            </section>
        </div>
    )
}
