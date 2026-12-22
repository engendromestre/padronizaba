import { auth } from "@/lib/auth"
import { criarPreviaImportacao, fingerprintPreviaImportacao } from "@/lib/importacao-cadastros-preview"
import {
    ErroRequisicaoImportacao,
    lerUploadImportacao,
    verificarEmpresaImportacao,
} from "@/lib/importacao-cadastros-http"
import { PlanilhaInvalidaError, lerPlanilhaCadastros } from "@/lib/importacao-cadastros"
import { prisma } from "@/lib/prisma"
import { NextResponse } from "next/server"

export const runtime = "nodejs"

export async function POST(request: Request) {
    const session = await auth()
    if (!session?.user) {
        return NextResponse.json({ error: "Não autorizado." }, { status: 401 })
    }
    if (!["SUPER_ADMIN", "ADMIN"].includes(session.user.role)) {
        return NextResponse.json({ error: "Acesso negado." }, { status: 403 })
    }

    try {
        const formData = await request.formData()
        const upload = await lerUploadImportacao(formData)
        const empresaId = await verificarEmpresaImportacao(
            session.user,
            String(formData.get("empresaId") ?? ""),
        )
        const [dados, importacaoAnterior] = await Promise.all([
            lerPlanilhaCadastros(upload.buffer),
            prisma.importacaoCadastro.findUnique({
                where: { empresaId_arquivoSha256: { empresaId, arquivoSha256: upload.sha256 } },
                select: { id: true, createdAt: true },
            }),
        ])
        const previa = await criarPreviaImportacao(dados, empresaId)

        return NextResponse.json({
            previa,
            arquivo: {
                nome: upload.nome,
                tamanho: upload.buffer.byteLength,
                sha256: upload.sha256,
                fingerprint: fingerprintPreviaImportacao(previa),
                jaImportado: importacaoAnterior !== null,
            },
        })
    } catch (error) {
        if (error instanceof ErroRequisicaoImportacao || error instanceof PlanilhaInvalidaError) {
            const status = error instanceof ErroRequisicaoImportacao ? error.status : 400
            return NextResponse.json({ error: error.message }, { status })
        }
        console.error("Erro ao gerar prévia da importação de cadastros:", error)
        return NextResponse.json({ error: "Não foi possível gerar a prévia da importação." }, { status: 500 })
    }
}
