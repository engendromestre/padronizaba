import { createHash } from "node:crypto"
import { prisma } from "@/lib/prisma"

export const TAMANHO_MAXIMO_PLANILHA = 5 * 1024 * 1024

export class ErroRequisicaoImportacao extends Error {
    constructor(
        message: string,
        readonly status: number,
    ) {
        super(message)
        this.name = "ErroRequisicaoImportacao"
    }
}

export async function lerUploadImportacao(formData: FormData) {
    const arquivo = formData.get("arquivo")
    if (!(arquivo instanceof File)) {
        throw new ErroRequisicaoImportacao("Selecione um arquivo XLSX.", 400)
    }
    if (!arquivo.name.toLocaleLowerCase("pt-BR").endsWith(".xlsx")) {
        throw new ErroRequisicaoImportacao("O arquivo deve estar no formato .xlsx.", 400)
    }
    if (arquivo.size === 0) {
        throw new ErroRequisicaoImportacao("O arquivo está vazio.", 400)
    }
    if (arquivo.size > TAMANHO_MAXIMO_PLANILHA) {
        throw new ErroRequisicaoImportacao("O arquivo excede o limite de 5 MB.", 413)
    }

    const buffer = Buffer.from(await arquivo.arrayBuffer())
    return {
        buffer,
        nome: arquivo.name.replace(/[\\/\0]/g, "_").slice(0, 200),
        sha256: createHash("sha256").update(buffer).digest("hex"),
    }
}

export async function verificarEmpresaImportacao(
    user: { role: string; empresaId?: string | null },
    empresaSolicitada: string,
) {
    let empresaId = empresaSolicitada.trim()
    if (user.role === "ADMIN") {
        if (!user.empresaId) {
            throw new ErroRequisicaoImportacao("Usuário sem empresa vinculada.", 403)
        }
        if (empresaId && empresaId !== user.empresaId) {
            throw new ErroRequisicaoImportacao("Acesso negado à empresa selecionada.", 403)
        }
        empresaId = user.empresaId
    } else if (user.role !== "SUPER_ADMIN") {
        throw new ErroRequisicaoImportacao("Acesso negado.", 403)
    }

    if (!empresaId) {
        throw new ErroRequisicaoImportacao("Selecione a empresa de destino.", 400)
    }

    const empresa = await prisma.empresa.findFirst({
        where: { id: empresaId, deletedAt: null },
        select: { id: true },
    })
    if (!empresa) {
        throw new ErroRequisicaoImportacao("Empresa não encontrada ou inativa.", 404)
    }
    return empresa.id
}
