"use client"

interface LoadMoreButtonProps {
    onClick?: () => void
    loading: boolean
}

export function LoadMoreButton({ onClick, loading }: LoadMoreButtonProps) {
    return (
        <button
            type="button"
            onClick={onClick}
            disabled={loading}
            className="block w-full max-w-lg mx-auto mt-3 py-3.5 rounded-2xl bg-primary text-white font-bold shadow-lg shadow-primary/20 hover:opacity-90 active:scale-[0.98] transition-all cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
        >
            {loading ? "Carregando..." : "Carregar mais resultados"}
        </button>
    )
}
