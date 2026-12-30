// src/lib/fazendas.ts

export interface FazendaParaRemocao {
    deletedAt: Date | null
    _count: { consultas: number }
}

export type ResultadoValidacaoRemocao =
    | { pode: true }
    | { pode: false; motivo: string; status: 404 | 409 }

export function validarRemocaoFazenda(
    fazenda: FazendaParaRemocao | null
): ResultadoValidacaoRemocao {
    if (!fazenda || fazenda.deletedAt) {
        return { pode: false, motivo: "Fazenda não encontrada.", status: 404 }
    }

    if (fazenda._count.consultas > 0) {
        return {
            pode: false,
            motivo: `Não é possível remover. Existem ${fazenda._count.consultas} registro(s) de abate vinculados a esta fazenda.`,
            status: 409,
        }
    }

    return { pode: true }
}

export interface FazendaIdentificacao {
    id: string
    nome: string
    cidade?: { nome: string; estado: { uf: string } } | null
    pendente?: boolean
}

export function opcoesFazendas(fazendas: FazendaIdentificacao[]) {
    const porNome = new Map<string, FazendaIdentificacao[]>()
    const normalizar = (valor: string) => valor.trim().toLocaleLowerCase("pt-BR")
    const localizacao = (fazenda: FazendaIdentificacao) =>
        fazenda.cidade ? `${fazenda.cidade.nome}/${fazenda.cidade.estado.uf}` : null

    for (const fazenda of fazendas) {
        const nome = normalizar(fazenda.nome)
        const grupo = porNome.get(nome) ?? []
        grupo.push(fazenda)
        porNome.set(nome, grupo)
    }

    return fazendas.map((fazenda) => {
        const grupo = porNome.get(normalizar(fazenda.nome)) ?? []
        const local = localizacao(fazenda)
        const precisaCodigo = grupo.length > 1 && (!local || grupo.some((outra) => {
            const outroLocal = localizacao(outra)
            return outra.id !== fazenda.id && outroLocal && normalizar(outroLocal) === normalizar(local)
        }))

        let codigo = ""
        if (precisaCodigo) {
            let tamanho = 6
            const maiorId = Math.max(...grupo.map((item) => item.id.length))
            while (tamanho < maiorId && grupo.some((outra) =>
                outra.id !== fazenda.id && outra.id.slice(-tamanho) === fazenda.id.slice(-tamanho)
            )) tamanho++
            codigo = `Código ${fazenda.id.slice(-tamanho)}`
        }

        return {
            value: fazenda.id,
            label: fazenda.nome,
            sublabel: [
                codigo,
                local ?? (fazenda.cidade === undefined ? "Localização indisponível" : "Localização não informada"),
                fazenda.pendente ? "Pendente de sincronização" : "",
            ]
                .filter(Boolean).join(" · "),
        }
    })
}