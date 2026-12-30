"use client"

import { FazendaItem } from "@/app/(dashboard)/config/fazendas/_components/columns"
import {
    ClienteOption,
    FazendaModal,
} from "@/app/(dashboard)/config/fazendas/_components/modals/FazendaModal"
import { FazendasDisponiveisModal } from "./FazendasDisponiveisModal"
import { Breadcrumbs } from "@/components/layout/Breadcrumbs"
import { ToastList } from "@/components/ui/ToastList"
import { useToast } from "@/components/ui/useToast"
import { DEFAULT_PAGE_SIZE } from "@/lib/pagination"
import { ClipboardList, MapPin, MessagesSquare, Pencil, Plus, Store } from "lucide-react"
import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useCallback, useEffect, useMemo, useState } from "react"
import { ClienteItem } from "./columns"
import { ClienteModal } from "./modals/ClienteModal"
import { GruposWhatsappSection } from "./modals/ClienteModal"

interface EstadoOption {
    id: string
    nome: string
    uf: string
}

interface EmpresaOption {
    id: string
    nome: string
}

interface ConsultaItem {
    id: string
    dataAbate: string
    qtdAnimais: number
    status: "ENVIADA" | "CANCELADA"
    fazenda: { nome: string }
    frigorifico: { nome: string }
    categoriaAnimal: { nome: string }
    gruposNotificados: { id: string; nomeGrupo: string }[]
}

interface PaginatedResponse<T> {
    data: T[]
    hasMore: boolean
}

interface ClienteDetalhesClientProps {
    cliente: ClienteItem & {
        empresa: { id: string; nome: string }
        _count: { fazendas: number; grupos: number; consultas: number }
    }
    estados: EstadoOption[]
    empresas: EmpresaOption[]
    isSuperAdmin: boolean
    isAdmin: boolean
}

const ABAS = [
    { id: "resumo", label: "Resumo" },
    { id: "fazendas", label: "Fazendas" },
    { id: "grupos", label: "Grupos de WhatsApp" },
    { id: "consultas", label: "Abates" },
] as const

type AbaCliente = typeof ABAS[number]["id"]

function formatarData(data: string) {
    return new Intl.DateTimeFormat("pt-BR", {
        dateStyle: "medium",
        timeZone: "UTC",
    }).format(new Date(data))
}

export function ClienteDetalhesClient({
    cliente,
    estados,
    empresas,
    isSuperAdmin,
    isAdmin,
}: ClienteDetalhesClientProps) {
    const router = useRouter()
    const pathname = usePathname()
    const searchParams = useSearchParams()
    const { toasts, addToast } = useToast()
    const abaQuery = searchParams.get("aba")
    const abaAtual: AbaCliente = ABAS.some((aba) => aba.id === abaQuery)
        ? abaQuery as AbaCliente
        : "resumo"

    const [grupoCount, setGrupoCount] = useState(cliente._count.grupos)
    const [clienteModalAberto, setClienteModalAberto] = useState(false)
    const [fazendaModalAberta, setFazendaModalAberta] = useState(false)
    const [fazendasDisponiveisModalAberta, setFazendasDisponiveisModalAberta] = useState(false)
    const [fazendaSelecionada, setFazendaSelecionada] = useState<FazendaItem | null>(null)
    const [fazendaParaDesvincular, setFazendaParaDesvincular] = useState<FazendaItem | null>(null)
    const [desvinculandoFazenda, setDesvinculandoFazenda] = useState(false)
    const [fazendas, setFazendas] = useState<FazendaItem[]>([])
    const [fazendasCarregadas, setFazendasCarregadas] = useState(false)
    const [fazendasHasMore, setFazendasHasMore] = useState(false)
    const [fazendasLoading, setFazendasLoading] = useState(false)
    const [fazendasLoadingMore, setFazendasLoadingMore] = useState(false)
    const [fazendasErro, setFazendasErro] = useState<string | null>(null)
    const [consultas, setConsultas] = useState<ConsultaItem[]>([])
    const [consultasCarregadas, setConsultasCarregadas] = useState(false)
    const [consultasHasMore, setConsultasHasMore] = useState(false)
    const [consultasLoading, setConsultasLoading] = useState(false)
    const [consultasLoadingMore, setConsultasLoadingMore] = useState(false)
    const [consultasErro, setConsultasErro] = useState<string | null>(null)

    const carregarFazendas = useCallback(async (offset: number) => {
        setFazendasErro(null)
        if (offset === 0) setFazendasLoading(true)
        else setFazendasLoadingMore(true)

        try {
            const params = new URLSearchParams({
                limit: String(DEFAULT_PAGE_SIZE),
                offset: String(offset),
            })
            const res = await fetch(`/api/clientes/${cliente.id}/fazendas?${params}`)
            const json = await res.json()
            if (!res.ok) throw new Error(json.error ?? "Erro ao carregar fazendas.")
            if (!Array.isArray(json.data) || typeof json.hasMore !== "boolean") {
                throw new Error("Resposta inesperada ao carregar fazendas.")
            }

            const page = json as PaginatedResponse<FazendaItem>
            setFazendas((atuais) => offset === 0 ? page.data : [...atuais, ...page.data])
            setFazendasHasMore(page.hasMore)
            setFazendasCarregadas(true)
        } catch (error) {
            setFazendasErro(error instanceof Error ? error.message : "Erro ao carregar fazendas.")
        } finally {
            setFazendasLoading(false)
            setFazendasLoadingMore(false)
        }
    }, [cliente.id])

    const carregarConsultas = useCallback(async (offset: number) => {
        setConsultasErro(null)
        if (offset === 0) setConsultasLoading(true)
        else setConsultasLoadingMore(true)

        try {
            const params = new URLSearchParams({
                limit: String(DEFAULT_PAGE_SIZE),
                offset: String(offset),
            })
            const res = await fetch(`/api/clientes/${cliente.id}/consultas?${params}`)
            const json = await res.json()
            if (!res.ok) throw new Error(json.error ?? "Erro ao carregar registros de abate.")
            if (!Array.isArray(json.data) || typeof json.hasMore !== "boolean") {
                throw new Error("Resposta inesperada ao carregar registros de abate.")
            }

            const page = json as PaginatedResponse<ConsultaItem>
            setConsultas((atuais) => offset === 0 ? page.data : [...atuais, ...page.data])
            setConsultasHasMore(page.hasMore)
            setConsultasCarregadas(true)
        } catch (error) {
            setConsultasErro(error instanceof Error ? error.message : "Erro ao carregar registros de abate.")
        } finally {
            setConsultasLoading(false)
            setConsultasLoadingMore(false)
        }
    }, [cliente.id])

    useEffect(() => {
        if (abaAtual === "fazendas" && !fazendasCarregadas && !fazendasLoading) {
            // Carrega a lista sob demanda ao abrir a aba, inclusive em acesso direto por URL.
            // eslint-disable-next-line react-hooks/set-state-in-effect
            void carregarFazendas(0)
        }
    }, [abaAtual, carregarFazendas, fazendasCarregadas, fazendasLoading])

    useEffect(() => {
        if (abaAtual === "consultas" && !consultasCarregadas && !consultasLoading) {
            // Carrega o histórico sob demanda ao abrir a aba, inclusive em acesso direto por URL.
            // eslint-disable-next-line react-hooks/set-state-in-effect
            void carregarConsultas(0)
        }
    }, [abaAtual, carregarConsultas, consultasCarregadas, consultasLoading])

    const clienteOptions: ClienteOption[] = useMemo(() => [{
        id: cliente.id,
        nomeProdutor: cliente.nomeProdutor,
        documento: cliente.documento,
        empresa: { nome: cliente.empresa.nome },
    }], [cliente])

    const podeGerenciar = isSuperAdmin || isAdmin

    function linkAba(aba: AbaCliente) {
        return aba === "resumo" ? pathname : `${pathname}?aba=${aba}`
    }

    function atualizarFazendaSalva() {
        setFazendaModalAberta(false)
        setFazendaSelecionada(null)
        void carregarFazendas(0)
        router.refresh()
    }

    async function confirmarDesvinculoFazenda() {
        if (!fazendaParaDesvincular) return

        setDesvinculandoFazenda(true)
        try {
            const response = await fetch(
                `/api/clientes/${cliente.id}/fazendas/${fazendaParaDesvincular.id}`,
                { method: "DELETE" },
            )
            const json = await response.json()
            if (!response.ok) throw new Error(json.error ?? "Erro ao desvincular fazenda.")

            addToast("success", `"${fazendaParaDesvincular.nome}" foi desvinculada.`)
            setFazendaParaDesvincular(null)
            void carregarFazendas(0)
            router.refresh()
        } catch (error) {
            addToast("error", error instanceof Error ? error.message : "Erro ao desvincular fazenda.")
        } finally {
            setDesvinculandoFazenda(false)
        }
    }

    return (
        <div className="bg-background">
            <div className="border-b border-border/60 bg-card/50 px-4 py-4">
                <div className="mx-auto max-w-5xl">
                    <Breadcrumbs
                        className="mb-3"
                        items={[
                            { label: "Painel Administrativo", href: "/admin" },
                            { label: "Configurações", href: "/config/categorias" },
                            { label: "Clientes", href: "/config/clientes" },
                            { label: cliente.nomeProdutor },
                        ]}
                    />
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                            <h1 className="text-xl font-bold text-foreground">{cliente.nomeProdutor}</h1>
                            <p className="mt-1 flex items-center gap-1.5 text-sm text-muted">
                                <Store size={14} />
                                {cliente.empresa.nome}
                            </p>
                        </div>
                        {podeGerenciar && (
                            <button
                                type="button"
                                onClick={() => setClienteModalAberto(true)}
                                className="inline-flex items-center gap-2 rounded-xl border border-border bg-white px-4 py-2.5 text-sm font-semibold text-foreground hover:bg-muted/5"
                            >
                                <Pencil size={15} />
                                Editar cliente
                            </button>
                        )}
                    </div>
                </div>
            </div>

            <div className="mx-auto max-w-5xl px-4 pb-16">
                <nav aria-label="Seções do cliente" className="mt-4 -mx-4 px-4 sm:overflow-x-auto">
                    <div className="grid grid-cols-2 gap-2 sm:flex sm:min-w-max sm:gap-2 sm:border-b sm:border-border">
                        {ABAS.map((aba) => (
                            <Link
                                key={aba.id}
                                href={linkAba(aba.id)}
                                scroll={false}
                                aria-current={abaAtual === aba.id ? "page" : undefined}
                                className={`flex min-h-12 min-w-0 items-center justify-center rounded-xl border px-2 py-2 text-center text-sm font-semibold leading-tight transition-colors sm:justify-start sm:whitespace-nowrap sm:rounded-none sm:border-0 sm:border-b-2 sm:px-3 sm:py-3 sm:text-left ${
                                    abaAtual === aba.id
                                        ? "border-primary/30 bg-primary/5 text-primary sm:border-primary sm:bg-transparent"
                                        : "border-border bg-white text-muted hover:text-foreground sm:border-transparent sm:bg-transparent"
                                }`}
                            >
                                {aba.label}
                                {aba.id === "fazendas" && ` (${cliente._count.fazendas})`}
                                {aba.id === "grupos" && ` (${grupoCount})`}
                                {aba.id === "consultas" && ` (${cliente._count.consultas})`}
                            </Link>
                        ))}
                    </div>
                </nav>

                {abaAtual === "resumo" && (
                    <div className="space-y-5 pt-5">
                        <section aria-label="Resumo dos vínculos" className="grid gap-3 sm:grid-cols-3">
                            <Link href={linkAba("fazendas")} className="rounded-2xl border border-border bg-white p-4 hover:border-primary/40">
                                <div className="flex items-center gap-2 text-sm font-semibold text-muted">
                                    <MapPin size={16} /> Fazendas
                                </div>
                                <p className="mt-2 text-2xl font-bold text-foreground">{cliente._count.fazendas}</p>
                            </Link>
                            <Link href={linkAba("grupos")} className="rounded-2xl border border-border bg-white p-4 hover:border-primary/40">
                                <div className="flex items-center gap-2 text-sm font-semibold text-muted">
                                    <MessagesSquare size={16} /> Grupos de WhatsApp
                                </div>
                                <p className="mt-2 text-2xl font-bold text-foreground">{grupoCount}</p>
                            </Link>
                            <Link href={linkAba("consultas")} className="rounded-2xl border border-border bg-white p-4 hover:border-primary/40">
                                <div className="flex items-center gap-2 text-sm font-semibold text-muted">
                                    <ClipboardList size={16} /> Abates
                                </div>
                                <p className="mt-2 text-2xl font-bold text-foreground">{cliente._count.consultas}</p>
                            </Link>
                        </section>

                        <section aria-labelledby="cliente-dados-titulo" className="rounded-2xl border border-border bg-white p-5">
                            <h2 id="cliente-dados-titulo" className="text-sm font-bold text-foreground">
                                Dados do cliente
                            </h2>
                            <dl className="mt-4 grid gap-4 sm:grid-cols-3">
                                <div>
                                    <dt className="text-xs text-muted">CPF / CNPJ</dt>
                                    <dd className="mt-1 text-sm font-medium">{cliente.documento || "Não informado"}</dd>
                                </div>
                                <div>
                                    <dt className="text-xs text-muted">Empresa</dt>
                                    <dd className="mt-1 text-sm font-medium">{cliente.empresa.nome}</dd>
                                </div>
                                <div>
                                    <dt className="text-xs text-muted">Status</dt>
                                    <dd className="mt-1 text-sm font-medium">{cliente.ativo ? "Ativo" : "Inativo"}</dd>
                                </div>
                            </dl>
                        </section>

                        {cliente._count.fazendas === 0 && (
                            <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed border-border bg-white p-4">
                                <div>
                                    <h2 className="text-sm font-semibold">Nenhuma fazenda vinculada</h2>
                                    <p className="mt-1 text-xs text-muted">Cadastre ou vincule uma propriedade deste cliente.</p>
                                </div>
                                {podeGerenciar && (
                                    <div className="flex flex-wrap gap-2">
                                        <button
                                            type="button"
                                            onClick={() => setFazendasDisponiveisModalAberta(true)}
                                            className="inline-flex items-center gap-1.5 rounded-xl border border-border px-3 py-2 text-xs font-semibold text-foreground"
                                        >
                                            Vincular existente
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setFazendaSelecionada(null)
                                                setFazendaModalAberta(true)
                                            }}
                                            className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3 py-2 text-xs font-semibold text-white"
                                        >
                                            <Plus size={14} /> Nova fazenda
                                        </button>
                                    </div>
                                )}
                            </section>
                        )}
                    </div>
                )}

                {abaAtual === "fazendas" && (
                    <section aria-labelledby="fazendas-titulo" className="pt-5">
                        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                            <div>
                                <h2 id="fazendas-titulo" className="text-base font-bold text-foreground">Fazendas</h2>
                                <p className="mt-1 text-sm text-muted">
                                    Uma fazenda pode estar vinculada a mais de um cliente.
                                </p>
                            </div>
                            {podeGerenciar && (
                                <div className="flex flex-wrap gap-2">
                                    <button
                                        type="button"
                                        onClick={() => setFazendasDisponiveisModalAberta(true)}
                                        className="inline-flex items-center gap-1.5 rounded-xl border border-border px-3 py-2 text-sm font-semibold text-foreground"
                                    >
                                        Vincular existente
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setFazendaSelecionada(null)
                                            setFazendaModalAberta(true)
                                        }}
                                        className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3 py-2 text-sm font-semibold text-white"
                                    >
                                        <Plus size={15} /> Nova fazenda
                                    </button>
                                </div>
                            )}
                        </div>

                        {fazendasLoading ? (
                            <p className="rounded-xl border border-border bg-white p-4 text-sm text-muted">Carregando fazendas...</p>
                        ) : fazendasErro ? (
                            <div role="alert" className="rounded-xl border border-destructive/20 bg-white p-4 text-sm text-destructive">
                                <p>{fazendasErro}</p>
                                <button type="button" onClick={() => void carregarFazendas(0)} className="mt-2 font-semibold">
                                    Tentar novamente
                                </button>
                            </div>
                        ) : fazendas.length === 0 ? (
                            <p className="rounded-xl border border-dashed border-border bg-white p-6 text-center text-sm text-muted">
                                Nenhuma fazenda cadastrada para este cliente.
                            </p>
                        ) : (
                            <ul className="divide-y divide-border rounded-2xl border border-border bg-white">
                                {fazendas.map((fazenda) => (
                                    <li key={fazenda.id} className="flex items-center justify-between gap-4 p-4">
                                        <div className="min-w-0">
                                            <p className="truncate text-sm font-semibold text-foreground">{fazenda.nome}</p>
                                            <p className="mt-1 text-xs text-muted">
                                                {fazenda.cidade
                                                    ? `${fazenda.cidade.nome} / ${fazenda.cidade.estado.uf}`
                                                    : "Localidade não informada"}
                                                {" · "}{fazenda._count.consultas} abate(s)
                                            </p>
                                        </div>
                                        {podeGerenciar && (
                                            <div className="flex shrink-0 items-center gap-1">
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        setFazendaSelecionada(fazenda)
                                                        setFazendaModalAberta(true)
                                                    }}
                                                    className="rounded-lg px-3 py-2 text-xs font-semibold text-primary hover:bg-primary/5"
                                                >
                                                    Editar
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => setFazendaParaDesvincular(fazenda)}
                                                    className="rounded-lg px-3 py-2 text-xs font-semibold text-destructive hover:bg-destructive/5"
                                                >
                                                    Desvincular
                                                </button>
                                            </div>
                                        )}
                                    </li>
                                ))}
                            </ul>
                        )}

                        {fazendasHasMore && !fazendasLoading && (
                            <button
                                type="button"
                                onClick={() => void carregarFazendas(fazendas.length)}
                                disabled={fazendasLoadingMore}
                                className="mt-3 w-full rounded-xl border border-border bg-white py-3 text-sm font-semibold text-muted disabled:opacity-50"
                            >
                                {fazendasLoadingMore ? "Carregando..." : "Carregar mais fazendas"}
                            </button>
                        )}
                    </section>
                )}

                {abaAtual === "grupos" && (
                    <section aria-labelledby="grupos-titulo" className="pt-5">
                        <h2 id="grupos-titulo" className="text-base font-bold text-foreground">Grupos de WhatsApp</h2>
                        <p className="mt-1 text-sm text-muted">
                            Um grupo pode estar vinculado a mais de um cliente.
                        </p>
                        <div className="mt-4 rounded-2xl border border-border bg-white p-4">
                            <GruposWhatsappSection
                                clienteId={cliente.id}
                                onCountChange={setGrupoCount}
                            />
                        </div>
                    </section>
                )}

                {abaAtual === "consultas" && (
                    <section aria-labelledby="consultas-titulo" className="pt-5">
                        <div className="mb-4">
                            <h2 id="consultas-titulo" className="text-base font-bold text-foreground">Abates</h2>
                            <p className="mt-1 text-sm text-muted">Histórico de abates registrados para este cliente.</p>
                        </div>

                        {consultasLoading ? (
                            <p className="rounded-xl border border-border bg-white p-4 text-sm text-muted">Carregando abates...</p>
                        ) : consultasErro ? (
                            <div role="alert" className="rounded-xl border border-destructive/20 bg-white p-4 text-sm text-destructive">
                                <p>{consultasErro}</p>
                                <button type="button" onClick={() => void carregarConsultas(0)} className="mt-2 font-semibold">
                                    Tentar novamente
                                </button>
                            </div>
                        ) : consultas.length === 0 ? (
                            <p className="rounded-xl border border-dashed border-border bg-white p-6 text-center text-sm text-muted">
                                Nenhum abate registrado para este cliente.
                            </p>
                        ) : (
                            <ul className="divide-y divide-border rounded-2xl border border-border bg-white">
                                {consultas.map((consulta) => (
                                    <li key={consulta.id} className="space-y-2 p-4">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <p className="text-sm font-semibold text-foreground">
                                                {formatarData(consulta.dataAbate)} · {consulta.fazenda.nome}
                                            </p>
                                            <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                                                consulta.status === "ENVIADA"
                                                    ? "bg-emerald-50 text-emerald-700"
                                                    : "bg-gray-100 text-gray-600"
                                            }`}>
                                                {consulta.status === "ENVIADA" ? "Enviado" : "Cancelado"}
                                            </span>
                                        </div>
                                        <p className="text-xs text-muted">
                                            {consulta.qtdAnimais} animais · {consulta.categoriaAnimal.nome} · {consulta.frigorifico.nome}
                                        </p>
                                        <p className="text-xs text-muted">
                                            Grupos notificados: {consulta.gruposNotificados.length
                                                ? consulta.gruposNotificados.map((grupo) => grupo.nomeGrupo).join(", ")
                                                : "Nenhum"}
                                        </p>
                                    </li>
                                ))}
                            </ul>
                        )}

                        {consultasHasMore && !consultasLoading && (
                            <button
                                type="button"
                                onClick={() => void carregarConsultas(consultas.length)}
                                disabled={consultasLoadingMore}
                                className="mt-3 w-full rounded-xl border border-border bg-white py-3 text-sm font-semibold text-muted disabled:opacity-50"
                            >
                                {consultasLoadingMore ? "Carregando..." : "Carregar mais abates"}
                            </button>
                        )}
                    </section>
                )}
            </div>

            {clienteModalAberto && (
                <ClienteModal
                    cliente={cliente}
                    empresas={empresas}
                    onClose={() => setClienteModalAberto(false)}
                    onSuccess={() => {
                        addToast("success", "Cliente atualizado.")
                        setClienteModalAberto(false)
                        router.refresh()
                    }}
                />
            )}

            {fazendaModalAberta && (
                <FazendaModal
                    key={fazendaSelecionada?.id ?? `nova-${cliente.id}`}
                    fazenda={fazendaSelecionada}
                    clientes={clienteOptions}
                    estados={estados}
                    clienteIdInicial={cliente.id}
                    onClose={() => {
                        setFazendaModalAberta(false)
                        setFazendaSelecionada(null)
                    }}
                    onSalvo={atualizarFazendaSalva}
                />
            )}

            {fazendasDisponiveisModalAberta && (
                <FazendasDisponiveisModal
                    clienteId={cliente.id}
                    onClose={() => setFazendasDisponiveisModalAberta(false)}
                    onVinculada={() => {
                        setFazendasDisponiveisModalAberta(false)
                        addToast("success", "Fazenda vinculada ao cliente.")
                        void carregarFazendas(0)
                        router.refresh()
                    }}
                />
            )}

            {fazendaParaDesvincular && (
                <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/50 p-4">
                    <section
                        role="alertdialog"
                        aria-modal="true"
                        aria-labelledby="desvincular-fazenda-titulo"
                        className="w-full max-w-sm space-y-4 rounded-2xl bg-white p-5 shadow-xl"
                    >
                        <div>
                            <h2 id="desvincular-fazenda-titulo" className="text-sm font-bold text-foreground">
                                Desvincular fazenda?
                            </h2>
                            <p className="mt-2 text-sm text-muted">
                                A fazenda “{fazendaParaDesvincular.nome}” continuará cadastrada e vinculada aos outros clientes.
                            </p>
                        </div>
                        <div className="flex gap-3">
                            <button
                                type="button"
                                onClick={() => setFazendaParaDesvincular(null)}
                                disabled={desvinculandoFazenda}
                                className="flex-1 rounded-xl border border-border py-2.5 text-sm font-semibold text-muted disabled:opacity-50"
                            >
                                Cancelar
                            </button>
                            <button
                                type="button"
                                onClick={() => void confirmarDesvinculoFazenda()}
                                disabled={desvinculandoFazenda}
                                className="flex-1 rounded-xl bg-destructive py-2.5 text-sm font-semibold text-white disabled:opacity-50"
                            >
                                {desvinculandoFazenda ? "Desvinculando..." : "Desvincular"}
                            </button>
                        </div>
                    </section>
                </div>
            )}

            <ToastList toasts={toasts} />
        </div>
    )
}
