"use client"

import { ComboboxField } from "@/components/ui/form"
import { FazendaLocal, salvarFazendaLocal } from "@/lib/offline/fazendasDb"
import { Localidades } from "@/lib/offline/localidadesDb"
import { solicitarSincronizacao } from "@/lib/offline/sincronizacao"
import { X } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"

interface Props {
    cliente: { id: string; nomeProdutor: string }
    usuarioId: string
    localidades: Localidades
    avisoLocalidades: string
    onClose: () => void
    onSalvo: (fazenda: FazendaLocal) => void
}

export function NovaFazendaDialog({ cliente, usuarioId, localidades, avisoLocalidades, onClose, onSalvo }: Props) {
    const dialogRef = useRef<HTMLDialogElement>(null)
    const [nome, setNome] = useState("")
    const [estadoId, setEstadoId] = useState("")
    const [cidadeId, setCidadeId] = useState("")
    const [erro, setErro] = useState("")
    const [salvando, setSalvando] = useState(false)
    const estado = localidades.find((item) => item.id === estadoId)
    const cidades = estado?.cidades ?? []

    useEffect(() => {
        dialogRef.current?.showModal()
    }, [])

    async function salvar(event: React.FormEvent) {
        event.preventDefault()
        const nomeTratado = nome.trim()
        if (!nomeTratado) {
            setErro("Informe o nome da fazenda.")
            return
        }
        const cidade = cidades.find((item) => item.id === cidadeId)
        if (cidadeId && (!cidade || !estado?.uf)) {
            setErro("Não foi possível identificar a localização selecionada. Selecione novamente.")
            return
        }
        setSalvando(true)
        setErro("")
        try {
            const fazenda: FazendaLocal = {
                id: crypto.randomUUID(),
                nome: nomeTratado,
                clienteId: cliente.id,
                cidadeId: cidadeId || null,
                cidade: cidade && estado?.uf ? { nome: cidade.nome, estado: { uf: estado.uf } } : null,
                offlineUserId: usuarioId,
                sincronizada: false,
            }
            await salvarFazendaLocal(fazenda)
            onSalvo(fazenda)
            onClose()
            void solicitarSincronizacao()
        } catch (error) {
            console.error("Erro ao salvar fazenda neste aparelho:", error)
            setErro("Não foi possível salvar a fazenda neste aparelho. Tente novamente.")
        } finally {
            setSalvando(false)
        }
    }

    return createPortal(
        <dialog
            ref={dialogRef}
            aria-labelledby="nova-fazenda-titulo"
            onCancel={(event) => { event.preventDefault(); if (!salvando) onClose() }}
            className="fixed inset-x-0 bottom-0 top-auto m-0 w-full max-w-none rounded-t-3xl bg-card p-0 text-foreground shadow-2xl backdrop:bg-black/50 sm:inset-0 sm:m-auto sm:max-w-md sm:rounded-2xl"
        >
            <div className="max-h-[90dvh] overflow-y-auto p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
                <div className="flex items-center justify-between">
                    <h2 id="nova-fazenda-titulo" className="text-lg font-bold">Nova fazenda</h2>
                    <button type="button" onClick={onClose} disabled={salvando} aria-label="Fechar" className="rounded-lg p-2 text-muted">
                        <X size={20} />
                    </button>
                </div>
                <p className="mt-1 text-sm text-muted">Cliente: {cliente.nomeProdutor}</p>
                <form onSubmit={salvar} className="mt-5 space-y-4">
                    <label className="block text-sm font-semibold">
                        Nome da fazenda *
                        <input
                            autoFocus value={nome} onChange={(event) => setNome(event.target.value)}
                            className="mt-1 w-full rounded-xl border border-border bg-background px-4 py-3"
                            placeholder="Nome da fazenda" required
                        />
                    </label>
                    <ComboboxField
                        label="Estado (opcional)" value={estadoId}
                        onChange={(id) => { setEstadoId(id); setCidadeId("") }}
                        options={localidades.map((estado) => ({ value: estado.id, label: `${estado.nome} (${estado.uf})` }))}
                        placeholder="Selecionar estado" emptyMessage="Estados indisponíveis."
                    />
                    <ComboboxField
                        label="Cidade (opcional)" value={cidadeId} onChange={setCidadeId}
                        options={cidades.map((cidade) => ({ value: cidade.id, label: cidade.nome }))}
                        disabled={!estadoId} placeholder="Selecionar cidade" emptyMessage="Cidades indisponíveis."
                    />
                    {avisoLocalidades && <p className="text-sm text-muted">{avisoLocalidades}</p>}
                    {erro && <p role="alert" className="text-sm text-destructive">{erro}</p>}
                    <div className="flex gap-3 pt-2">
                        <button type="button" onClick={onClose} disabled={salvando} className="flex-1 rounded-xl border border-border p-3 font-semibold">Cancelar</button>
                        <button type="submit" disabled={salvando} className="flex-1 rounded-xl bg-primary p-3 font-semibold text-white disabled:opacity-50">
                            {salvando ? "Salvando..." : "Cadastrar"}
                        </button>
                    </div>
                </form>
            </div>
        </dialog>,
        document.body,
    )
}
