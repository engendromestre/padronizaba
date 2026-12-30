"use client"

import { ComboboxField, Input, SelectField } from "@/components/ui/form"
import { FazendaIdentificacao, opcoesFazendas } from "@/lib/fazendas"
import { GrupoConsulta, localizarGrupoConsulta } from "@/lib/grupos-consulta"
import { FazendaLocal } from "@/lib/offline/fazendasDb"
import { Localidades } from "@/lib/offline/localidadesDb"
import { ConsultaForm } from "@/lib/schemas/consulta"
import { Plus, Trash2 } from "lucide-react"; // Ícones para adicionar e remover
import { useRef, useState } from "react"
import { useFormContext } from "react-hook-form"
import { NovaFazendaDialog } from "./NovaFazendaDialog"

interface Cliente {
  id: string
  nomeProdutor: string
  documento?: string | null
  fazendas: FazendaIdentificacao[]
  grupos: { id: string; nomeGrupo: string; groupIdWhatsapp: string }[]
}

interface Frigorifico {
  id: string
  nome: string
  cidade: { nome: string; estado: { uf: string } }
}

interface CategoriaAnimal {
  id: string
  nome: string
}

interface Props {
  clientes: Cliente[]
  frigorificos: Frigorifico[]
  categorias: CategoriaAnimal[]
  gruposParceria: GrupoConsulta[]
  usuarioId: string
  localidades: Localidades
  avisoLocalidades: string
  onFazendaSalva: (fazenda: FazendaLocal) => void
}

export function Etapa1Identificacao({ clientes, frigorificos, categorias, gruposParceria, usuarioId, localidades, avisoLocalidades, onFazendaSalva }: Props) {
  const { register, watch, setValue, formState: { errors } } = useFormContext<ConsultaForm>()
  const [cadastrandoFazenda, setCadastrandoFazenda] = useState(false)
  const botaoNovaFazenda = useRef<HTMLButtonElement>(null)

  const clienteId = watch("clienteId")
  const gruposSelecionados: string[] = watch("grupoWhatsappId") || []

  const clienteSelecionado = clientes.find((c) => c.id === clienteId)
  const opcoesDaFazenda = opcoesFazendas(clienteSelecionado?.fazendas ?? [])
  const fazendaSelecionada = opcoesDaFazenda.find((f) => f.value === watch("fazendaId"))

  // 1. REGRA: Auto-seleção do primeiro grupo ao trocar o cliente
  const handleClienteChange = (id: string) => {
    setValue("clienteId", id)
    setValue("fazendaId", "")

    const novoCliente = clientes.find(c => c.id === id)
    const grupoPadrao = gruposParceria.find((grupo) =>
      grupo.groupIdWhatsapp === novoCliente?.grupos[0]?.groupIdWhatsapp
    )
    if (grupoPadrao) {
      // Já deixa marcado por padrão o primeiro grupo do cliente selecionado
      setValue("grupoWhatsappId", [grupoPadrao.id])
    } else {
      setValue("grupoWhatsappId", [])
    }
  }

  // 2. Lógica para adicionar um grupo à lista de selecionados
  const handleAddGrupo = (idAdicionado: string) => {
    if (!idAdicionado) return

    if (!gruposSelecionados.includes(idAdicionado)) {
      setValue("grupoWhatsappId", [...gruposSelecionados, idAdicionado])
    }
  }

  // 3. Lógica para remover um grupo da lista
  const handleRemoveGrupo = (idParaRemover: string) => {
    setValue(
      "grupoWhatsappId",
      gruposSelecionados.filter(id => id !== idParaRemover)
    )
  }

  // Descobre os dados completos de TODOS os grupos que estão selecionados no momento
  const gruposPorId = new Map(gruposParceria.map((grupo) => [
    grupo.id, { ...grupo, donos: [] as string[] },
  ]))
  const gruposPorWhatsapp = new Map([...gruposPorId.values()].map((grupo) => [grupo.groupIdWhatsapp, grupo]))
  for (const cliente of clientes) {
    for (const grupo of cliente.grupos) {
      gruposPorWhatsapp.get(grupo.groupIdWhatsapp)?.donos.push(cliente.nomeProdutor)
    }
  }
  const todosOsGruposDoSistema = [...gruposPorId.values()]
  const gruposVinculados = clientes.flatMap((cliente) => cliente.grupos)
  const localizarGrupo = (id: string) => localizarGrupoConsulta(id, todosOsGruposDoSistema, gruposVinculados)
  const cardsParaExibir = gruposSelecionados.flatMap((id) => {
    const grupo = localizarGrupo(id)
    return grupo ? [{ ...grupo, idSelecionado: id }] : []
  })
  const gruposIndisponiveis = gruposSelecionados.filter((id) => !localizarGrupo(id))

  // Lista de opções para o Dropdown de Parceria (Grupos do sistema que AINDA NÃO foram selecionados)
  const whatsappsSelecionados = new Set(cardsParaExibir.map((grupo) => grupo.groupIdWhatsapp))
  const gruposDisponiveisParaAdicionar = todosOsGruposDoSistema.filter((grupo) => !whatsappsSelecionados.has(grupo.groupIdWhatsapp))

  return (
    <div className="space-y-5 animate-in fade-in slide-in-from-bottom-2 duration-300">
      {/* Cliente / Produtor */}
      <ComboboxField
        label="Cliente / Produtor"
        value={clienteId ?? ""}
        onChange={handleClienteChange}
        error={errors.clienteId}
        required
        placeholder="Buscar ou selecionar cliente"
        emptyMessage="Nenhum cliente disponível."
        options={clientes.filter((c) => c.grupos.length > 0).map((c) => ({
          value: c.id,
          label: c.nomeProdutor,
          sublabel: c.documento ?? undefined,
        }))}
      />

      {/* Fazenda Origem */}
      {clienteSelecionado && (
        <div className="space-y-2">
          <ComboboxField
            label="Fazenda Origem"
            value={watch("fazendaId") ?? ""}
            onChange={(id) => setValue("fazendaId", id, { shouldValidate: true })}
            error={errors.fazendaId}
            required
            placeholder="Buscar ou selecionar fazenda"
            emptyMessage="Nenhuma fazenda disponível. Cadastre uma nova."
            options={opcoesDaFazenda}
            wrapOptions
          />
          {fazendaSelecionada && (
            <p className="text-xs text-muted break-words">{fazendaSelecionada.sublabel}</p>
          )}
          <button ref={botaoNovaFazenda} type="button" onClick={() => setCadastrandoFazenda(true)} className="inline-flex items-center gap-1 rounded-lg px-2 py-2 text-sm font-semibold text-primary">
            <Plus size={16} /> Nova fazenda
          </button>
          {cadastrandoFazenda && (
            <NovaFazendaDialog
              cliente={clienteSelecionado}
              usuarioId={usuarioId}
              localidades={localidades}
              avisoLocalidades={avisoLocalidades}
              onClose={() => {
                setCadastrandoFazenda(false)
                requestAnimationFrame(() => botaoNovaFazenda.current?.focus())
              }}
              onSalvo={(fazenda) => {
                onFazendaSalva(fazenda)
                setValue("fazendaId", fazenda.id, { shouldValidate: true })
              }}
            />
          )}
        </div>
      )}

      {/* GRUPOS DE WHATSAPP */}
      {clienteSelecionado && (
        <div className="space-y-3">
          <label className="text-[10px] font-bold text-data-label uppercase tracking-wider ml-1">
            Grupos de Notificação (WhatsApp)
          </label>

          {/* Lista de Cards: SÓ exibe quem estiver ativamente selecionado */}
          <div className="space-y-2">
            {cardsParaExibir.map((grupo) => (
              <div
                key={grupo.idSelecionado}
                className="flex items-center justify-between p-4 rounded-xl border border-primary bg-primary/5 text-primary shadow-sm animate-in zoom-in-95 duration-150"
              >
                <div className="flex flex-col">
                  <span className="text-sm font-bold text-slate-900">{grupo.nomeGrupo}</span>
                  {grupo.donos.length > 0 && <span className="text-xs text-muted">Produtores: {grupo.donos.join(", ")}</span>}
                </div>

                {/* Botão de excluir o card da visualização (Fat finger friendly) */}
                <button
                  type="button"
                  onClick={() => handleRemoveGrupo(grupo.idSelecionado)}
                  className="p-2 text-destructive hover:bg-destructive/10 rounded-lg transition-colors"
                >
                  <Trash2 size={16} />
                </button>
              </div>
            ))}
          </div>

          {gruposIndisponiveis.length > 0 && (
            <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
              <p>Um ou mais grupos selecionados não estão disponíveis.</p>
              <button type="button" className="mt-2 font-semibold underline" onClick={() => setValue("grupoWhatsappId", gruposSelecionados.filter((id) => localizarGrupo(id)), { shouldValidate: true })}>
                Remover grupos indisponíveis
              </button>
            </div>
          )}

          <ComboboxField
            label=""
            value=""
            onChange={handleAddGrupo}
            placeholder="+ Incluir grupo de parceria para disparo"
            emptyMessage="Nenhum outro grupo habilitado disponível."
            options={gruposDisponiveisParaAdicionar.map(g => ({
              value: g.id,
              label: g.donos.length > 0
                ? `${g.nomeGrupo} (Produtor${g.donos.length > 1 ? "es" : ""}: ${g.donos.join(", ")})`
                : g.nomeGrupo,
            }))}
            className="border-dashed border-primary/40 bg-primary/5 text-primary"
          />

          {errors.grupoWhatsappId && (
            <p className="text-primary-700 text-[10px] font-bold mt-1 ml-1">{String(errors.grupoWhatsappId.message)}</p>
          )}
        </div>
      )}

      <ComboboxField
        label="Frigorífico"
        value={watch("frigorificoId") ?? ""}
        onChange={(id) => setValue("frigorificoId", id, { shouldValidate: true })}
        error={errors.frigorificoId}
        required
        placeholder="Buscar ou selecionar frigorífico"
        options={frigorificos.map((f) => ({
          value: f.id,
          label: `${f.nome} — ${f.cidade.nome}/${f.cidade.estado.uf}`
        }))}
      />

      {/* Categoria e Data - Use apenas a grid para posicionamento */}
      <div className="grid grid-cols-2 gap-4">
        <SelectField
          label="Categoria"
          registration={register("categoriaAnimalId")}
          error={errors.categoriaAnimalId}
          required
          options={categorias.map((c) => ({ value: c.id, label: c.nome }))}
        />

        <Input
          label="Data do Abate"
          type="date"
          registration={register("dataAbate")}
          error={errors.dataAbate}
          required
        />
      </div>
    </div>
  )
}