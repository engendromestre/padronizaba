import { clienteSchema, normalizarDocumentoCliente } from "@/lib/validacoes/cliente"
import { describe, expect, it } from "vitest"

describe("clienteSchema", () => {
  const base = {
    nomeProdutor: "Cliente Teste",
    empresaId: "empresa-test",
  }

  it("aceita documento vazio", () => {
    expect(clienteSchema.safeParse({ ...base, documento: "" }).success).toBe(true)
  })

  it("aceita CPF formatado com 11 dígitos", () => {
    expect(clienteSchema.safeParse({
      ...base,
      documento: "123.456.789-00",
    }).success).toBe(true)
  })

  it("aceita CNPJ formatado com 14 dígitos", () => {
    expect(clienteSchema.safeParse({
      ...base,
      documento: "12.345.678/0001-90",
    }).success).toBe(true)
  })

  it("rejeita documento com quantidade inválida de dígitos", () => {
    const resultado = clienteSchema.safeParse({
      ...base,
      documento: "123456",
    })

    expect(resultado.success).toBe(false)
  })

  it("rejeita nome curto", () => {
    expect(clienteSchema.safeParse({
      ...base,
      nomeProdutor: "A",
      documento: "",
    }).success).toBe(false)
  })

  it("normaliza CPF formatado para apenas dígitos", () => {
    expect(normalizarDocumentoCliente("123.456.789-00")).toBe("12345678900")
  })

  it("normaliza CNPJ formatado para apenas dígitos", () => {
    expect(normalizarDocumentoCliente("12.345.678/0001-90")).toBe("12345678000190")
  })

  it("converte documento vazio ou ausente em null", () => {
    expect(normalizarDocumentoCliente("")).toBeNull()
    expect(normalizarDocumentoCliente(null)).toBeNull()
    expect(normalizarDocumentoCliente(undefined)).toBeNull()
  })
})
