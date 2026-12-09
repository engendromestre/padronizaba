// src/lib/validacoes/cliente.ts
import { z } from "zod"

export const clienteSchema = z.object({
    nomeProdutor: z.string().min(2, "Nome deve ter ao menos 2 caracteres"),
    empresaId: z.string().min(1, "Selecione uma empresa"),
    // Campo opcional: string vazia ou ausente é aceita; se preenchido, valida CPF/CNPJ
    documento: z
        .string()
        .refine((val) => {
            const digits = val.replace(/[^\d]/g, "")
            return digits === "" || digits.length === 11 || digits.length === 14
        }, {
            message: "O documento deve ser um CPF (11 dígitos) ou CNPJ (14 dígitos) válido.",
        }),
})

export type ClienteFormInput = z.input<typeof clienteSchema>
export type ClienteForm = z.output<typeof clienteSchema>

export function normalizarDocumentoCliente(documento?: string | null): string | null {
    const documentoLimpo = documento?.replace(/[^\d]/g, "") ?? ""
    return documentoLimpo || null
}
