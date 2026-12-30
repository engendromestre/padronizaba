import { Localidades, lerLocalidades, localidadesSchema, salvarLocalidades } from "@/lib/offline/localidadesDb"
import { useEffect, useState } from "react"

export function useLocalidades() {
    const [localidades, setLocalidades] = useState<Localidades>([])
    const [aviso, setAviso] = useState("")
    const [tentativa, setTentativa] = useState(0)

    useEffect(() => {
        let cancelado = false
        async function carregar() {
            let copia: Localidades | null = null
            try {
                copia = await lerLocalidades()
                if (!cancelado && copia) setLocalidades(copia)
            } catch (error) {
                console.error("Erro ao ler localidades locais:", error)
            }

            try {
                const resposta = await fetch("/api/localidades", { signal: AbortSignal.timeout(6000) })
                if (!resposta.ok) throw new Error(`HTTP ${resposta.status}`)
                const dados = localidadesSchema.parse(await resposta.json())
                if (cancelado) return
                setLocalidades(dados)
                try {
                    await salvarLocalidades(dados)
                    if (!cancelado) setAviso("")
                } catch (error) {
                    console.error("Erro ao salvar localidades offline:", error)
                    if (!cancelado) setAviso("Não foi possível guardar as localidades para uso offline.")
                }
            } catch (error) {
                console.error("Erro ao atualizar localidades:", error)
                if (!cancelado) setAviso(copia
                    ? "Usando localidades salvas neste aparelho."
                    : "Localização indisponível. Você pode cadastrar sem ela.")
            }
        }
        void carregar()
        return () => { cancelado = true }
    }, [tentativa])

    useEffect(() => {
        const aoReconectar = () => setTentativa((atual) => atual + 1)
        window.addEventListener("online", aoReconectar)
        return () => window.removeEventListener("online", aoReconectar)
    }, [])

    return { localidades, aviso }
}
