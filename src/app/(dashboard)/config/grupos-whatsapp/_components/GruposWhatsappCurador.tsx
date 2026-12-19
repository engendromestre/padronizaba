// src/app/(dashboard)/config/grupos-whatsapp/_components/GruposWhatsappCurador.tsx
"use client"

import { PageHeader } from "@/components/layout/PageHeader"
import { RefreshCw, UserPlus } from "lucide-react"
import { useCallback, useEffect, useRef, useState } from "react"
import { VincularClientesModal } from "./VincularClientesModal"

interface GrupoCache {
    id: string
    groupIdWhatsapp: string
    nomeGrupo: string
    visivelParaVinculo: boolean
    totalVinculos: number
}

interface GruposPage {
    data: GrupoCache[]
    hasMore: boolean
    total: number
    totalHabilitados: number
}

const TAMANHO_PAGINA = 10

export function GruposWhatsappCurador() {
    const [grupos, setGrupos] = useState<GrupoCache[]>([])
    const [carregando, setCarregando] = useState(true)
    const [carregandoMais, setCarregandoMais] = useState(false)
    const [hasMore, setHasMore] = useState(false)
    const [total, setTotal] = useState(0)
    const [totalHabilitados, setTotalHabilitados] = useState(0)
    const [sincronizando, setSincronizando] = useState(false)
    const [sincronizacaoEmAndamento, setSincronizacaoEmAndamento] = useState(false)
    const [segundosRestantes, setSegundosRestantes] = useState(0)
    const [busca, setBusca] = useState("")
    const [erro, setErro] = useState<string | null>(null)
    const [feedback, setFeedback] = useState<string | null>(null)
    const [salvandoIds, setSalvandoIds] = useState<Set<string>>(new Set())
    const [grupoParaVincular, setGrupoParaVincular] = useState<GrupoCache | null>(null)
    const [aba, setAba] = useState<"habilitados" | "todos">("habilitados")
    const requestId = useRef(0)
    const offsetRef = useRef(0)
    const buscaRef = useRef(busca)
    const abaRef = useRef(aba)
    const filtrosInicializados = useRef(false)

    const carregar = useCallback(async (offset = 0, termo = buscaRef.current, abaAtual = abaRef.current) => {
        const id = ++requestId.current
        if (offset === 0) {
            setCarregando(true)
            setCarregandoMais(false)
        }
        else setCarregandoMais(true)
        try {
            const params = new URLSearchParams({
                limit: String(TAMANHO_PAGINA),
                offset: String(offset),
                search: termo,
            })
            if (abaAtual === "habilitados") params.set("visivel", "true")
            const res = await fetch(`/api/evolution/grupos/cache?${params}`)
            const json = await res.json()
            if (!res.ok) throw new Error(json.error ?? "Erro ao carregar grupos.")
            if (!Array.isArray(json.data) || typeof json.hasMore !== "boolean") {
                throw new Error("Resposta inesperada ao carregar grupos.")
            }
            if (id !== requestId.current) return
            const page = json as GruposPage
            setGrupos((current) => offset === 0 ? page.data : [...current, ...page.data])
            setHasMore(page.hasMore)
            setTotal(page.total)
            setTotalHabilitados(page.totalHabilitados)
            offsetRef.current = offset + page.data.length
            setErro(null)
        } catch (error) {
            if (id === requestId.current) {
                setErro(error instanceof Error ? error.message : "Erro ao carregar grupos.")
            }
        } finally {
            if (id === requestId.current) {
                setCarregando(false)
                setCarregandoMais(false)
            }
        }
    }, [])

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch inicial com loading state
        void carregar(0, "", "habilitados")
    }, [carregar])

    useEffect(() => {
        buscaRef.current = busca
        abaRef.current = aba
        if (!filtrosInicializados.current) {
            filtrosInicializados.current = true
            return
        }
        const timeout = setTimeout(() => {
            void carregar(0, busca, aba)
        }, 300)
        return () => clearTimeout(timeout)
    }, [busca, aba, carregar])

    async function alternar(id: string, visivelAtual: boolean) {
        const novoValor = !visivelAtual

        setGrupos((atual) => atual.map((g) => (g.id === id ? { ...g, visivelParaVinculo: novoValor } : g)))
        setSalvandoIds((atual) => new Set(atual).add(id))
        setErro(null)

        try {
            const res = await fetch(`/api/evolution/grupos/cache/${id}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ visivel: novoValor }),
            })
            if (!res.ok) {
                const json = await res.json().catch(() => ({}))
                setErro(json.error ?? "Erro ao atualizar grupo.")
                setGrupos((atual) => atual.map((g) => (g.id === id ? { ...g, visivelParaVinculo: visivelAtual } : g)))
            } else {
                await carregar(0)
            }
        } catch {
            setErro("Erro de conexão ao atualizar grupo.")
            setGrupos((atual) => atual.map((g) => (g.id === id ? { ...g, visivelParaVinculo: visivelAtual } : g)))
        } finally {
            setSalvandoIds((atual) => {
                const novo = new Set(atual)
                novo.delete(id)
                return novo
            })
        }
    }

    async function sincronizar() {
        setSincronizando(true)
        try {
            const res = await fetch("/api/evolution/grupos/sincronizar", { method: "POST" })
            if (!res.ok) {
                const json = await res.json().catch(() => ({}))
                setErro(json.error ?? "Erro ao sincronizar grupos.")
                return
            }

            setSincronizacaoEmAndamento(true)
            setSegundosRestantes(70)

            const intervalo = setInterval(() => {
                setSegundosRestantes((s) => {
                    if (s <= 1) {
                        clearInterval(intervalo)
                        return 0
                    }
                    return s - 1
                })
            }, 1000)

            setTimeout(async () => {
                clearInterval(intervalo)
                setSincronizacaoEmAndamento(false)
                await carregar(0)
            }, 70_000)
        } finally {
            setSincronizando(false)
        }
    }

    function concluirVinculos(createdCount: number, alreadyLinkedCount: number) {
        if (grupoParaVincular && createdCount > 0) {
            setGrupos((atuais) => atuais.map((grupo) => (
                grupo.groupIdWhatsapp === grupoParaVincular.groupIdWhatsapp
                    ? { ...grupo, totalVinculos: grupo.totalVinculos + createdCount }
                    : grupo
            )))
        }
        setFeedback(createdCount > 0
            ? `${createdCount} cliente${createdCount === 1 ? "" : "s"} vinculado${createdCount === 1 ? "" : "s"} com sucesso${alreadyLinkedCount > 0 ? `; ${alreadyLinkedCount} já tinha${alreadyLinkedCount === 1 ? "" : "m"} este grupo` : ""}.`
            : "Todos os clientes selecionados já tinham este grupo.")
        setGrupoParaVincular(null)
    }

    return (
        <div className="bg-background">
            <PageHeader
                title="Grupos de WhatsApp"
                subtitle={`Selecione quais dos ${total} grupos ficam disponíveis para vínculo com clientes. ${totalHabilitados} habilitado(s).`}
            />

            <div className="px-4 pt-4 space-y-4 max-w-2xl mx-auto pb-12">
                <div className="flex gap-3">
                    <input
                        type="text"
                        placeholder="Buscar grupo..."
                        value={busca}
                        onChange={(e) => setBusca(e.target.value)}
                        className="flex-1 border border-border rounded-xl px-4 py-2.5 text-sm"
                    />
                    <button
                        type="button"
                        onClick={sincronizar}
                        disabled={sincronizando}
                        className="flex items-center gap-1.5 px-4 py-2.5 border border-border rounded-xl text-sm font-semibold text-foreground hover:bg-muted/5 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                    >
                        <RefreshCw size={14} className={sincronizando ? "animate-spin" : ""} />
                        Sincronizar
                    </button>
                </div>

                <div className="flex gap-2 p-1 bg-muted/20 rounded-2xl border border-border/50 w-fit">
                    <button
                        type="button"
                        onClick={() => setAba("habilitados")}
                        className={`px-4 py-2 text-xs font-bold rounded-xl transition-all cursor-pointer ${aba === "habilitados"
                                ? "bg-card shadow-card text-primary"
                                : "text-muted"
                            }`}
                    >
                        Habilitados ({totalHabilitados})
                    </button>

                    <button
                        type="button"
                        onClick={() => setAba("todos")}
                        className={`px-4 py-2 text-xs font-bold rounded-xl transition-all cursor-pointer ${aba === "todos"
                                ? "bg-card shadow-card text-primary"
                                : "text-muted"
                            }`}
                    >
                        Todos ({total})
                    </button>
                </div>

                {erro && (
                    <div className="flex items-center justify-between gap-3 p-3 bg-destructive/10 border border-destructive/20 rounded-xl">
                        <p className="text-sm text-destructive">
                            {erro}
                        </p>

                        <button
                            type="button"
                            onClick={() => setErro(null)}
                            className="text-xs font-semibold text-destructive hover:underline"
                        >
                            Fechar
                        </button>
                    </div>
                )}

                {feedback && (
                    <div className="flex items-center justify-between gap-3 p-3 bg-primary/5 border border-primary/20 rounded-xl">
                        <p className="text-sm text-primary">{feedback}</p>
                        <button
                            type="button"
                            onClick={() => setFeedback(null)}
                            className="text-xs font-semibold text-primary hover:underline"
                        >
                            Fechar
                        </button>
                    </div>
                )}

                {sincronizacaoEmAndamento && (
                    <div className="flex items-center gap-3 p-3 bg-primary/5 border border-primary/20 rounded-xl">
                        <RefreshCw size={16} className="text-primary animate-spin shrink-0" />
                        <div className="flex-1">
                            <p className="text-xs font-bold text-primary">Sincronizando com o WhatsApp...</p>
                            <p className="text-[10px] text-primary/70">
                                Isso pode levar até 1 minuto. Atualizando automaticamente em {segundosRestantes}s.
                            </p>
                        </div>
                    </div>
                )}

                {carregando ? (
                    <p className="text-sm text-muted">Carregando grupos...</p>
                ) : (
                    <div className="space-y-1.5">
                        {grupos.map((g) => (
                            <div
                                key={g.id}
                                className="flex items-center gap-3 rounded-xl border border-border p-3 transition-all hover:bg-muted/5"
                            >
                                <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
                                    <input
                                        type="checkbox"
                                        checked={g.visivelParaVinculo ?? false}
                                        disabled={salvandoIds.has(g.id)}
                                        onChange={() =>
                                            alternar(g.id, g.visivelParaVinculo ?? false)
                                        }
                                        className="h-4 w-4 shrink-0 rounded accent-primary"
                                    />

                                    <span className="truncate text-sm font-medium text-foreground">
                                        {g.nomeGrupo}
                                    </span>
                                </label>

                                {g.totalVinculos > 0 && (
                                    <span className="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-bold text-primary">
                                        {g.totalVinculos} cliente{g.totalVinculos > 1 ? "s" : ""}
                                    </span>
                                )}
                                <button
                                    type="button"
                                    onClick={() => {
                                        setFeedback(null)
                                        setGrupoParaVincular(g)
                                    }}
                                    disabled={!g.visivelParaVinculo}
                                    title={!g.visivelParaVinculo ? "Habilite este grupo para permitir vínculos." : undefined}
                                    className="flex shrink-0 items-center gap-1.5 rounded-lg border border-border px-2.5 py-2 text-xs font-semibold text-foreground hover:bg-muted/10 disabled:cursor-not-allowed disabled:opacity-40"
                                >
                                    <UserPlus size={14} />
                                    <span className="hidden sm:inline">Vincular clientes</span>
                                </button>
                            </div>
                        ))}
                        {grupos.length === 0 && (
                            <p className="text-sm text-muted text-center py-8">Nenhum grupo encontrado.</p>
                        )}
                        {hasMore && (
                            <button
                                type="button"
                                onClick={() => void carregar(offsetRef.current)}
                                disabled={carregandoMais}
                                className="w-full mt-3 py-3 border-2 border-gray-300 text-gray-500 text-center rounded-xl text-sm font-bold bg-white disabled:opacity-50"
                            >
                                {carregandoMais ? "Carregando..." : "Carregar mais resultados"}
                            </button>
                        )}
                    </div>
                )}
            </div>

            {grupoParaVincular && (
                <VincularClientesModal
                    grupo={grupoParaVincular}
                    onClose={() => setGrupoParaVincular(null)}
                    onSuccess={concluirVinculos}
                />
            )}
        </div>
    )
}