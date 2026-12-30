import { ItemLista, lerListas, salvarListas } from "@/lib/offline/listasDb"
import { FazendaLocal, listarFazendasLocais, removerFazendaLocal } from "@/lib/offline/fazendasDb"
import { GrupoConsulta, gruposConsultaSchema } from "@/lib/grupos-consulta"
import { useEffect, useMemo, useState } from "react"


// Com sinal fraco, melhor usar a cópia local depressa do que deixar o formulário esperando.
const TIMEOUT_LISTAS_MS = 6000

export type StatusListas = "carregando" | "online" | "cache" | "cache_parcial" | "cache_desatualizado" | "indisponivel"

async function buscarLista(url: string): Promise<ItemLista[]> {
    const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_LISTAS_MS) })

    if (!res.ok) throw new Error(`HTTP ${res.status} em ${url}`)

    const dados: unknown = await res.json()

    if (!Array.isArray(dados)) throw new Error(`Resposta inesperada de ${url}`)

    return dados
}

/**
 * Carrega clientes, frigoríficos e categorias.
 * - Online: usa a rede e atualiza a cópia local deste usuário.
 * - Falhou (sem rede, timeout, erro do servidor): usa a cópia local, se existir.
 * - Sem rede e sem cópia: status "indisponivel".
 * Ao voltar a conexão, recarrega sozinho.
 */
export function useListas(usuarioId: string) {
    const [clientes, setClientes] = useState<ItemLista[]>([])
    const [frigorificos, setFrigorificos] = useState<ItemLista[]>([])
    const [categorias, setCategorias] = useState<ItemLista[]>([])
    const [gruposParceria, setGruposParceria] = useState<GrupoConsulta[]>([])
    const [status, setStatus] = useState<StatusListas>("carregando")
    const [salvoEm, setSalvoEm] = useState<string | null>(null)
    const [tentativa, setTentativa] = useState(0)
    const [fazendasLocais, setFazendasLocais] = useState<FazendaLocal[]>([])
    const [erroFazendas, setErroFazendas] = useState("")

    useEffect(() => {
        let cancelado = false
        listarFazendasLocais().then((fazendas) => {
            if (!cancelado) setFazendasLocais((anteriores) => {
                const atuais = anteriores.filter((f) => f.offlineUserId === usuarioId)
                return [...fazendas.filter((f) => f.offlineUserId === usuarioId && !atuais.some((a) => a.id === f.id)), ...atuais]
            })
        }).catch((erro) => {
            console.error("Erro ao carregar fazendas locais:", erro)
            if (!cancelado) setErroFazendas("Não foi possível carregar as fazendas salvas neste aparelho.")
        })
        return () => { cancelado = true }
    }, [usuarioId])

    useEffect(() => {
        if (!("serviceWorker" in navigator)) return
        function aoReceber(event: MessageEvent) {
            if (event.data?.offlineUserId !== usuarioId) return
            if (event.data.type === "FAZENDA_SINCRONIZADA") {
                setFazendasLocais((anteriores) => anteriores.map((f) =>
                    f.id === event.data.id ? { ...f, sincronizada: true } : f
                ))
                setErroFazendas("")
                setTentativa((t) => t + 1)
            } else if (event.data.type === "FAZENDA_SYNC_FALHOU") {
                setErroFazendas("Não foi possível sincronizar uma fazenda. Ela continua salva neste aparelho.")
            }
        }
        navigator.serviceWorker.addEventListener("message", aoReceber)
        return () => navigator.serviceWorker.removeEventListener("message", aoReceber)
    }, [usuarioId])

    useEffect(() => {
        let cancelado = false

        async function carregar() {
            try {
                const [c, f, cat, grupos] = await Promise.all([
                    buscarLista("/api/grupos"),
                    buscarLista("/api/frigorificos"),
                    buscarLista("/api/categorias"),
                    buscarLista("/api/grupos/parcerias").then((dados) => gruposConsultaSchema.parse(dados)),
                ])

                if (cancelado) return

                setClientes(c)
                setFrigorificos(f)
                setCategorias(cat)
                setGruposParceria(grupos)
                setSalvoEm(null)
                setStatus("online")

                // Só descartamos a cópia local de uma fazenda após ela aparecer
                // na lista do servidor e essa lista ser salva para uso offline.
                try {
                    await salvarListas(usuarioId, { clientes: c, frigorificos: f, categorias: cat, gruposParceria: grupos })
                    const locais = await listarFazendasLocais()
                    const confirmadas = locais.filter((fazenda) =>
                        fazenda.offlineUserId === usuarioId && fazenda.sincronizada &&
                        c.some((cliente) => cliente.id === fazenda.clienteId &&
                            cliente.fazendas.some((item: { id: string }) => item.id === fazenda.id))
                    )
                    await Promise.all(confirmadas.map((fazenda) => removerFazendaLocal(fazenda.id)))
                    if (!cancelado) {
                        const ids = new Set(confirmadas.map((fazenda) => fazenda.id))
                        setFazendasLocais((anteriores) => anteriores.filter((fazenda) => !ids.has(fazenda.id)))
                    }
                } catch (erro) {
                    console.error("Erro ao atualizar cópia local das listas:", erro)
                }
            } catch {
                const copia = await lerListas(usuarioId).catch(() => null)

                if (cancelado) return

                if (copia) {
                    const gruposSalvos = copia.gruposParceria ?? gruposConsultaSchema.safeParse(
                        copia.clientes.flatMap((cliente) => cliente.grupos),
                    ).data ?? []
                    const gruposLocais = [...new Map(gruposSalvos.map((grupo) => [grupo.groupIdWhatsapp, grupo])).values()]
                    setClientes(copia.gruposVerificados
                        ? copia.clientes
                        : copia.clientes.map((cliente) => ({ ...cliente, grupos: [] })))
                    setFrigorificos(copia.frigorificos)
                    setCategorias(copia.categorias)
                    setGruposParceria(copia.gruposVerificados ? gruposLocais : [])
                    setSalvoEm(copia.salvoEm)
                    setStatus(!copia.gruposVerificados ? "cache_desatualizado" : copia.gruposParceria ? "cache" : "cache_parcial")
                } else {
                    setStatus("indisponivel")
                }
            }
        }

        carregar()

        return () => {
            cancelado = true
        }
    }, [usuarioId, tentativa])

    useEffect(() => {
        const aoReconectar = () => setTentativa((t) => t + 1)

        window.addEventListener("online", aoReconectar)
        return () => window.removeEventListener("online", aoReconectar)
    }, [])

    // Rebusca quando a aba volta ao foco — garante dados frescos após troca de usuário
    useEffect(() => {
        function aoVoltar() {
            if (document.visibilityState === "visible") {
                setTentativa((t) => t + 1)
            }
        }
        document.addEventListener("visibilitychange", aoVoltar)
        return () => document.removeEventListener("visibilitychange", aoVoltar)
    }, [])

    const clientesComFazendasLocais = useMemo(() => clientes.map((cliente) => ({
        ...cliente,
        fazendas: [
            ...cliente.fazendas.map((item: { id: string; nome: string; cidade?: FazendaLocal["cidade"] }) => {
                const local = fazendasLocais.find((f) => f.id === item.id)
                return {
                    ...item,
                    ...(item.cidade === undefined && local?.cidade !== undefined ? { cidade: local.cidade } : {}),
                    ...(local && !local.sincronizada ? { pendente: true } : {}),
                }
            }),
            ...fazendasLocais
                .filter((f) => f.clienteId === cliente.id && !cliente.fazendas.some((item: { id: string }) => item.id === f.id))
                .map((f) => ({
                    id: f.id, nome: f.nome, pendente: !f.sincronizada,
                    ...(f.cidade !== undefined ? { cidade: f.cidade } : {}),
                })),
        ],
    })), [clientes, fazendasLocais])

    function adicionarFazendaLocal(fazenda: FazendaLocal) {
        setFazendasLocais((anteriores) => [...anteriores.filter((f) => f.id !== fazenda.id), fazenda])
        setErroFazendas("")
    }

    return { clientes: clientesComFazendasLocais, frigorificos, categorias, gruposParceria, status, salvoEm, erroFazendas, adicionarFazendaLocal, atualizar: () => setTentativa((t) => t + 1) }
}