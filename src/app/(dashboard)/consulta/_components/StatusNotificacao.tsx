"use client"

import { Loader2, RefreshCw } from "lucide-react"
import { useState } from "react"

interface LogStatus {
    grupoId: string | null
    status: "PENDING" | "SENT" | "FAILED"
    updatedAt: Date | string
    erro: string | null
    grupo?: { id: string; nomeGrupo: string }
}

interface Props {
    consultaId: string
    logs: LogStatus[]
}

const CINCO_MINUTOS = 5 * 60 * 1000

export function StatusNotificacao({ consultaId, logs }: Props) {
    const [loading, setLoading] = useState(false)
    const [mensagem, setMensagem] = useState("")
    const [agoraMs] = useState(() => Date.now())

    function efetivo(log: LogStatus) {
        const atualizadoEm = new Date(log.updatedAt).getTime()
        if (log.status === "PENDING" && agoraMs - atualizadoEm > CINCO_MINUTOS) return "FAILED"
        return log.status
    }

    async function reenviar() {
        const temSENT = logs.some((log) => efetivo(log) === "SENT")
        if (temSENT && !window.confirm("Este registro já possui envio confirmado. Deseja reenviar somente as falhas?")) return

        setLoading(true)
        setMensagem("")
        try {
            const response = await fetch(`/api/consultas/${consultaId}/reenviar`, {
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
            setLoading(false)
        }
    }

    if (logs.length === 0) {
        return (
            <div className="bg-gray-100 text-gray-600 px-4 py-3 rounded-xl text-sm font-medium">
                Sem informação sobre o envio
            </div>
        )
    }

    const estados = logs.map(efetivo)
    const temFalha = estados.includes("FAILED")
    const todosSENT = estados.every((estado) => estado === "SENT")
    const temPendente = estados.includes("PENDING")

    const config = todosSENT
        ? { label: "Enviado", classe: "bg-green-50 text-primary-700" }
        : temPendente
            ? { label: "Enviando", classe: "bg-amber-50 text-amber-700" }
            : temFalha
                ? { label: "Falhou", classe: "bg-red-50 text-red-700" }
                : { label: "Sem informação", classe: "bg-gray-100 text-gray-600" }

    return (
        <div className="space-y-2">
            <div className={`px-4 py-3 rounded-xl text-sm font-medium ${config.classe}`}>
                {config.label}
                {temFalha && (
                    <div className="mt-2 space-y-1 text-xs">
                        {logs.filter((log) => efetivo(log) === "FAILED").map((log) => (
                            <p key={log.grupoId ?? `${log.status}-${log.updatedAt}`}>
                                {log.grupo?.nomeGrupo ?? "Grupo"}: {log.erro || "Falha no envio"}
                            </p>
                        ))}
                    </div>
                )}
            </div>
            {temFalha && (
                <button
                    type="button"
                    onClick={reenviar}
                    disabled={loading}
                    className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl border border-red-200 text-red-700 text-sm font-bold disabled:opacity-60"
                >
                    {loading ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />}
                    Reenviar
                </button>
            )}
            {mensagem && <p className="text-xs text-center text-muted">{mensagem}</p>}
        </div>
    )
}
