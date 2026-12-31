"use client"

import Link from "next/link"
import { useEffect, useState } from "react"
import { WifiOff, Plus, ChevronRight, ChevronDown, Loader2, RefreshCw } from "lucide-react"

interface Consulta {
    id: string
    createdAt: Date
    dataAbate: Date
    // 💥 CORRIGIDO: Agora espelha os campos reais unificados do banco de dados
    qtdAnimais: number
    sexoAnimais?: string
    sexoLote?: string
    mediaArroba: number
    rcPercentual: number
    cliente: { nomeProdutor: string }
    fazenda: { nome: string }
    frigorifico: { nome: string }
    categoriaAnimal: { nome: string }
    whatsappLogs: { status: "PENDING" | "SENT" | "FAILED"; sentAt: Date | null; updatedAt: Date; grupoId: string | null }[]
}

interface Props {
    consultas: Consulta[]
    podeReenviarLote: boolean
}

export function DashboardClient({ consultas, podeReenviarLote }: Props) {
    const [pendentes, setPendentes] = useState(0)
    const [agoraMs] = useState(() => Date.now())
    const [loteLoading, setLoteLoading] = useState(false)
    const [mensagem, setMensagem] = useState("")
    const [cardLoadingId, setCardLoadingId] = useState<string | null>(null)

    // Estados para gerenciar a paginação interna
    const ITENS_POR_PAGINA = 4
    const [itensVisiveis, setItensVisiveis] = useState(ITENS_POR_PAGINA)
    const [loadingMais, setLoadingMais] = useState(false)

    const consultasExibidas = consultas.slice(0, itensVisiveis)
    const temMaisItens = itensVisiveis < consultas.length

    useEffect(() => {
        async function contarPendentes() {
            try {
                const request = indexedDB.open("padroniza-offline", 1)
                request.onsuccess = () => {
                    const db = request.result
                    if (!db.objectStoreNames.contains("consultas-pendentes")) return
                    const tx = db.transaction("consultas-pendentes", "readonly")
                    const store = tx.objectStore("consultas-pendentes")
                    const count = store.count()
                    count.onsuccess = () => setPendentes(count.result)
                }
            } catch { /* Silencioso */ }
        }
        contarPendentes()
    }, [])

    const carregarMais = () => {
        setLoadingMais(true)
        setTimeout(() => {
            setItensVisiveis((prev) => prev + ITENS_POR_PAGINA)
            setLoadingMais(false)
        }, 500)
    }

    function statusEfetivo(log: { status: "PENDING" | "SENT" | "FAILED"; updatedAt: Date }) {
        if (log.status === "PENDING" && agoraMs - new Date(log.updatedAt).getTime() > 5 * 60 * 1000) {
            return "FAILED" as const
        }
        return log.status
    }

    function getStatusConfig(logs: { status: "PENDING" | "SENT" | "FAILED"; updatedAt: Date }[]) {
        if (logs.length === 0) return {
            bg: "bg-muted/10", text: "text-muted", label: "Sem informação"
        }
        const estados = logs.map(statusEfetivo)
        if (estados.every((status) => status === "SENT")) return {
            bg: "bg-success/10", text: "text-success", label: "Enviado ✅"
        }
        if (estados.includes("PENDING")) return {
            bg: "bg-primary/10", text: "text-primary-700", label: "Enviando ⏳"
        }
        if (estados.includes("FAILED")) return {
            bg: "bg-primary/10", text: "text-primary-700", label: "Falhou ❌"
        }
        return {
            bg: "bg-warning/10", text: "text-warning", label: "Sem informação"
        }
    }

    const consultasFalhasLote = consultas.filter((consulta) =>
        consulta.whatsappLogs.length > 0 &&
        !consulta.whatsappLogs.some((log) => log.status === "SENT") &&
        !consulta.whatsappLogs.some((log) => statusEfetivo(log) === "PENDING") &&
        consulta.whatsappLogs.some((log) => statusEfetivo(log) === "FAILED"),
    )

    async function reenviarLote() {
        if (consultasFalhasLote.length === 0) return
        const nomes = consultasFalhasLote
            .map((consulta) => `${consulta.cliente.nomeProdutor} — ${consulta.fazenda.nome}`)
            .join("\n")
        if (!window.confirm(`Reenviar falhas dos seguintes registros?\n\n${nomes}`)) return

        setLoteLoading(true)
        setMensagem("")
        try {
            const response = await fetch("/api/consultas/reenviar-falhas", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    confirmar: true,
                    consultaIds: consultasFalhasLote.map((consulta) => consulta.id),
                }),
            })
            const data = await response.json()
            if (!response.ok) throw new Error(data.error || "Falha ao reenviar os registros.")
            setMensagem(`Resumo: ${data.reenviados} reenviado(s), ${data.ignorados} ignorado(s).`)
        } catch (error) {
            setMensagem(error instanceof Error ? error.message : "Falha ao reenviar os registros.")
        } finally {
            setLoteLoading(false)
        }
    }

    async function reenviarConsulta(consulta: Consulta) {
        const temSENT = consulta.whatsappLogs.some((log) => statusEfetivo(log) === "SENT")
        if (temSENT && !window.confirm("Este registro já possui envio confirmado. Deseja reenviar somente as falhas?")) return

        setCardLoadingId(consulta.id)
        setMensagem("")
        try {
            const response = await fetch(`/api/consultas/${consulta.id}/reenviar`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ confirmarEnvioSENT: temSENT }),
            })
            const data = await response.json()
            if (!response.ok) throw new Error(data.error || "Não foi possível solicitar o reenvio.")
            setMensagem(`Reenvio solicitado para ${data.reenviados} grupo(s).`)
        } catch (error) {
            setMensagem(error instanceof Error ? error.message : "Falha ao solicitar reenvio.")
        } finally {
            setCardLoadingId(null)
        }
    }

    return (
        <div className="w-full max-w-lg mx-auto space-y-6 pb-24">
            {/* Alerta Offline */}
            {pendentes > 0 && (
                <div className="bg-warning/10 border border-warning/20 px-4 py-4 rounded-2xl flex items-center gap-4 animate-in fade-in slide-in-from-top-2">
                    <div className="bg-warning/20 p-2 rounded-lg text-warning">
                        <WifiOff size={20} />
                    </div>
                    <div className="flex-1">
                        <p className="text-sm font-bold text-warning">
                            {pendentes} registro{pendentes > 1 ? "s" : ""} de abate offline
                        </p>
                        <p className="text-xs text-warning/80">Sincronização automática em progresso...</p>
                    </div>
                </div>
            )}

            {consultas.length === 0 ? (
                <div className="text-center py-20 bg-card rounded-3xl border border-dashed border-border">
                    <div className="bg-muted/10 w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4">
                        <Plus className="text-muted" size={32} />
                    </div>
                    <p className="text-foreground font-semibold">Nenhum abate hoje</p>
                    <p className="text-muted text-sm px-8 mt-1">Inicie um novo registro para visualizar aqui.</p>
                    <Link
                        href="/consulta/nova"
                        className="mt-6 inline-flex items-center gap-2 bg-primary text-white px-8 py-3 rounded-2xl text-sm font-bold shadow-lg shadow-primary/20"
                    >
                        Novo registro de abate
                    </Link>
                </div>
            ) : (
                <div className="space-y-4">
                    {podeReenviarLote && consultasFalhasLote.length > 0 && (
                        <button
                            type="button"
                            onClick={reenviarLote}
                            disabled={loteLoading}
                            className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl border border-red-200 bg-red-50 text-red-700 text-sm font-bold disabled:opacity-60"
                        >
                            {loteLoading ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />}
                            Reenviar falhas ({consultasFalhasLote.length})
                        </button>
                    )}
                    {mensagem && <p className="text-xs text-center text-muted">{mensagem}</p>}
                    <div className="flex items-center justify-between px-1">
                        <h2 className="text-[10px] text-data-label font-bold uppercase tracking-widest">
                            Abates Recentes
                        </h2>
                    </div>

                    {/* Lista de Cards */}
                    {consultasExibidas.map((c) => {
                        const status = getStatusConfig(c.whatsappLogs)

                        // 💥 CORREGIDO: Pega o valor real direto da nova propriedade unificada
                        const totalAnimais = Number(c.qtdAnimais || 0)
                        const temFalha = c.whatsappLogs.some((log) => statusEfetivo(log) === "FAILED")
                        const temPendente = c.whatsappLogs.some((log) => statusEfetivo(log) === "PENDING")

                        return (
                            <div key={c.id} className="bg-card rounded-2xl border border-border p-4 shadow-sm animate-in fade-in-50 duration-300">
                                <Link
                                    href={`/consulta/${c.id}`}
                                    className="block hover:text-primary transition-colors group"
                                >
                                <div className="flex items-start justify-between mb-4">
                                    <div className="flex-1 min-w-0">
                                        <p className="font-bold text-foreground truncate group-hover:text-primary transition-colors">
                                            {c.cliente.nomeProdutor}
                                        </p>
                                        <div className="flex items-center gap-1 text-xs text-muted mt-0.5">
                                            <span className="truncate">{c.fazenda.nome}</span>
                                            <span>•</span>
                                            <span className="truncate font-medium text-foreground/70">{c.frigorifico.nome}</span>
                                        </div>
                                    </div>
                                    <span className={`text-[10px] font-bold px-2.5 py-1 rounded-lg ${status.bg} ${status.text} uppercase tracking-tight`}>
                                        {status.label}
                                    </span>
                                </div>

                                <div className="grid grid-cols-3 gap-3">
                                    <div className="bg-background rounded-xl p-2.5 border border-border/40">
                                        <p className="text-[9px] text-data-label font-bold uppercase mb-0.5">Animais</p>
                                        {/* 💥 CORREGIDO: Renderiza o total correto sem NaN */}
                                        <p className="font-bold text-data-value text-sm">{totalAnimais} cab</p>
                                    </div>
                                    <div className="bg-background rounded-xl p-2.5 border border-border/40">
                                        <p className="text-[9px] text-data-label font-bold uppercase mb-0.5">Média</p>
                                        <p className="font-bold text-data-value text-sm">{(c.mediaArroba || 0).toFixed(1)}@</p>
                                    </div>
                                    <div className="bg-background rounded-xl p-2.5 border border-border/40">
                                        <p className="text-[9px] text-data-label font-bold uppercase mb-0.5">RC%</p>
                                        <p className="font-bold text-data-value text-sm">{c.rcPercentual || 0}%</p>
                                    </div>
                                </div>

                                <div className="mt-4 flex items-center justify-between pt-3 border-t border-border/50">
                                    <p className="text-[10px] text-muted font-medium">
                                        {new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC" }).format(new Date(c.dataAbate))} · {c.categoriaAnimal.nome}
                                    </p>
                                    <ChevronRight size={14} className="text-muted group-hover:translate-x-1 transition-transform" />
                                </div>
                                </Link>
                                {temFalha && !temPendente && (
                                    <button
                                        type="button"
                                        onClick={() => void reenviarConsulta(c)}
                                        disabled={cardLoadingId === c.id}
                                        className="mt-3 w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-red-200 text-red-700 text-xs font-bold disabled:opacity-60"
                                    >
                                        {cardLoadingId === c.id ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
                                        Reenviar
                                    </button>
                                )}
                            </div>
                        )
                    })}

                    {/* Botão Dinâmico Carregar Mais */}
                    {temMaisItens && (
                        <div className="pt-2 flex justify-center">
                            <button
                                type="button"
                                onClick={carregarMais}
                                disabled={loadingMais}
                                className="flex items-center gap-2 px-5 py-2.5 rounded-xl border border-border bg-card text-xs font-bold text-foreground hover:bg-accent active:scale-[0.98] transition-all disabled:opacity-70 cursor-pointer shadow-xs"
                            >
                                {loadingMais ? (
                                    <>
                                        <Loader2 size={14} className="animate-spin text-primary" />
                                        <span>Carregando...</span>
                                    </>
                                ) : (
                                    <>
                                        <span>Carregar Mais</span>
                                        <ChevronDown size={14} className="text-muted" />
                                    </>
                                )}
                            </button>
                        </div>
                    )}
                </div>
            )}
        </div>
    )
}