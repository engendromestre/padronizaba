"use client"

import { FazendaLocal, listarFazendasLocais } from "@/lib/offline/fazendasDb"
import { sincronizarAgora, useSincronizarAoVoltarOnline } from "@/lib/offline/sincronizacao"
import { opcoesFazendas } from "@/lib/fazendas"
import { useCallback, useEffect, useRef, useState } from "react"

export function FazendasPendentes({ usuarioId }: { usuarioId: string }) {
    const [fazendas, setFazendas] = useState<FazendaLocal[]>([])
    const [mensagem, setMensagem] = useState("")
    const [enviando, setEnviando] = useState(false)
    const sequencia = useRef(0)
    useSincronizarAoVoltarOnline()

    const carregar = useCallback(() => {
        const leitura = ++sequencia.current
        listarFazendasLocais().then((locais) => {
            if (leitura === sequencia.current) {
                setFazendas(locais.filter((f) => f.offlineUserId === usuarioId && !f.sincronizada))
            }
        }).catch((error) => {
            console.error("Erro ao carregar fazendas pendentes:", error)
            if (leitura === sequencia.current) setMensagem("Não foi possível carregar as fazendas pendentes deste aparelho.")
        })
    }, [usuarioId])

    useEffect(() => {
        void carregar()
        const contador = sequencia
        const serviceWorker = "serviceWorker" in navigator ? navigator.serviceWorker : null
        function aoReceber(event: MessageEvent) {
            if (event.data?.offlineUserId === usuarioId &&
                ["FAZENDA_SINCRONIZADA", "FAZENDA_SYNC_FALHOU"].includes(event.data.type)) {
                setMensagem("")
                void carregar()
            }
        }
        serviceWorker?.addEventListener("message", aoReceber)
        return () => {
            contador.current++
            serviceWorker?.removeEventListener("message", aoReceber)
        }
    }, [carregar, usuarioId])

    async function tentarNovamente() {
        setEnviando(true)
        setMensagem("")
        try {
            await sincronizarAgora()
            setMensagem("Sincronização solicitada. Acompanhe o resultado abaixo.")
        } catch (error) {
            console.error("Erro ao solicitar sincronização:", error)
            setMensagem(error instanceof Error ? error.message : "Não foi possível solicitar a sincronização.")
        } finally {
            setEnviando(false)
        }
    }

    const pendentes = fazendas.filter((f) => f.offlineUserId === usuarioId && !f.sincronizada)
    const opcoes = opcoesFazendas(pendentes)
    if (pendentes.length === 0 && !mensagem) return null

    return (
        <section aria-labelledby="fazendas-pendentes" className="mb-4 space-y-3 rounded-2xl border border-amber-200 bg-amber-50 p-4">
            <h2 id="fazendas-pendentes" className="text-sm font-bold text-amber-900">Fazendas pendentes neste aparelho</h2>
            <ul className="space-y-3">
                {pendentes.map((fazenda) => (
                    <li key={fazenda.id} className="text-sm text-amber-900">
                        <p className="font-semibold">{fazenda.nome} — {opcoes.find((opcao) => opcao.value === fazenda.id)?.sublabel}</p>
                        <p>{fazenda.erroSincronizacao ?? "Aguardando sincronização."}</p>
                    </li>
                ))}
            </ul>
            {mensagem && <p role="status" className="text-sm text-amber-900">{mensagem}</p>}
            {pendentes.length > 0 && (
                <button type="button" disabled={enviando} onClick={tentarNovamente} className="rounded-xl border border-amber-700 px-4 py-2 text-sm font-semibold text-amber-900 disabled:opacity-50">
                    {enviando ? "Solicitando..." : "Tentar novamente"}
                </button>
            )}
        </section>
    )
}
