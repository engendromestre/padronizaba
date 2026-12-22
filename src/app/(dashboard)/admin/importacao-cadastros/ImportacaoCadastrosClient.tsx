"use client"

import { PageHeader } from "@/components/layout/PageHeader"
import { Button } from "@/components/ui/form/Button"
import { ToastList } from "@/components/ui/ToastList"
import { useToast } from "@/components/ui/useToast"
import type { PreviaImportacao } from "@/lib/importacao-cadastros-preview"
import { AlertCircle, ArrowDown, CheckCircle2, FileSpreadsheet, Upload } from "lucide-react"
import { ChangeEvent, useMemo, useState } from "react"

interface Empresa {
    id: string
    nome: string
}

interface EscolhasImportacao {
    clientes: Record<string, string>
    grupos: Record<string, string>
    frigorificos: Record<string, string>
}

interface PreviaResponse {
    previa: PreviaImportacao
    arquivo: {
        nome: string
        tamanho: number
        sha256: string
        fingerprint: string
        jaImportado: boolean
    }
}

interface ResultadoImportacao {
    importacaoId: string
    resumo: {
        clientesCriados: number
        clientesReutilizados: number
        gruposCriados: number
        gruposReutilizados: number
        frigorificosCriados: number
        frigorificosReutilizados: number
        vinculosCriados: number
        vinculosIgnorados: number
        linhasComProblemas: number
        avisos: number
    }
}

interface ImportacaoCadastrosClientProps {
    empresas: Empresa[]
    empresaIdInicial: string
    isSuperAdmin: boolean
}

function escolhasIniciais(previa: PreviaImportacao): EscolhasImportacao {
    const clientes = Object.fromEntries(
        previa.clientes.flatMap((item) => {
            if (item.correspondencias.length === 1) {
                return [[item.chave, `existing:${item.correspondencias[0].id}`]]
            }
            return item.correspondencias.length === 0 && !item.requerRevisao
                ? [[item.chave, "create"]]
                : []
        }),
    )
    const grupos = Object.fromEntries(
        previa.grupos.flatMap((item) => {
            const opcoes = item.correspondencias
            if (opcoes.length === 0) return [[item.chave, "skip"]]
            if (item.correspondencias.length !== 1) return []
            const correspondencia = opcoes[0]
            return [[
                item.chave,
                correspondencia.grupoExistente
                    ? `existing:${correspondencia.cacheId}`
                    : `create:${correspondencia.cacheId}`,
            ]]
        }),
    )
    const frigorificos = Object.fromEntries(
        previa.frigorificos.flatMap((item) => {
            if (item.correspondencias.length === 1) {
                return [[item.chave, `existing:${item.correspondencias[0].id}`]]
            }
            if (item.correspondencias.length > 0) return []
            if (item.cidades.length === 0) return [[item.chave, "skip"]]
            if (item.cidades.length !== 1) return []
            return [[item.chave, `create:${item.cidades[0].id}`]]
        }),
    )
    return { clientes, grupos, frigorificos }
}

function Secao({
    id,
    titulo,
    resumo,
    children,
}: {
    id?: string
    titulo: string
    resumo: string
    children: React.ReactNode
}) {
    return (
        <section id={id} className="scroll-mt-4 rounded-2xl border border-border bg-card p-4 sm:p-5">
            <div className="mb-4">
                <h2 className="text-sm font-bold text-foreground">{titulo}</h2>
                <p className="mt-1 text-xs text-muted">{resumo}</p>
            </div>
            {children}
        </section>
    )
}

function Escolha({
    value,
    onChange,
    children,
    label,
}: {
    value: string
    onChange: (value: string) => void
    children: React.ReactNode
    label: string
}) {
    return (
        <label className="block min-w-0">
            <span className="sr-only">{label}</span>
            <select
                value={value}
                onChange={(event) => onChange(event.target.value)}
                className="min-h-11 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground"
            >
                {children}
            </select>
        </label>
    )
}

export function ImportacaoCadastrosClient({
    empresas,
    empresaIdInicial,
    isSuperAdmin,
}: ImportacaoCadastrosClientProps) {
    const [empresaId, setEmpresaId] = useState(empresaIdInicial)
    const [arquivo, setArquivo] = useState<File | null>(null)
    const [previaResponse, setPreviaResponse] = useState<PreviaResponse | null>(null)
    const [escolhas, setEscolhas] = useState<EscolhasImportacao>({
        clientes: {},
        grupos: {},
        frigorificos: {},
    })
    const [revisaoConfirmada, setRevisaoConfirmada] = useState(false)
    const [resultado, setResultado] = useState<ResultadoImportacao | null>(null)
    const [gerandoPrevia, setGerandoPrevia] = useState(false)
    const [confirmando, setConfirmando] = useState(false)
    const [apenasPendentes, setApenasPendentes] = useState(true)
    const [inputKey, setInputKey] = useState(0)
    const { toasts, addToast } = useToast()

    const previa = previaResponse?.previa ?? null
    const problemas = previa?.problemas ?? []
    const erros = problemas.filter((problema) => problema.severidade === "erro")
    const avisos = problemas.filter((problema) => problema.severidade === "aviso")
    const pendenciasPorTipo = useMemo(() => {
        if (!previa) return { clientes: 0, grupos: 0, frigorificos: 0, total: 0 }
        const clientes = previa.clientes.filter(
            (item) => (item.correspondencias.length > 0 || item.requerRevisao) && !escolhas.clientes[item.chave],
        ).length
        const grupos = previa.grupos.filter((item) => {
            const temOpcao = item.correspondencias.length > 0
            return temOpcao && !escolhas.grupos[item.chave]
        }).length
        const frigorificos = previa.frigorificos.filter((item) => {
            const exigeEscolha = item.correspondencias.length > 0 || item.cidades.length > 1
            return exigeEscolha && !escolhas.frigorificos[item.chave]
        }).length
        return {
            clientes,
            grupos,
            frigorificos,
            total: clientes + grupos + frigorificos,
        }
    }, [previa, escolhas])
    const pendencias = pendenciasPorTipo.total

    function atualizarEscolha(
        entidade: keyof EscolhasImportacao,
        chave: string,
        valor: string,
    ) {
        setEscolhas((current) => ({
            ...current,
            [entidade]: { ...current[entidade], [chave]: valor },
        }))
        setRevisaoConfirmada(false)
    }

    function selecionarArquivo(event: ChangeEvent<HTMLInputElement>) {
        setArquivo(event.target.files?.[0] ?? null)
        setPreviaResponse(null)
        setResultado(null)
        setRevisaoConfirmada(false)
    }

    function irParaSecao(id: string) {
        document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" })
    }

    function irParaProximaPendencia() {
        const proxima = [
            ["pendencias-clientes", pendenciasPorTipo.clientes],
            ["pendencias-grupos", pendenciasPorTipo.grupos],
            ["pendencias-frigorificos", pendenciasPorTipo.frigorificos],
        ].find(([, total]) => Number(total) > 0)
        if (proxima) irParaSecao(String(proxima[0]))
    }

    async function gerarPrevia() {
        if (!arquivo) {
            addToast("error", "Selecione o arquivo .xlsx exportado do Google Sheets.")
            return
        }
        if (!empresaId) {
            addToast("error", "Selecione a empresa de destino.")
            return
        }

        setGerandoPrevia(true)
        setPreviaResponse(null)
        setResultado(null)
        try {
            const formData = new FormData()
            formData.append("arquivo", arquivo)
            formData.append("empresaId", empresaId)
            const response = await fetch("/api/admin/importacao-cadastros/preview", {
                method: "POST",
                body: formData,
            })
            const json = await response.json()
            if (!response.ok) throw new Error(json.error ?? "Erro ao gerar a prévia.")
            const data = json as PreviaResponse
            setPreviaResponse(data)
            setEscolhas(escolhasIniciais(data.previa))
            setApenasPendentes(true)
            setRevisaoConfirmada(false)
        } catch (error) {
            addToast("error", error instanceof Error ? error.message : "Não foi possível gerar a prévia.")
        } finally {
            setGerandoPrevia(false)
        }
    }

    async function confirmarImportacao() {
        if (!arquivo || !previaResponse || !revisaoConfirmada || pendencias > 0) return
        setConfirmando(true)
        try {
            const formData = new FormData()
            formData.append("arquivo", arquivo)
            formData.append("empresaId", empresaId)
            formData.append("sha256", previaResponse.arquivo.sha256)
            formData.append("fingerprint", previaResponse.arquivo.fingerprint)
            formData.append("escolhas", JSON.stringify(escolhas))
            const response = await fetch("/api/admin/importacao-cadastros/confirm", {
                method: "POST",
                body: formData,
            })
            const json = await response.json()
            if (!response.ok) throw new Error(json.error ?? "Erro ao importar cadastros.")
            setResultado(json as ResultadoImportacao)
            setPreviaResponse(null)
            setArquivo(null)
            setInputKey((current) => current + 1)
            setRevisaoConfirmada(false)
        } catch (error) {
            addToast("error", error instanceof Error ? error.message : "Não foi possível concluir a importação.")
        } finally {
            setConfirmando(false)
        }
    }

    const clientesNovos = previa?.clientes.filter(
        (item) => item.correspondencias.length === 0 && !item.requerRevisao,
    ).length ?? 0
    const gruposSemCorrespondencia = previa?.grupos.filter((item) => item.correspondencias.length === 0).length ?? 0
    const frigorificosSemCidade = previa?.frigorificos.filter((item) => item.cidades.length === 0).length ?? 0
    const podeConfirmar = !!previaResponse
        && pendencias === 0
        && revisaoConfirmada
        && !confirmando

    return (
        <div className="bg-background">
            <PageHeader
                title="Importar cadastros"
                subtitle="Carregue dados do Google Sheets com validação antes de gravar."
            />

            <div className="mx-auto max-w-5xl space-y-4 px-4 py-5 pb-10">
                <div className="rounded-2xl border border-primary/20 bg-primary/5 p-4 text-sm text-foreground">
                    Exporte a planilha completa do Google Sheets como arquivo <strong>.xlsx</strong>. A importação não
                    altera registros existentes; a prévia permite escolher correspondências ou ignorar linhas.
                    Usuários, configurações e dados financeiros não fazem parte desta carga.
                </div>

                <section className="rounded-2xl border border-border bg-card p-4 sm:p-5">
                    <div className="mb-4 flex items-center gap-3">
                        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                            <FileSpreadsheet size={19} aria-hidden="true" />
                        </div>
                        <div>
                            <h2 className="text-sm font-bold text-foreground">Arquivo e destino</h2>
                            <p className="text-xs text-muted">Somente .xlsx, até 5 MB.</p>
                        </div>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                        <label className="block space-y-1.5">
                            <span className="text-xs font-semibold text-foreground">Planilha .xlsx</span>
                            <input
                                key={inputKey}
                                type="file"
                                accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                                onChange={selecionarArquivo}
                                className="block min-h-11 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-primary/10 file:px-3 file:py-1 file:text-xs file:font-semibold file:text-primary"
                            />
                        </label>

                        <label className="block space-y-1.5">
                            <span className="text-xs font-semibold text-foreground">Empresa de destino</span>
                            {isSuperAdmin ? (
                                <select
                                    value={empresaId}
                                    onChange={(event) => {
                                        setEmpresaId(event.target.value)
                                        setPreviaResponse(null)
                                    }}
                                    className="min-h-11 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm"
                                >
                                    <option value="">Selecione uma empresa</option>
                                    {empresas.map((empresa) => (
                                        <option key={empresa.id} value={empresa.id}>{empresa.nome}</option>
                                    ))}
                                </select>
                            ) : (
                                <div className="flex min-h-11 items-center rounded-xl border border-border bg-muted/5 px-3 text-sm text-foreground">
                                    {empresas.find((empresa) => empresa.id === empresaId)?.nome ?? "Empresa vinculada"}
                                </div>
                            )}
                        </label>
                    </div>

                    <div className="mt-4 flex justify-end">
                        <Button
                            onClick={gerarPrevia}
                            loading={gerandoPrevia}
                            disabled={!arquivo || !empresaId}
                            icon={Upload}
                        >
                            Gerar prévia
                        </Button>
                    </div>
                </section>

                {resultado && (
                    <section role="status" className="rounded-2xl border border-green-200 bg-green-50 p-4 text-sm text-green-900">
                        <div className="flex items-center gap-2 font-bold">
                            <CheckCircle2 size={18} />
                            Importação concluída
                        </div>
                        <p className="mt-2">
                            Clientes: {resultado.resumo.clientesCriados} novos, {resultado.resumo.clientesReutilizados} reutilizados.
                            {" "}Grupos: {resultado.resumo.gruposCriados} novos, {resultado.resumo.gruposReutilizados} reutilizados.
                            {" "}Frigoríficos: {resultado.resumo.frigorificosCriados} novos, {resultado.resumo.frigorificosReutilizados} reutilizados.
                        </p>
                        <p className="mt-1">
                            Vínculos criados: {resultado.resumo.vinculosCriados}; não criados: {resultado.resumo.vinculosIgnorados}.
                            {" "}Linhas inválidas: {resultado.resumo.linhasComProblemas}; avisos: {resultado.resumo.avisos}.
                        </p>
                    </section>
                )}

                {previa && (
                    <>
                        <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                            {[
                                ["Clientes", previa.clientes.length],
                                ["Grupos", previa.grupos.length],
                                ["Vínculos", previa.vinculos.length],
                                ["Frigoríficos", previa.frigorificos.length],
                            ].map(([label, total]) => (
                                <div key={label} className="rounded-2xl border border-border bg-card p-4">
                                    <p className="text-xs text-muted">{label}</p>
                                    <p className="mt-1 text-xl font-bold text-foreground">{total}</p>
                                </div>
                            ))}
                        </section>

                        <section className="sticky top-2 z-10 rounded-2xl border border-amber-200 bg-amber-50 p-4 shadow-sm">
                            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                                <div>
                                    <p className="flex items-center gap-2 text-sm font-bold text-amber-950">
                                        <AlertCircle size={17} />
                                        {pendencias > 0
                                            ? `${pendencias} correspondência(s) aguardando decisão`
                                            : "Todas as correspondências foram resolvidas"}
                                    </p>
                                    <p className="mt-1 text-xs text-amber-900">
                                        Clientes: {pendenciasPorTipo.clientes} · Grupos: {pendenciasPorTipo.grupos} · Frigoríficos: {pendenciasPorTipo.frigorificos}
                                    </p>
                                </div>
                                <div className="flex flex-wrap gap-2">
                                    {[
                                        ["Clientes", "pendencias-clientes", pendenciasPorTipo.clientes],
                                        ["Grupos", "pendencias-grupos", pendenciasPorTipo.grupos],
                                        ["Frigoríficos", "pendencias-frigorificos", pendenciasPorTipo.frigorificos],
                                    ].map(([label, id, total]) => (
                                        <button
                                            key={String(id)}
                                            type="button"
                                            disabled={Number(total) === 0}
                                            onClick={() => irParaSecao(String(id))}
                                            className="rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 disabled:opacity-40"
                                        >
                                            {label}: {total}
                                        </button>
                                    ))}
                                    {pendencias > 0 && (
                                        <Button type="button" onClick={irParaProximaPendencia} icon={ArrowDown}>
                                            Próxima pendência
                                        </Button>
                                    )}
                                </div>
                            </div>
                            <label className="mt-3 flex cursor-pointer items-center gap-2 text-xs font-semibold text-amber-900">
                                <input
                                    type="checkbox"
                                    checked={apenasPendentes}
                                    onChange={(event) => setApenasPendentes(event.target.checked)}
                                    className="h-4 w-4 accent-primary"
                                />
                                Mostrar somente itens que precisam de decisão
                            </label>
                        </section>

                        {previaResponse?.arquivo.jaImportado && (
                            <div role="status" className="rounded-2xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-900">
                                Este arquivo já foi processado. Somente grupos, clientes e vínculos que ainda estiverem
                                pendentes serão criados ou ativados.
                            </div>
                        )}

                        <Secao
                            id="pendencias-clientes"
                            titulo="Clientes e produtores"
                            resumo={`${clientesNovos} sem correspondência serão criados automaticamente. Nomes repetidos e seus IDs foram consolidados em um único cliente.`}
                        >
                            {previa.clientes.some((item) => item.correspondencias.length > 0 || item.requerRevisao) ? (
                                <div className="space-y-3">
                                    {previa.clientes
                                        .filter((item) => item.correspondencias.length > 0 || item.requerRevisao)
                                        .filter((item) => !apenasPendentes || !escolhas.clientes[item.chave])
                                        .map((item) => (
                                        <div key={item.chave} className={`grid gap-3 rounded-xl border p-3 sm:grid-cols-[1fr_1fr] sm:items-center ${escolhas.clientes[item.chave] ? "border-border/70" : "border-amber-300 bg-amber-50/50 ring-1 ring-amber-200"}`}>
                                            <div className="min-w-0">
                                                <p className="truncate text-sm font-semibold text-foreground">{item.nome}</p>
                                                <p className="text-xs text-muted">ID da planilha: {item.idOrigem}</p>
                                                {item.correspondencias.length > 0 ? (
                                                    <p className="mt-1 text-xs text-muted">
                                                        Correspondências: {item.correspondencias.map((match) =>
                                                            `${match.nome}${match.documento ? ` · ${match.documento}` : ""}${match.ativo ? "" : " · inativo"}`,
                                                        ).join("; ")}
                                                    </p>
                                                ) : (
                                                    <p className="mt-1 text-xs text-amber-700">Nome repetido na planilha; confirme se é um cadastro distinto.</p>
                                                )}
                                            </div>
                                            <Escolha
                                                label={`Ação para cliente ${item.nome}`}
                                                value={escolhas.clientes[item.chave] ?? ""}
                                                onChange={(value) => atualizarEscolha("clientes", item.chave, value)}
                                            >
                                                <option value="">Escolha: reutilizar, criar ou ignorar</option>
                                                <option value="create">Criar como novo</option>
                                                {item.correspondencias.map((match) => (
                                                    <option key={match.id} value={`existing:${match.id}`}>
                                                        Reutilizar: {match.nome}{match.ativo ? "" : " (inativo)"}
                                                    </option>
                                                ))}
                                                <option value="skip">Ignorar cliente e vínculos</option>
                                            </Escolha>
                                        </div>
                                    ))}
                                    {apenasPendentes && pendenciasPorTipo.clientes === 0 && (
                                        <p className="flex items-center gap-2 rounded-xl bg-green-50 p-3 text-sm text-green-800">
                                            <CheckCircle2 size={16} /> Nenhuma decisão de cliente pendente.
                                        </p>
                                    )}
                                </div>
                            ) : (
                                <p className="text-sm text-muted">Nenhuma correspondência exata por nome foi encontrada.</p>
                            )}
                        </Secao>

                        <Secao
                            id="pendencias-grupos"
                            titulo="Grupos de WhatsApp"
                            resumo="Grupos encontrados no cache serão habilitados e ativados automaticamente antes dos vínculos serem criados."
                        >
                            <div className="mb-3 rounded-xl bg-muted/5 p-3 text-xs text-muted">
                                {gruposSemCorrespondencia} grupo(s) não encontrados no cache sincronizado serão ignorados.
                                Sincronize os grupos ausentes em Configurações → Grupos de WhatsApp antes de gerar a prévia.
                            </div>
                            <div className="space-y-3">
                                {previa.grupos
                                    .filter((item) => item.correspondencias.length > 0)
                                    .filter((item) => !apenasPendentes || !escolhas.grupos[item.chave])
                                    .map((item) => (
                                    <div key={item.chave} className={`grid gap-3 rounded-xl border p-3 sm:grid-cols-[1fr_1fr] sm:items-center ${escolhas.grupos[item.chave] ? "border-border/70" : "border-amber-300 bg-amber-50/50 ring-1 ring-amber-200"}`}>
                                        <div className="min-w-0">
                                            <p className="truncate text-sm font-semibold text-foreground">{item.nome}</p>
                                            <p className="text-xs text-muted">Estado informado: {item.estado ?? "não informado"}</p>
                                            <p className="mt-1 text-xs text-muted">
                                                {item.correspondencias.map((match) => {
                                                    if (match.grupoExistente?.excluido) return `${match.nomeGrupo} (será restaurado)`
                                                    if (match.grupoExistente && !match.grupoExistente.ativo) return `${match.nomeGrupo} (será ativado)`
                                                    if (!match.visivelParaVinculo) return `${match.nomeGrupo} (será habilitado)`
                                                    if (match.grupoExistente) return `${match.nomeGrupo} (já cadastrado)`
                                                    return `${match.nomeGrupo} (disponível)`
                                                }).join("; ")}
                                            </p>
                                        </div>
                                        <Escolha
                                            label={`Ação para grupo ${item.nome}`}
                                            value={escolhas.grupos[item.chave] ?? ""}
                                            onChange={(value) => atualizarEscolha("grupos", item.chave, value)}
                                        >
                                            <option value="">Escolha um grupo sincronizado</option>
                                            {item.correspondencias.map((match) => {
                                                const action = match.grupoExistente
                                                    ? `existing:${match.cacheId}`
                                                    : `create:${match.cacheId}`
                                                const label = match.grupoExistente
                                                    ? `Ativar e reutilizar: ${match.nomeGrupo}`
                                                    : `Ativar e criar: ${match.nomeGrupo}`
                                                return <option key={match.cacheId} value={action}>{label}</option>
                                            })}
                                            <option value="skip">Ignorar grupo e vínculos</option>
                                        </Escolha>
                                    </div>
                                ))}
                                {apenasPendentes && pendenciasPorTipo.grupos === 0 && (
                                    <p className="flex items-center gap-2 rounded-xl bg-green-50 p-3 text-sm text-green-800">
                                        <CheckCircle2 size={16} /> Nenhuma decisão de grupo pendente.
                                    </p>
                                )}
                                {previa.grupos.every((item) => item.correspondencias.length === 0) && (
                                    <p className="text-sm text-muted">Nenhum grupo foi localizado no cache sincronizado.</p>
                                )}
                            </div>
                        </Secao>

                        <Secao
                            id="pendencias-frigorificos"
                            titulo="Frigoríficos"
                            resumo={`${frigorificosSemCidade} item(ns) dependem de uma cidade/UF ainda não cadastrada em Localização.`}
                        >
                            <div className="space-y-3">
                                {previa.frigorificos
                                    .filter((item) => !apenasPendentes || !escolhas.frigorificos[item.chave])
                                    .map((item) => {
                                    const options = [
                                        ...item.correspondencias.map((match) => ({
                                            value: `existing:${match.id}`,
                                            label: `Reutilizar: ${match.nome}`,
                                        })),
                                        ...item.cidades.map((cidade) => ({
                                            value: `create:${cidade.id}`,
                                            label: `Criar em ${cidade.nome} - ${cidade.uf}`,
                                        })),
                                    ]
                                    const bloqueado = options.length === 0
                                    return (
                                        <div key={item.chave} className={`grid gap-3 rounded-xl border p-3 sm:grid-cols-[1fr_1fr] sm:items-center ${escolhas.frigorificos[item.chave] ? "border-border/70" : "border-amber-300 bg-amber-50/50 ring-1 ring-amber-200"}`}>
                                            <div className="min-w-0">
                                                <p className="truncate text-sm font-semibold text-foreground">{item.nome}</p>
                                                <p className="text-xs text-muted">{item.cidade} - {item.uf}</p>
                                                {bloqueado && (
                                                    <p className="mt-1 text-xs text-amber-700">
                                                        Cadastre a cidade em Configurações → Localização antes de importar.
                                                    </p>
                                                )}
                                            </div>
                                            <Escolha
                                                label={`Ação para frigorífico ${item.nome}`}
                                                value={escolhas.frigorificos[item.chave] ?? ""}
                                                onChange={(value) => atualizarEscolha("frigorificos", item.chave, value)}
                                            >
                                                <option value="">{bloqueado ? "Sem cidade correspondente" : "Escolha a ação"}</option>
                                                {options.map((option) => (
                                                    <option key={option.value} value={option.value}>{option.label}</option>
                                                ))}
                                                <option value="skip">Ignorar frigorífico</option>
                                            </Escolha>
                                        </div>
                                    )
                                })}
                                {apenasPendentes && pendenciasPorTipo.frigorificos === 0 && (
                                    <p className="flex items-center gap-2 rounded-xl bg-green-50 p-3 text-sm text-green-800">
                                        <CheckCircle2 size={16} /> Nenhuma decisão de frigorífico pendente.
                                    </p>
                                )}
                            </div>
                        </Secao>

                        <Secao
                            titulo="Vínculos cliente–grupo"
                            resumo={`${previa.vinculos.length} associação(ões) serão criadas somente quando cliente e grupo forem resolvidos acima. Vínculos já existentes serão preservados.`}
                        >
                            <details className="text-sm">
                                <summary className="cursor-pointer font-semibold text-primary">
                                    Conferir associações da planilha
                                </summary>
                                <ul className="mt-3 max-h-72 space-y-1 overflow-y-auto rounded-xl bg-muted/5 p-3 text-xs text-muted">
                                    {previa.vinculos.map((vinculo) => (
                                        <li key={vinculo.chave}>
                                            {vinculo.nomeCliente || `Cliente ID ${vinculo.idClienteOrigem}`} → {vinculo.nomeGrupo}
                                            {vinculo.isentoComplementoTaxaMin ? " · isento" : ""}
                                        </li>
                                    ))}
                                </ul>
                            </details>
                        </Secao>

                        {problemas.length > 0 && (
                            <Secao
                                titulo="Validação da planilha"
                                resumo={`${erros.length} linha(s) inválida(s) serão ignoradas; ${avisos.length} aviso(s) não bloqueante(s) foram encontrados.`}
                            >
                                {erros.length > 0 && (
                                    <ul className="mb-3 max-h-56 space-y-2 overflow-y-auto text-xs text-destructive">
                                        {erros.slice(0, 100).map((problema, index) => (
                                            <li key={`erro:${problema.aba}:${problema.linha}:${index}`}>
                                                {problema.aba}, linha {problema.linha}: {problema.mensagem}
                                            </li>
                                        ))}
                                        {erros.length > 100 && <li>Mais {erros.length - 100} erro(s) não exibido(s).</li>}
                                    </ul>
                                )}
                                {avisos.length > 0 && (
                                    <details className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                                        <summary className="cursor-pointer font-semibold">
                                            Exibir avisos não bloqueantes ({avisos.length})
                                        </summary>
                                        <ul className="mt-3 max-h-56 space-y-2 overflow-y-auto">
                                            {avisos.slice(0, 100).map((aviso, index) => (
                                                <li key={`aviso:${aviso.aba}:${aviso.linha}:${index}`}>
                                                    {aviso.aba}, linha {aviso.linha}: {aviso.mensagem}
                                                </li>
                                            ))}
                                            {avisos.length > 100 && <li>Mais {avisos.length - 100} aviso(s) não exibido(s).</li>}
                                        </ul>
                                    </details>
                                )}
                            </Secao>
                        )}

                        {pendencias > 0 && (
                            <div role="alert" className="flex gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                                <AlertCircle size={18} className="mt-0.5 shrink-0" />
                                Resolva ou ignore as {pendencias} correspondência(s) pendente(s) antes de confirmar.
                            </div>
                        )}

                        <section className="space-y-3 rounded-2xl border border-border bg-card p-4 sm:p-5">
                            <label className="flex cursor-pointer items-start gap-3 text-sm text-foreground">
                                <input
                                    type="checkbox"
                                    checked={revisaoConfirmada}
                                    onChange={(event) => setRevisaoConfirmada(event.target.checked)}
                                    className="mt-0.5 h-4 w-4 accent-primary"
                                />
                                <span>
                                    Revisei as correspondências. Entendo que linhas ignoradas, grupos sem ID sincronizado
                                    e frigoríficos sem cidade cadastrada não serão importados.
                                </span>
                            </label>
                            <div className="flex justify-end">
                                <Button
                                    onClick={confirmarImportacao}
                                    loading={confirmando}
                                    disabled={!podeConfirmar}
                                >
                                    Confirmar importação
                                </Button>
                            </div>
                        </section>
                    </>
                )}
            </div>
            <ToastList toasts={toasts} />
        </div>
    )
}
