"use client"

import { ComboboxField, Input, SelectField, SubmitButton } from "@/components/ui/form"
import { ClienteForm, ClienteFormInput, clienteSchema, normalizarDocumentoCliente } from "@/lib/validacoes/cliente"
import { zodResolver } from "@hookform/resolvers/zod"
import { Building2, Plus, RefreshCw, Trash2, X } from "lucide-react"
import { useCallback, useEffect, useRef, useState } from "react"
import { useForm, useWatch } from "react-hook-form"
import { ClienteItem } from "../columns"
import { MaskedField } from "@/components/ui/form/MaskedInput"
import { FazendaItem } from "@/app/(dashboard)/config/fazendas/_components/columns"
import { ClienteOption, FazendaModal } from "@/app/(dashboard)/config/fazendas/_components/modals/FazendaModal"
import { FazendasDisponiveisModal } from "../FazendasDisponiveisModal"

interface Empresa {
    id: string
    nome: string
}

interface ClienteModalProps {
    cliente?: ClienteItem | null
    empresas: Empresa[]
    onClose: () => void
    onSuccess: () => void
}

interface GrupoDisponivel {
    groupIdWhatsapp: string
    nomeGrupo: string
    vinculadoA: string | null
}

interface GrupoVinculado {
    id: string
    nomeGrupo: string
    groupIdWhatsapp: string
}

interface ClienteSugestao {
    id: string
    nomeProdutor: string
    documento: string | null
    ativo: boolean
    empresa: { nome: string }
}

interface BuscaSugestoes {
    chave: string
    estado: "carregando" | "concluido" | "erro"
    clientes: ClienteSugestao[]
    erro?: string
}

export function GruposWhatsappSection({
    clienteId,
    onCountChange,
}: {
    clienteId: string
    onCountChange?: (count: number) => void
}) {
    const [gruposVinculados, setGruposVinculados] = useState<GrupoVinculado[]>([])
    const [gruposDisponiveis, setGruposDisponiveis] = useState<GrupoDisponivel[]>([])
    const [carregandoInicial, setCarregandoInicial] = useState(true)
    const [vinculando, setVinculando] = useState(false)
    const [sincronizando, setSincronizando] = useState(false)
    const [erro, setErro] = useState<string | null>(null)

    const requisicaoIdRef = useRef(0)

    async function carregar(mostrarLoadingInicial: boolean) {
        const idDestaChamada = ++requisicaoIdRef.current

        if (mostrarLoadingInicial) setCarregandoInicial(true)
        try {
            const [resVinculados, resDisponiveis] = await Promise.all([
                fetch(`/api/clientes/${clienteId}/grupos`),
                fetch(`/api/evolution/grupos`),
            ])

            if (idDestaChamada !== requisicaoIdRef.current) return

            if (resVinculados.ok) {
                const dados = await resVinculados.json() as GrupoVinculado[]
                setGruposVinculados(dados)
                onCountChange?.(dados.length)
            }
            if (resDisponiveis.ok) setGruposDisponiveis(await resDisponiveis.json())
        } finally {
            if (mostrarLoadingInicial && idDestaChamada === requisicaoIdRef.current) {
                setCarregandoInicial(false)
            }
        }
    }

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch inicial com loading state; padrão intencional
        carregar(true)
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [clienteId])

    async function vincular(groupIdWhatsapp: string, nomeGrupo: string) {
        setVinculando(true)
        setErro(null)
        try {
            const res = await fetch(`/api/clientes/${clienteId}/grupos`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ groupIdWhatsapp, nomeGrupo }),
            })
            const json = await res.json().catch(() => ({}))

            if (!res.ok) {
                setErro(json.error ?? "Erro ao vincular grupo.")
                return
            }

            await carregar(false)
        } catch {
            setErro("Erro de conexão ao vincular grupo.")
        } finally {
            setVinculando(false)
        }
    }

    async function desvincular(grupoId: string) {
        setErro(null)

        const backup = gruposVinculados
        setGruposVinculados((atual) => atual.filter((g) => g.id !== grupoId))

        const res = await fetch(`/api/clientes/${clienteId}/grupos/${grupoId}`, { method: "DELETE" })

        if (!res.ok) {
            setGruposVinculados(backup)
            const json = await res.json().catch(() => ({}))
            setErro(json.error ?? "Erro ao desvincular grupo.")
            return
        }

        await carregar(false)
    }

    async function sincronizar() {
        setSincronizando(true)
        setErro(null)
        try {
            const res = await fetch("/api/evolution/grupos/sincronizar", { method: "POST" })
            const json = await res.json().catch(() => ({}))
            if (!res.ok) {
                setErro(json.error ?? "Erro ao sincronizar grupos.")
                return
            }
            await carregar(false)
        } catch {
            setErro("Erro de conexão ao sincronizar.")
        } finally {
            setSincronizando(false)
        }
    }

    const idsJaVinculadosAoCliente = new Set(gruposVinculados.map((g) => g.groupIdWhatsapp))

    const opcoesParaAdicionar = gruposDisponiveis.filter(
        (g) => !idsJaVinculadosAoCliente.has(g.groupIdWhatsapp)
    )

    return (
        <div className="space-y-3 pt-4 border-t border-border">
            <div className="flex items-center justify-between">
                <label className="text-[10px] font-bold text-data-label uppercase tracking-wider ml-1">
                    Grupos de WhatsApp
                </label>
                <button
                    type="button"
                    onClick={sincronizar}
                    disabled={sincronizando}
                    className="flex items-center gap-1 text-[10px] font-semibold text-primary hover:underline disabled:opacity-50 cursor-pointer"
                >
                    <RefreshCw size={11} className={sincronizando ? "animate-spin" : ""} />
                    {sincronizando ? "Sincronizando..." : "Sincronizar"}
                </button>
            </div>

            {carregandoInicial ? (
                <p className="text-xs text-muted">Carregando grupos...</p>
            ) : (
                <>
                    {gruposVinculados.length > 0 && (
                        <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                            {gruposVinculados.map((g) => (
                                <div
                                    key={g.id}
                                    className="flex items-center justify-between p-3 rounded-xl border border-primary bg-primary/5"
                                >
                                    <span className="text-sm font-bold text-slate-900">{g.nomeGrupo}</span>
                                    <button
                                        type="button"
                                        onClick={() => desvincular(g.id)}
                                        className="p-1.5 text-destructive hover:bg-destructive/10 rounded-lg cursor-pointer"
                                    >
                                        <Trash2 size={14} />
                                    </button>
                                </div>
                            ))}
                        </div>
                    )}

                    {opcoesParaAdicionar.length > 0 ? (
                        <ComboboxField
                            label=""
                            value=""
                            onChange={(groupIdWhatsapp) => {
                                const grupo = opcoesParaAdicionar.find(
                                    (opcao) => opcao.groupIdWhatsapp === groupIdWhatsapp,
                                )
                                if (grupo) void vincular(grupo.groupIdWhatsapp, grupo.nomeGrupo)
                            }}
                            options={opcoesParaAdicionar.map((grupo) => ({
                                value: grupo.groupIdWhatsapp,
                                label: grupo.nomeGrupo,
                            }))}
                            placeholder="+ Vincular grupo do WhatsApp"
                            emptyMessage="Nenhum grupo disponível."
                            disabled={vinculando}
                        />
                    ) : (
                        gruposDisponiveis.length === 0 && (
                            <p className="text-xs text-muted">
                                Nenhum grupo sincronizado ainda. Clique em &quot;Sincronizar&quot; para buscar os grupos do WhatsApp.
                            </p>
                        )
                    )}

                    {erro && (
                        <div className="p-3 bg-primary/5 border border-primary/20 rounded-xl">
                            <p className="text-xs font-bold text-primary">⚠️ {erro}</p>
                        </div>
                    )}
                </>
            )}
        </div>
    )
}

interface EstadoOption {
    id: string
    nome: string
    uf: string
}

export function ClienteModal({ cliente, empresas, onClose, onSuccess }: ClienteModalProps) {
    const isEditing = !!cliente
    const empresaPadraoId = empresas.length === 1 ? empresas[0].id : ""
    const [apiError, setApiError] = useState<string | null>(null)
    const [etapa, setEtapa] = useState<"dados" | "vinculos">("dados")
    const [clienteCriado, setClienteCriado] = useState<ClienteItem | null>(null)
    const [fazendas, setFazendas] = useState<FazendaItem[]>([])
    const [estados, setEstados] = useState<EstadoOption[]>([])
    const [fazendaModalAberta, setFazendaModalAberta] = useState(false)
    const [fazendasDisponiveisModalAberta, setFazendasDisponiveisModalAberta] = useState(false)
    const [buscaSugestoes, setBuscaSugestoes] = useState<BuscaSugestoes | null>(null)

    const {
        register,
        handleSubmit,
        control,
        formState: { errors, isSubmitting },
        reset,
    } = useForm<ClienteFormInput, unknown, ClienteForm>({
        resolver: zodResolver(clienteSchema),
        defaultValues: {
            nomeProdutor: cliente?.nomeProdutor ?? "",
            empresaId: cliente?.empresaId ?? empresaPadraoId,
            documento: cliente?.documento ?? "",
        },
    })

    const nomeProdutor = useWatch({ control, name: "nomeProdutor" }) ?? ""
    const empresaIdAtual = useWatch({ control, name: "empresaId" }) ?? ""
    const documentoAtual = normalizarDocumentoCliente(useWatch({ control, name: "documento" }))
    const nomeBusca = nomeProdutor.trim()
    const chaveBusca = JSON.stringify([nomeBusca.toLocaleLowerCase(), empresaIdAtual])
    const estadoSugestoes = buscaSugestoes?.chave === chaveBusca ? buscaSugestoes : null

    useEffect(() => {
        reset({
            nomeProdutor: cliente?.nomeProdutor ?? "",
            empresaId: cliente?.empresaId ?? empresaPadraoId,
            documento: cliente?.documento ?? "",
        })
    }, [cliente, empresaPadraoId, reset])

    useEffect(() => {
        if (isEditing || etapa !== "dados" || nomeBusca.length < 2) return

        const controller = new AbortController()
        const timeout = setTimeout(async () => {
            setBuscaSugestoes({
                chave: chaveBusca,
                estado: "carregando",
                clientes: [],
            })

            try {
                const params = new URLSearchParams({ nome: nomeBusca })
                if (empresaIdAtual) params.set("empresaId", empresaIdAtual)
                const response = await fetch(`/api/clientes/sugestoes?${params}`, {
                    signal: controller.signal,
                })
                const json = await response.json()

                if (!response.ok) {
                    throw new Error(json.error ?? "Não foi possível buscar clientes semelhantes.")
                }
                if (!Array.isArray(json)) {
                    throw new Error("Resposta inesperada ao buscar clientes semelhantes.")
                }

                setBuscaSugestoes({
                    chave: chaveBusca,
                    estado: "concluido",
                    clientes: json as ClienteSugestao[],
                })
            } catch (error) {
                if (controller.signal.aborted) return
                setBuscaSugestoes({
                    chave: chaveBusca,
                    estado: "erro",
                    clientes: [],
                    erro: error instanceof Error
                        ? error.message
                        : "Erro de conexão ao buscar clientes semelhantes.",
                })
            }
        }, 300)

        return () => {
            clearTimeout(timeout)
            controller.abort()
        }
    }, [empresaIdAtual, etapa, isEditing, chaveBusca, nomeBusca])

    const carregarVinculos = useCallback(async (clienteId: string) => {
        const [resFazendas, resEstados] = await Promise.all([
            fetch("/api/fazendas"),
            fetch("/api/estados"),
        ])

        if (resFazendas.ok) {
            const dados = await resFazendas.json()
            setFazendas(Array.isArray(dados)
                ? dados.filter((fazenda: FazendaItem) =>
                    fazenda.clientes.some(({ clienteId: vinculoClienteId }) => vinculoClienteId === clienteId))
                : [])
        }

        if (resEstados.ok) {
            const dados = await resEstados.json()
            setEstados(Array.isArray(dados) ? dados : [])
        }
    }, [])

    async function onSubmit(data: ClienteForm) {
        setApiError(null)
        try {
            const url = isEditing ? `/api/clientes/${cliente.id}` : "/api/clientes"
            const method = isEditing ? "PUT" : "POST"

            const documentoLimpo = normalizarDocumentoCliente(data.documento)

            const res = await fetch(url, {
                method,
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ ...data, documento: documentoLimpo }),
            })

            const json = await res.json()

            if (!res.ok) {
                setApiError(json.error ?? "Erro ao salvar cliente.")
                return
            }

            if (isEditing) {
                onSuccess()
                onClose()
                return
            }

            setClienteCriado(json as ClienteItem)
            setEtapa("vinculos")
            setApiError(null)
            await carregarVinculos(json.id)
            onSuccess()
        } catch {
            setApiError("Erro de conexão. Tente novamente.")
        }
    }

    const empresasOptions = empresas.map((e) => ({
        value: e.id,
        label: `${e.nome}`,
    }))

    const emEtapaVinculos = !isEditing && etapa === "vinculos" && clienteCriado

    return (
        <>
            <div className="fixed inset-0 z-60 flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-4">
                <div
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="cliente-modal-titulo"
                    className="flex max-h-[95dvh] w-full max-w-sm flex-col overflow-hidden rounded-t-2xl bg-white shadow-xl sm:max-h-[90dvh] sm:rounded-2xl"
                >
                    <div className="flex shrink-0 items-center justify-between border-b border-border p-5">
                        <div>
                            <h2 id="cliente-modal-titulo" className="text-sm font-bold text-foreground">
                                {isEditing ? "Editar Cliente" : emEtapaVinculos ? "Vínculos do cliente" : "Novo Cliente"}
                            </h2>
                            <p className="mt-0.5 text-xs text-muted">
                                {isEditing
                                    ? "Atualize os dados do cliente."
                                    : emEtapaVinculos
                                        ? "Cadastro concluído. Os vínculos são opcionais."
                                        : "Preencha os dados para cadastrar."}
                            </p>
                        </div>
                        <button
                            type="button"
                            onClick={onClose}
                            aria-label="Fechar"
                            className="cursor-pointer rounded-xl p-1.5 text-muted transition-all hover:bg-muted/10 hover:text-foreground"
                        >
                            <X size={16} />
                        </button>
                    </div>

                    {!isEditing && (
                        <div className="flex shrink-0 items-center gap-2 px-5 pt-4 text-[11px] font-bold uppercase tracking-wide">
                            <span className={emEtapaVinculos ? "text-muted" : "text-primary"}>1. Dados</span>
                            <span className="h-px flex-1 bg-border" />
                            <span className={emEtapaVinculos ? "text-primary" : "text-muted"}>2. Vínculos</span>
                        </div>
                    )}

                    {emEtapaVinculos ? (
                        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-5">
                            <div className="rounded-xl border border-border p-4">
                                <p className="text-xs text-muted">Cliente cadastrado</p>
                                <p className="text-sm font-bold text-foreground">{clienteCriado.nomeProdutor}</p>
                            </div>

                            <section>
                                <div className="mb-3 space-y-3">
                                    <div>
                                        <h3 className="text-xs font-bold uppercase tracking-wide text-muted">Fazendas</h3>
                                        <p className="text-xs text-muted">Propriedades vinculadas ao cliente.</p>
                                    </div>
                                    <div className="flex gap-2">
                                        <button
                                            type="button"
                                            onClick={() => setFazendasDisponiveisModalAberta(true)}
                                            className="flex-1 rounded-xl border border-border px-3 py-2 text-xs font-semibold text-foreground hover:bg-muted/5"
                                        >
                                            Vincular existente
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setFazendaModalAberta(true)}
                                            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-primary px-3 py-2 text-xs font-semibold text-white hover:bg-primary-700"
                                        >
                                            <Plus size={14} /> Fazenda
                                        </button>
                                    </div>
                                </div>

                                {fazendas.length === 0 ? (
                                    <div className="rounded-xl border border-dashed border-border p-4 text-center">
                                        <Building2 className="mx-auto mb-2 text-muted" size={18} />
                                        <p className="text-xs text-muted">Nenhuma fazenda vinculada.</p>
                                    </div>
                                ) : (
                                    <ul className="divide-y divide-border rounded-xl border border-border">
                                        {fazendas.map((fazenda) => (
                                            <li key={fazenda.id} className="flex items-center gap-2 p-3 text-sm font-medium">
                                                <Building2 size={15} className="text-primary" />
                                                {fazenda.nome}
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </section>

                            <GruposWhatsappSection clienteId={clienteCriado.id} />

                            <button
                                type="button"
                                onClick={onClose}
                                className="w-full cursor-pointer rounded-2xl bg-primary py-3 text-sm font-semibold text-white hover:bg-primary-700"
                            >
                                Concluir
                            </button>
                        </div>
                    ) : (
                        <form onSubmit={handleSubmit(onSubmit)} className="flex min-h-0 flex-1 flex-col overflow-hidden">
                            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-5">
                                <MaskedField
                                    mask="cpf-cnpj"
                                    label="CPF / CNPJ do Produtor"
                                    registration={register("documento")}
                                    error={errors.documento}
                                    placeholder="000.000.000-00 ou 00.000.000/0000-00"
                                />

                                <Input
                                    label="Nome do Cliente"
                                    registration={register("nomeProdutor")}
                                    error={errors.nomeProdutor}
                                    placeholder="Ex: José da Silva"
                                    autoComplete="off"
                                    required
                                />

                                {!isEditing && nomeBusca.length >= 2 && (
                                    <div aria-live="polite" className="-mt-2 space-y-2">
                                        {!empresaIdAtual && (
                                            <p className="text-xs text-muted">
                                                Buscando sugestões em todas as empresas. Selecione uma empresa para limitar a busca.
                                            </p>
                                        )}
                                        {estadoSugestoes?.estado === "carregando" && (
                                            <p className="text-xs text-muted">Buscando clientes semelhantes...</p>
                                        )}
                                        {estadoSugestoes?.estado === "erro" && (
                                            <p role="alert" className="text-xs font-medium text-primary">
                                                {estadoSugestoes.erro}
                                            </p>
                                        )}
                                        {estadoSugestoes?.estado === "concluido" &&
                                            estadoSugestoes.clientes.length > 0 && (
                                                <section className="rounded-xl border border-amber-300 bg-amber-50/70 p-3">
                                                    <p className="text-xs font-bold text-amber-900">
                                                        Encontramos clientes com nome semelhante
                                                    </p>
                                                    <p className="mt-1 text-[11px] text-amber-800">
                                                        Confira o documento para identificar se é o mesmo cliente ou um homônimo.
                                                    </p>
                                                    <ul className="mt-2 space-y-2">
                                                        {estadoSugestoes.clientes.map((sugestao) => {
                                                            const mesmoDocumento = Boolean(
                                                                documentoAtual &&
                                                                sugestao.documento === documentoAtual,
                                                            )
                                                            const documentosDiferentes = Boolean(
                                                                documentoAtual &&
                                                                sugestao.documento &&
                                                                sugestao.documento !== documentoAtual,
                                                            )
                                                            const documentoNaoComparavel = !mesmoDocumento &&
                                                                !documentosDiferentes

                                                            return (
                                                                <li
                                                                    key={sugestao.id}
                                                                    className="rounded-lg border border-amber-200 bg-white p-2.5"
                                                                >
                                                                    <div className="flex items-start justify-between gap-2">
                                                                        <div className="min-w-0">
                                                                            <p className="wrap-break-word text-xs font-semibold text-foreground">
                                                                                {sugestao.nomeProdutor}
                                                                            </p>
                                                                            <p className="mt-0.5 text-[11px] text-muted">
                                                                                {sugestao.empresa.nome}
                                                                                {" · "}
                                                                                {sugestao.documento
                                                                                    ? `CPF/CNPJ: ${sugestao.documento}`
                                                                                    : "Sem documento cadastrado"}
                                                                                {" · "}
                                                                                {sugestao.ativo ? "Ativo" : "Inativo"}
                                                                            </p>
                                                                        </div>
                                                                        {mesmoDocumento ? (
                                                                            <span className="shrink-0 rounded-full bg-primary/10 px-2 py-1 text-[10px] font-bold text-primary">
                                                                                Documento já cadastrado
                                                                            </span>
                                                                        ) : documentosDiferentes ? (
                                                                            <span className="shrink-0 rounded-full bg-amber-100 px-2 py-1 text-[10px] font-bold text-amber-900">
                                                                                Possível homônimo
                                                                            </span>
                                                                        ) : documentoNaoComparavel ? (
                                                                            <span className="shrink-0 rounded-full bg-gray-100 px-2 py-1 text-[10px] font-bold text-gray-700">
                                                                                Documento não cadastrado
                                                                            </span>
                                                                        ) : null}
                                                                    </div>
                                                                </li>
                                                            )
                                                        })}
                                                    </ul>
                                                </section>
                                            )}
                                        {estadoSugestoes?.estado === "concluido" &&
                                            estadoSugestoes.clientes.length === 0 && (
                                                <p className="text-xs text-muted">
                                                    Nenhum cliente com nome semelhante encontrado.
                                                </p>
                                            )}
                                    </div>
                                )}

                                <SelectField
                                    label="Empresa"
                                    registration={register("empresaId")}
                                    error={errors.empresaId}
                                    options={empresasOptions}
                                    placeholder="Selecione a empresa deste Cliente"
                                    required
                                />

                                {isEditing && cliente && (
                                    <GruposWhatsappSection clienteId={cliente.id} />
                                )}

                                {apiError && (
                                    <div className="rounded-xl border border-primary/20 bg-primary/5 p-3">
                                        <p className="text-xs font-bold text-primary">⚠️ {apiError}</p>
                                    </div>
                                )}
                            </div>

                            <div className="flex shrink-0 gap-3 border-t border-border bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-5">
                                <button
                                    type="button"
                                    onClick={onClose}
                                    className="flex-1 cursor-pointer rounded-2xl border border-border py-3 text-sm font-semibold text-muted hover:bg-muted/5"
                                >
                                    Cancelar
                                </button>
                                <div className="flex-1">
                                    <SubmitButton
                                        label={isEditing ? "Salvar alterações" : "Cadastrar cliente"}
                                        loadingLabel="Salvando..."
                                        loading={isSubmitting}
                                    />
                                </div>
                            </div>
                        </form>
                    )}
                </div>
            </div>

            {emEtapaVinculos && fazendaModalAberta && (
                <FazendaModal
                    clientes={[clienteCriado as ClienteOption]}
                    estados={estados}
                    clienteIdInicial={clienteCriado.id}
                    onClose={() => setFazendaModalAberta(false)}
                    onSalvo={() => {
                        setFazendaModalAberta(false)
                        void carregarVinculos(clienteCriado.id)
                    }}
                />
            )}

            {emEtapaVinculos && fazendasDisponiveisModalAberta && (
                <FazendasDisponiveisModal
                    clienteId={clienteCriado.id}
                    onClose={() => setFazendasDisponiveisModalAberta(false)}
                    onVinculada={() => {
                        setFazendasDisponiveisModalAberta(false)
                        void carregarVinculos(clienteCriado.id)
                    }}
                />
            )}
        </>
    )
}