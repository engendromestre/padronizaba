"use client"

import { opcoesFazendas } from "@/lib/fazendas"
import { FazendaLocal, listarFazendasLocais } from "@/lib/offline/fazendasDb"
import { sincronizarAgora } from "@/lib/offline/sincronizacao"
import { listarConsultasPendentes, PayloadOffline } from "@/lib/schemas/offlineDb"
import { X } from "lucide-react"
import { useSession } from "next-auth/react"
import { useCallback, useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"

export function CentralSincronizacao({ onClose }: { onClose: () => void }) {
    const { data: session, status } = useSession()
    const usuarioId = session?.user?.id
    const dialogRef = useRef<HTMLDialogElement>(null)
    const sequencia = useRef(0)
    const [fazendas, setFazendas] = useState<FazendaLocal[]>([])
    const [consultas, setConsultas] = useState<PayloadOffline[]>([])
    const [carregadoPara, setCarregadoPara] = useState<string>()
    const [mensagem, setMensagem] = useState("")
    const [erro, setErro] = useState("")
    const [solicitando, setSolicitando] = useState(false)

    useEffect(() => {
        dialogRef.current?.showModal()
    }, [])

    const carregar = useCallback(() => {
        const leitura = ++sequencia.current
        if (!usuarioId) return
        Promise.all([listarFazendasLocais(), listarConsultasPendentes()]).then(([fazendasLocais, consultasLocais]) => {
            if (leitura !== sequencia.current) return
            setFazendas(fazendasLocais.filter((f) => f.offlineUserId === usuarioId && !f.sincronizada))
            setConsultas(consultasLocais.filter((c) => c.offlineUserId === usuarioId))
            setErro("")
        }).catch((error) => {
            console.error("Erro ao carregar pendências:", error)
            if (leitura === sequencia.current) setErro("Não foi possível carregar as pendências deste aparelho.")
        }).finally(() => {
            if (leitura === sequencia.current) setCarregadoPara(usuarioId)
        })
    }, [usuarioId])

    useEffect(() => {
        void carregar()
        const contador = sequencia
        const worker = "serviceWorker" in navigator ? navigator.serviceWorker : null
        function aoReceber(event: MessageEvent) {
            if (event.data?.offlineUserId !== usuarioId) return
            if (["FAZENDA_SINCRONIZADA", "FAZENDA_SYNC_FALHOU", "CONSULTA_SINCRONIZADA", "CONSULTA_SYNC_FALHOU"].includes(event.data.type)) {
                if (["FAZENDA_SYNC_FALHOU", "CONSULTA_SYNC_FALHOU"].includes(event.data.type) && typeof event.data.mensagem === "string") {
                    setMensagem(`Não foi possível sincronizar: ${event.data.mensagem}`)
                } else if (["FAZENDA_SINCRONIZADA", "CONSULTA_SINCRONIZADA"].includes(event.data.type)) {
                    setMensagem("Sincronização atualizada. Confira as pendências abaixo.")
                }
                void carregar()
            }
        }
        worker?.addEventListener("message", aoReceber)
        return () => {
            contador.current++
            worker?.removeEventListener("message", aoReceber)
        }
    }, [carregar, usuarioId])

    async function tentarNovamente() {
        setSolicitando(true)
        setMensagem("")
        setErro("")
        try {
            await sincronizarAgora()
            setMensagem("Sincronização solicitada. Acompanhe as pendências abaixo.")
        } catch (error) {
            console.error("Erro ao solicitar sincronização:", error)
            setErro(error instanceof Error ? error.message : "Não foi possível solicitar a sincronização.")
        } finally {
            setSolicitando(false)
        }
    }

    const fazendasVisiveis = fazendas.filter((f) => f.offlineUserId === usuarioId)
    const consultasVisiveis = consultas.filter((c) => c.offlineUserId === usuarioId)
    const opcoes = opcoesFazendas(fazendasVisiveis)
    const temPendencias = fazendasVisiveis.length > 0 || consultasVisiveis.length > 0
    const carregando = carregadoPara !== usuarioId

    return createPortal(
        <dialog
            ref={dialogRef}
            aria-labelledby="central-sincronizacao-titulo"
            onCancel={(event) => { event.preventDefault(); onClose() }}
            className="fixed inset-x-0 bottom-0 top-auto m-0 w-full max-w-none rounded-t-3xl bg-card p-0 text-foreground shadow-2xl backdrop:bg-black/50 sm:inset-0 sm:m-auto sm:max-w-md sm:rounded-2xl"
        >
            <div className="max-h-[90dvh] overflow-y-auto p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
                <div className="flex items-center justify-between">
                    <h2 id="central-sincronizacao-titulo" className="text-lg font-bold">Central de sincronização</h2>
                    <button type="button" onClick={onClose} aria-label="Fechar" className="rounded-lg p-2 text-muted"><X size={20} /></button>
                </div>
                <p className="mt-1 text-sm text-muted">Pendências do seu usuário neste aparelho.</p>
                {status === "loading" ? (
                    <p className="mt-5 text-sm" role="status">Identificando usuário...</p>
                ) : !usuarioId ? (
                    <p className="mt-5 text-sm" role="alert">Entre novamente para consultar suas pendências.</p>
                ) : (
                    <div className="mt-5 space-y-5">
                        {carregando && <p className="text-sm" role="status">Carregando pendências...</p>}
                        {erro && <p role="alert" className="text-sm text-destructive">{erro}</p>}
                        {mensagem && <p role="status" className="text-sm text-muted">{mensagem}</p>}
                        {!carregando && !erro && !temPendencias && <p className="text-sm">Nenhuma pendência neste aparelho.</p>}
                        {fazendasVisiveis.length > 0 && (
                            <section aria-labelledby="central-fazendas">
                                <h3 id="central-fazendas" className="font-semibold">Fazendas ({fazendasVisiveis.length})</h3>
                                <ul className="mt-2 space-y-2">
                                    {fazendasVisiveis.map((fazenda) => (
                                        <li key={fazenda.id} className="rounded-xl border border-border p-3 text-sm">
                                            <p className="font-semibold">{fazenda.nome} — {opcoes.find((opcao) => opcao.value === fazenda.id)?.sublabel}</p>
                                            <p className="mt-1 text-muted">{fazenda.erroSincronizacao ?? "Aguardando sincronização."}</p>
                                        </li>
                                    ))}
                                </ul>
                            </section>
                        )}
                        {consultasVisiveis.length > 0 && (
                            <section aria-labelledby="central-abates">
                                <h3 id="central-abates" className="font-semibold">Abates ({consultasVisiveis.length})</h3>
                                <ul className="mt-2 space-y-2">
                                    {consultasVisiveis.map((consulta) => (
                                        <li key={consulta.id} className="rounded-xl border border-border p-3 text-sm">
                                            <p className="font-semibold">Abate de {consulta.dataAbate.split("T")[0].split("-").reverse().join("/")} · {String(consulta.qtdAnimais)} animais</p>
                                            <p className="text-muted">Código: {consulta.id}</p>
                                            <p className="mt-1 text-muted">{consulta.erroSincronizacao ?? "Aguardando sincronização."}</p>
                                        </li>
                                    ))}
                                </ul>
                            </section>
                        )}
                        {temPendencias && (
                            <button type="button" disabled={solicitando} onClick={tentarNovamente} className="w-full rounded-xl bg-primary p-3 font-semibold text-white disabled:opacity-50">
                                {solicitando ? "Solicitando..." : "Sincronizar agora"}
                            </button>
                        )}
                        <p className="text-xs text-muted">Mantenha os dados do navegador até concluir a sincronização. Se necessário, entre novamente com o usuário que criou os registros.</p>
                    </div>
                )}
            </div>
        </dialog>,
        document.body,
    )
}
