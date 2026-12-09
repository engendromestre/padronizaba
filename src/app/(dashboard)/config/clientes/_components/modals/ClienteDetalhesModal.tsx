"use client"

import { FazendaItem } from "@/app/(dashboard)/config/fazendas/_components/columns"
import {
    ClienteOption,
    FazendaModal,
} from "@/app/(dashboard)/config/fazendas/_components/modals/FazendaModal"
import { ClienteItem } from "../columns"
import { GruposWhatsappSection } from "./ClienteModal"
import { Building2, MapPin, Pencil, Plus, X } from "lucide-react"
import { useCallback, useEffect, useState } from "react"

interface EstadoOption {
    id: string
    nome: string
    uf: string
}

interface ClienteDetalhesModalProps {
    cliente: ClienteItem
    clientes: ClienteItem[]
    onClose: () => void
    onEdit: () => void
}

export function ClienteDetalhesModal({
    cliente,
    clientes,
    onClose,
    onEdit,
}: ClienteDetalhesModalProps) {
    const [fazendas, setFazendas] = useState<FazendaItem[]>([])
    const [estados, setEstados] = useState<EstadoOption[]>([])
    const [carregando, setCarregando] = useState(true)
    const [erro, setErro] = useState<string | null>(null)
    const [fazendaSelecionada, setFazendaSelecionada] = useState<FazendaItem | null>(null)
    const [fazendaModalAberta, setFazendaModalAberta] = useState(false)

    const carregarDados = useCallback(async () => {
        setCarregando(true)
        setErro(null)
        try {
            const [resFazendas, resEstados] = await Promise.all([
                fetch("/api/fazendas"),
                fetch("/api/estados"),
            ])

            if (!resFazendas.ok || !resEstados.ok) {
                throw new Error("Não foi possível carregar as fazendas e localidades.")
            }

            const [dadosFazendas, dadosEstados] = await Promise.all([
                resFazendas.json() as Promise<FazendaItem[]>,
                resEstados.json() as Promise<EstadoOption[]>,
            ])
            setFazendas(dadosFazendas.filter((fazenda) => fazenda.clienteId === cliente.id))
            setEstados(dadosEstados)
        } catch (error) {
            console.error("Erro ao carregar detalhes do cliente:", error)
            setErro("Não foi possível carregar as fazendas. Tente novamente.")
        } finally {
            setCarregando(false)
        }
    }, [cliente.id])

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- carrega dados externos ao abrir os detalhes
        void carregarDados()
    }, [carregarDados])

    const clienteOptions: ClienteOption[] = clientes

    function abrirNovaFazenda() {
        setFazendaSelecionada(null)
        setFazendaModalAberta(true)
    }

    function editarFazenda(fazenda: FazendaItem) {
        setFazendaSelecionada(fazenda)
        setFazendaModalAberta(true)
    }

    return (
        <>
            <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-4">
                <section
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="cliente-detalhes-titulo"
                    className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-2xl bg-white shadow-xl sm:rounded-2xl"
                >
                    <header className="sticky top-0 z-10 flex items-center justify-between border-b border-border bg-white p-5">
                        <div>
                            <h2 id="cliente-detalhes-titulo" className="text-lg font-bold text-foreground">
                                {cliente.nomeProdutor}
                            </h2>
                            <p className="text-sm text-muted">
                                {cliente.empresa?.nome ?? "Cliente"} · Cadastro e vínculos
                            </p>
                        </div>
                        <div className="flex items-center gap-2">
                            <button
                                type="button"
                                onClick={onEdit}
                                className="inline-flex items-center gap-2 rounded-xl border border-border px-3 py-2 text-sm font-semibold hover:bg-muted/5"
                            >
                                <Pencil size={15} />
                                Editar cliente
                            </button>
                            <button
                                type="button"
                                onClick={onClose}
                                aria-label="Fechar detalhes"
                                className="rounded-xl p-2 text-muted hover:bg-muted/10"
                            >
                                <X size={18} />
                            </button>
                        </div>
                    </header>

                    <div className="space-y-6 p-5">
                        <section aria-labelledby="cliente-dados-titulo">
                            <h3 id="cliente-dados-titulo" className="mb-3 text-xs font-bold uppercase tracking-wide text-muted">
                                Dados do cliente
                            </h3>
                            <div className="grid gap-3 rounded-xl border border-border p-4 sm:grid-cols-2">
                                <div>
                                    <p className="text-xs text-muted">CPF / CNPJ</p>
                                    <p className="text-sm font-medium">{cliente.documento || "Não informado"}</p>
                                </div>
                                <div>
                                    <p className="text-xs text-muted">Status</p>
                                    <p className="text-sm font-medium">{cliente.ativo ? "Ativo" : "Inativo"}</p>
                                </div>
                            </div>
                        </section>

                        <section aria-labelledby="cliente-fazendas-titulo">
                            <div className="mb-3 flex items-center justify-between gap-3">
                                <div>
                                    <h3 id="cliente-fazendas-titulo" className="text-xs font-bold uppercase tracking-wide text-muted">
                                        Fazendas
                                    </h3>
                                    <p className="text-xs text-muted">Propriedades vinculadas a este cliente.</p>
                                </div>
                                <button
                                    type="button"
                                    onClick={abrirNovaFazenda}
                                    className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-primary px-3 py-2 text-xs font-semibold text-white hover:bg-primary-700"
                                >
                                    <Plus size={14} />
                                    Nova fazenda
                                </button>
                            </div>

                            {carregando ? (
                                <p className="rounded-xl border border-border p-4 text-sm text-muted">Carregando fazendas...</p>
                            ) : erro ? (
                                <div className="rounded-xl border border-destructive/20 bg-destructive/5 p-4">
                                    <p className="text-sm text-destructive">{erro}</p>
                                    <button type="button" onClick={() => void carregarDados()} className="mt-2 text-xs font-semibold text-primary">
                                        Tentar novamente
                                    </button>
                                </div>
                            ) : fazendas.length === 0 ? (
                                <div className="rounded-xl border border-dashed border-border p-5 text-center">
                                    <MapPin className="mx-auto mb-2 text-muted" size={20} />
                                    <p className="text-sm font-medium">Nenhuma fazenda cadastrada</p>
                                    <p className="text-xs text-muted">Adicione a primeira propriedade deste cliente.</p>
                                </div>
                            ) : (
                                <ul className="divide-y divide-border rounded-xl border border-border">
                                    {fazendas.map((fazenda) => (
                                        <li key={fazenda.id} className="flex items-center justify-between gap-4 p-3">
                                            <div className="flex min-w-0 items-center gap-3">
                                                <Building2 size={17} className="shrink-0 text-primary" />
                                                <div className="min-w-0">
                                                    <p className="truncate text-sm font-semibold">{fazenda.nome}</p>
                                                    <p className="text-xs text-muted">
                                                        {fazenda.cidade
                                                            ? `${fazenda.cidade.nome} / ${fazenda.cidade.estado.uf}`
                                                            : "Localidade não informada"}
                                                    </p>
                                                </div>
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => editarFazenda(fazenda)}
                                                className="shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold text-primary hover:bg-primary/5"
                                            >
                                                Editar
                                            </button>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </section>

                        <section aria-label="Grupos de WhatsApp">
                            <p className="mb-2 text-xs text-muted">Vincule grupos existentes ou sincronize novos grupos.</p>
                            <GruposWhatsappSection clienteId={cliente.id} />
                        </section>
                    </div>
                </section>
            </div>

            {fazendaModalAberta && (
                <FazendaModal
                    key={fazendaSelecionada?.id ?? `nova-${cliente.id}`}
                    fazenda={fazendaSelecionada}
                    clientes={clienteOptions}
                    estados={estados}
                    clienteIdInicial={cliente.id}
                    onClose={() => setFazendaModalAberta(false)}
                    onSalvo={(fazenda) => {
                        setFazendas((atuais) => {
                            const existe = atuais.some((item) => item.id === fazenda.id)
                            return existe
                                ? atuais.map((item) => item.id === fazenda.id ? fazenda : item)
                                : [...atuais, fazenda].sort((a, b) => a.nome.localeCompare(b.nome))
                        })
                    }}
                />
            )}
        </>
    )
}
