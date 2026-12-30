"use client"

import { Check, ChevronDown, Search, X } from "lucide-react"
import { useEffect, useMemo, useRef, useState } from "react"
import { FieldError } from "react-hook-form"
import { Field } from "./Field"

export interface ComboboxOption {
    value: string
    label: string
    sublabel?: string
}

interface ComboboxFieldProps {
    label: string
    value: string
    onChange: (value: string) => void
    options: ComboboxOption[]
    error?: FieldError
    hint?: string
    required?: boolean
    disabled?: boolean
    placeholder?: string
    emptyMessage?: string
    loading?: boolean
    className?: string
    wrapOptions?: boolean
}

export function ComboboxField({
    label,
    value,
    onChange,
    options,
    error,
    hint,
    required,
    disabled,
    placeholder = "Selecione...",
    emptyMessage = "Nenhuma opção disponível.",
    loading = false,
    className,
    wrapOptions = false,
}: ComboboxFieldProps) {
    const [aberto, setAberto] = useState(false)
    const [busca, setBusca] = useState("")
    const containerRef = useRef<HTMLDivElement>(null)

    const selecionado = options.find((o) => o.value === value)

    const filtrados = useMemo(() => {
        if (!busca.trim()) return options
        const q = busca.toLowerCase()
        return options.filter(
            (o) => o.label.toLowerCase().includes(q) || o.sublabel?.toLowerCase().includes(q)
        )
    }, [options, busca])

    useEffect(() => {
        function handleClickOutside(e: MouseEvent) {
            if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
                setAberto(false)
                setBusca("")
            }
        }
        document.addEventListener("mousedown", handleClickOutside)
        return () => document.removeEventListener("mousedown", handleClickOutside)
    }, [])

    useEffect(() => {
        if (!aberto) return

        const mobile = window.matchMedia("(max-width: 639px)").matches
        if (!mobile) return

        const overflowAnterior = document.body.style.overflow
        document.body.style.overflow = "hidden"
        return () => {
            document.body.style.overflow = overflowAnterior
        }
    }, [aberto])

    useEffect(() => {
        if (!aberto) return
        function fecharComEscape(event: KeyboardEvent) {
            if (event.key === "Escape") {
                setAberto(false)
                setBusca("")
            }
        }
        document.addEventListener("keydown", fecharComEscape)
        return () => document.removeEventListener("keydown", fecharComEscape)
    }, [aberto])

    function selecionar(optValue: string) {
        onChange(optValue)
        setAberto(false)
        setBusca("")
    }

    function limpar(e: React.MouseEvent) {
        e.stopPropagation()
        onChange("")
    }

    return (
        <Field label={label} error={error} hint={hint} required={required} className={className}>
            <div ref={containerRef} className={`relative ${disabled ? "opacity-50 pointer-events-none" : ""}`}>
                <div
                    role="button"
                    tabIndex={0}
                    aria-haspopup="dialog"
                    aria-expanded={aberto}
                    aria-label={selecionado
                        ? `${label}: ${selecionado.label}${wrapOptions && selecionado.sublabel ? ` — ${selecionado.sublabel}` : ""}`
                        : `${label}: ${placeholder}`}
                    onClick={() => setAberto((prev) => !prev)}
                    onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault()
                            setAberto((prev) => !prev)
                        }
                    }}
                    className={`w-full flex items-center justify-between px-4 py-2.5 rounded-xl border text-left text-sm font-medium transition-all cursor-pointer
        ${aberto ? "border-primary ring-2 ring-primary/20" : "border-border hover:bg-muted/5"}
        bg-card`}
                >
                    <span className={selecionado ? "text-foreground truncate" : "text-muted truncate"}>
                        {selecionado ? selecionado.label : placeholder}
                    </span>
                    <div className="flex items-center gap-1 shrink-0 ml-2">
                        {selecionado && (
                            <button
                                type="button"
                                onClick={limpar}
                                className="p-0.5 text-muted hover:text-foreground rounded"
                            >
                                <X size={13} />
                            </button>
                        )}
                        <ChevronDown size={14} className={`text-muted transition-transform ${aberto ? "rotate-180" : ""}`} />
                    </div>
                </div>

                {aberto && (
                    <>
                        <button
                            type="button"
                            aria-label="Fechar seletor"
                            onClick={() => setAberto(false)}
                            className="fixed inset-0 z-[9998] bg-black/50 sm:hidden"
                        />
                        <div
                            role="dialog"
                            aria-modal="true"
                            className="fixed inset-x-0 bottom-0 z-[9999] flex max-h-[85vh] flex-col overflow-hidden rounded-t-3xl border-t border-border bg-card pb-[env(safe-area-inset-bottom)] shadow-2xl sm:absolute sm:inset-auto sm:left-0 sm:right-0 sm:top-full sm:z-20 sm:mt-1.5 sm:max-h-96 sm:w-full sm:rounded-xl sm:border sm:shadow-lg"
                        >
                            <div className="mx-auto mt-2 h-1.5 w-12 rounded-full bg-border sm:hidden" />
                            <header className="flex items-center justify-between px-4 py-3 sm:hidden">
                                <h2 className="text-base font-bold text-foreground">{label}</h2>
                                <button
                                    type="button"
                                    aria-label="Fechar"
                                    onClick={() => setAberto(false)}
                                    className="rounded-lg p-2 text-muted hover:bg-muted/10"
                                >
                                    <X size={18} />
                                </button>
                            </header>
                            <div className="relative border-b border-border p-3 sm:p-2">
                                <Search size={14} className="absolute left-6 top-1/2 -translate-y-1/2 text-muted sm:left-5" />
                                <input
                                    autoFocus
                                    type="search"
                                    value={busca}
                                    onChange={(e) => setBusca(e.target.value)}
                                    placeholder="Buscar por nome, documento ou empresa..."
                                    aria-label={label ? `Buscar ${label.toLowerCase()}` : "Buscar opcoes"}
                                    className="w-full rounded-xl border border-border bg-background py-3 pl-10 pr-3 text-sm outline-none focus:border-primary sm:py-2"
                                />
                            </div>

                            <div className="min-h-0 flex-1 overflow-y-auto p-2 sm:max-h-56 sm:flex-none">
                            {loading ? (
                                <p className="text-xs text-muted text-center py-4">Carregando...</p>
                            ) : filtrados.length === 0 ? (
                                <p className="text-xs text-muted text-center py-4">
                                    {options.length === 0 ? emptyMessage : `Nenhum resultado para "${busca}"`}
                                </p>
                            ) : (
                                filtrados.map((opt) => {
                                    const isSelected = opt.value === value
                                    return (
                                        <button
                                            key={opt.value}
                                            type="button"
                                            aria-label={wrapOptions && opt.sublabel ? `${opt.label} — ${opt.sublabel}` : undefined}
                                            onClick={() => selecionar(opt.value)}
                                            className={`w-full flex min-h-14 items-center justify-between rounded-lg px-4 py-3 text-left text-sm transition-colors cursor-pointer
                                                ${isSelected ? "bg-primary/5 text-primary font-semibold" : "text-foreground hover:bg-muted/5"}`}
                                        >
                                            <div className="flex flex-col min-w-0">
                                                <span className={wrapOptions ? "break-words" : "truncate"}>{opt.label}</span>
                                                {opt.sublabel && (
                                                    <span className={`text-xs text-muted ${wrapOptions ? "break-words" : "truncate"}`}>{opt.sublabel}</span>
                                                )}
                                            </div>
                                            {isSelected && <Check size={14} strokeWidth={3} className="shrink-0 ml-2" />}
                                        </button>
                                    )
                                })
                            )}
                            </div>
                        </div>
                    </>
                )}
            </div>
        </Field>
    )
}