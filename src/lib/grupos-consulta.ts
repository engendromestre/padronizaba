import { z } from "zod"

export const gruposConsultaSchema = z.array(z.object({
    id: z.string().min(1),
    nomeGrupo: z.string().min(1),
    groupIdWhatsapp: z.string().min(1),
}))

export type GrupoConsulta = z.infer<typeof gruposConsultaSchema>[number]

export const PREFIXO_GRUPO_CACHE = "cache:"

export function localizarGrupoConsulta<T extends GrupoConsulta>(
    id: string,
    grupos: T[],
    vinculados: { id: string; groupIdWhatsapp: string }[],
): T | undefined {
    const direto = grupos.find((grupo) => grupo.id === id)
    if (direto) return direto
    const legado = vinculados.find((grupo) => grupo.id === id)
    return legado ? grupos.find((grupo) => grupo.groupIdWhatsapp === legado.groupIdWhatsapp) : undefined
}
