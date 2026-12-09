"use client";

import { DataTable } from "@/components/data-table/DataTable";
import { PageHeader } from "@/components/layout/PageHeader";
import { ConfirmModal } from "@/components/ui/ConfirmModal";
import { Button } from "@/components/ui/form/Button";
import { ToastList } from "@/components/ui/ToastList";
import { useToast } from "@/components/ui/useToast";
import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createColumns, UserItem } from "./columns";
import { EditUsuarioModal } from "./modals/EditusuarioModal";
import { ResendResultModal } from "./modals/ResendResultModal";
import { ViewUsuarioModal } from "./modals/ViewUsuarioModal";
import { UsuariosFilters } from "./UsuariosFilters";

interface UsuariosClientProps {
    initialUsers: UserItem[];
    initialHasMore: boolean;
}

interface UsuariosPage {
    data: UserItem[];
    hasMore: boolean;
}

const TAMANHO_PAGINA = 10;

export function UsuariosClient({ initialUsers, initialHasMore }: UsuariosClientProps) {
    const router = useRouter();
    const [users, setUsers] = useState<UserItem[]>(initialUsers)
    const [hasMore, setHasMore] = useState(initialHasMore)
    const [search, setSearch] = useState("")
    const [roleFilter, setRoleFilter] = useState("")
    const [ativoFilter, setAtivoFilter] = useState("")
    const [isLoading, setIsLoading] = useState(false)
    const [isLoadingMore, setIsLoadingMore] = useState(false)
    const requestId = useRef(0)
    const queryRef = useRef("")
    const filtersInitialized = useRef(false)

    const [modalConfig, setModalConfig] = useState<{
        isOpen: boolean;
        title: string;
        description: React.ReactNode;
        variant: "primary" | "danger";
        label: string;
        isLoading: boolean;
        onConfirm: () => void;
    }>({
        isOpen: false,
        title: "",
        description: null,
        variant: "primary",
        label: "",
        isLoading: false,
        onConfirm: () => { },
    });

    const [editModal, setEditModal] = useState<{
        isOpen: boolean;
        user: UserItem | null;
        nome: string;
        role: string;
        ativo: boolean;
        isLoading: boolean;
    }>({
        isOpen: false,
        user: null,
        nome: "",
        role: "",
        ativo: false,
        isLoading: false,
    });

    const handleEdit = useCallback((user: UserItem) => {
        setEditModal({
            isOpen: true,
            user,
            nome: user.nome,
            role: user.role,
            ativo: user.ativo,
            isLoading: false,
        });
    }, []);

    const [resendResult, setResendResult] = useState<{ link: string; emailEnviado: boolean } | null>(null)
    const [resendingId, setResendingId] = useState<string | null>(null)
    const { toasts, addToast } = useToast()

    const query = useMemo(() => {
        const params = new URLSearchParams()
        params.set("search", search)
        if (roleFilter) params.set("role", roleFilter)
        if (ativoFilter) params.set("ativo", ativoFilter)
        return params.toString()
    }, [search, roleFilter, ativoFilter])

    const buscarPagina = useCallback(async (queryString: string, offset: number): Promise<UsuariosPage> => {
        const params = new URLSearchParams(queryString)
        params.set("limit", String(TAMANHO_PAGINA))
        params.set("offset", String(offset))
        const res = await fetch(`/api/admin/users?${params}`)
        const json = await res.json()
        if (!res.ok) throw new Error(json.error ?? "Erro ao carregar usuários.")
        if (!Array.isArray(json.data) || typeof json.hasMore !== "boolean") {
            throw new Error("Resposta inesperada ao carregar usuários.")
        }
        return json as UsuariosPage
    }, [])

    useEffect(() => {
        queryRef.current = query
        if (!filtersInitialized.current) {
            filtersInitialized.current = true
            return
        }

        let cancelled = false
        const currentRequestId = ++requestId.current
        setIsLoading(true)
        const timeout = setTimeout(async () => {
            try {
                const page = await buscarPagina(query, 0)
                if (cancelled || currentRequestId !== requestId.current) return
                setUsers(page.data)
                setHasMore(page.hasMore)
            } catch (error) {
                if (!cancelled && currentRequestId === requestId.current) {
                    addToast("error", error instanceof Error ? error.message : "Erro ao carregar usuários.")
                }
            } finally {
                if (!cancelled && currentRequestId === requestId.current) setIsLoading(false)
            }
        }, 300)
        return () => {
            clearTimeout(timeout)
            cancelled = true
        }
    }, [query, buscarPagina, addToast])

    const carregarMais = useCallback(async () => {
        if (isLoadingMore || !hasMore) return
        const currentQuery = queryRef.current
        const currentRequestId = requestId.current
        setIsLoadingMore(true)
        try {
            const page = await buscarPagina(currentQuery, users.length)
            if (currentRequestId !== requestId.current || currentQuery !== queryRef.current) return
            setUsers((prev) => [...prev, ...page.data])
            setHasMore(page.hasMore)
        } catch (error) {
            addToast("error", error instanceof Error ? error.message : "Erro ao carregar usuários.")
        } finally {
            setIsLoadingMore(false)
        }
    }, [addToast, buscarPagina, hasMore, isLoadingMore, users.length])

    const recarregar = useCallback(async () => {
        const currentRequestId = ++requestId.current
        setIsLoading(true)
        try {
            const page = await buscarPagina(queryRef.current, 0)
            if (currentRequestId !== requestId.current) return
            setUsers(page.data)
            setHasMore(page.hasMore)
        } catch (error) {
            addToast("error", error instanceof Error ? error.message : "Erro ao carregar usuários.")
        } finally {
            if (currentRequestId === requestId.current) setIsLoading(false)
        }
    }, [addToast, buscarPagina])

    const fecharModal = () => setModalConfig(prev => ({ ...prev, isOpen: false }));

    const [viewModal, setViewModal] = useState<{ isOpen: boolean; user: UserItem | null }>({
        isOpen: false,
        user: null,
    });

    const handleView = useCallback((user: UserItem) => {
        setViewModal({ isOpen: true, user });
    }, []);

    const handleDelete = useCallback((user: UserItem) => {
        setModalConfig({
            isOpen: true,
            title: "Confirmar Exclusão",
            variant: "danger",
            label: "Excluir Registro",
            isLoading: false,
            description: (
                <p>Tem certeza que deseja excluir <strong>{user.nome}</strong>? Esta ação não pode ser desfeita.</p>
            ),
            onConfirm: async () => {
                setModalConfig(prev => ({ ...prev, isLoading: true }));

                try {
                    const res = await fetch(`/api/admin/users/${user.id}`, {
                        method: "DELETE",
                    });

                    if (!res.ok) {
                        const json = await res.json();
                        addToast("error", json.error ?? "Erro ao excluir usuário.");
                        return;
                    }

                    addToast("success", `${user.nome} foi excluído com sucesso.`);
                    await recarregar()
                    router.refresh()
                } catch {
                    addToast("error", "Erro de conexão. Tente novamente.");
                } finally {
                    fecharModal();
                }
            },
        });
    }, [router, addToast, recarregar]);

    const handleSaveEdit = useCallback(async () => {
        if (!editModal.user) return
        setEditModal(prev => ({ ...prev, isLoading: true }))
        try {
            const res = await fetch(`/api/admin/users/${editModal.user.id}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ nome: editModal.nome, role: editModal.role }),
            })
            if (!res.ok) {
                const json = await res.json()
                addToast("error", json.error ?? "Erro ao atualizar.")
                return
            }
            addToast("success", "Usuário atualizado com sucesso.")
            await recarregar()
            router.refresh()
            setEditModal(prev => ({ ...prev, isOpen: false }))
        } catch {
            addToast("error", "Erro de conexão. Tente novamente.")
        } finally {
            setEditModal(prev => ({ ...prev, isLoading: false }))
        }
    }, [editModal, router, addToast, recarregar])

    const handleResendInvite = useCallback(async (user: UserItem) => {
        setResendingId(user.id)
        try {
            const res = await fetch("/api/admin/users/resend", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ userId: user.id }),
            })
            const json = await res.json()

            if (!res.ok) {
                addToast("error", json.error ?? "Erro ao reenviar convite.")
                return
            }

            setResendResult({ link: json.linkAtivacao, emailEnviado: json.emailEnviado })
        } catch {
            addToast("error", "Erro de conexão. Tente novamente.")
        } finally {
            setResendingId(null)
        }
    }, [addToast]);

    const renderFilters = useCallback(() => (
        <UsuariosFilters
            role={roleFilter}
            ativo={ativoFilter}
            onRoleChange={setRoleFilter}
            onAtivoChange={setAtivoFilter}
        />
    ), [roleFilter, ativoFilter])
    const limparFiltros = useCallback(() => {
        setRoleFilter("")
        setAtivoFilter("")
    }, [])

    const columns = useMemo(() =>
        createColumns({
            onView: handleView,
            onEdit: handleEdit,
            onDelete: handleDelete,
            onResendInvite: handleResendInvite,
        }),
        [handleView, handleEdit, handleDelete, handleResendInvite]);

    const headerActions = (
        <Button
            onClick={() => router.push("/usuarios/novo")}
            icon={Plus}
            size="md"
        >
            Novo Convite
        </Button>
    );

    return (
        <div className="bg-background">
            <PageHeader
                title="Gestão de Usuários"
                subtitle="Controle de acessos administrativos, consultores e clientes vinculados."
            />

            <div className="px-4 pt-4">
                <DataTable
                    columns={columns}
                    data={users}
                    searchPlaceholder="Buscar por nome, e-mail ou papel"
                    searchValue={search}
                    onSearchChange={setSearch}
                    isLoading={isLoading}
                    hasMore={hasMore && !isLoading}
                    onLoadMore={carregarMais}
                    isLoadingMore={isLoadingMore}
                    headerActions={headerActions}
                    advancedFilters={renderFilters}
                    activeFilterCountOverride={Number(Boolean(roleFilter)) + Number(Boolean(ativoFilter))}
                    onClearFiltersOverride={limparFiltros}
                />
            </div>

            {/* Modal de confirmação genérico */}
            {modalConfig.isOpen && (
                <ConfirmModal
                    isOpen={modalConfig.isOpen}
                    title={modalConfig.title}
                    description={modalConfig.description}
                    label={modalConfig.label}
                    variant={modalConfig.variant}
                    isLoading={modalConfig.isLoading}
                    onConfirm={modalConfig.onConfirm}
                    onCancel={fecharModal}
                />
            )}

            {/* Modal de resultado do reenvio */}
            {resendResult && (
                <ResendResultModal
                    link={resendResult.link}
                    emailEnviado={resendResult.emailEnviado}
                    onClose={() => setResendResult(null)}
                />
            )}

            {editModal.isOpen && editModal.user
                ? <EditUsuarioModal
                    user={editModal.user}
                    nome={editModal.nome}
                    role={editModal.role}
                    ativo={editModal.ativo}
                    isLoading={editModal.isLoading}
                    onNomeChange={(nome) => setEditModal(prev => ({ ...prev, nome }))}
                    onRoleChange={(role) => setEditModal(prev => ({ ...prev, role }))}
                    onAtivoChange={(ativo) => setEditModal(prev => ({ ...prev, ativo }))}
                    onSave={handleSaveEdit}
                    onClose={() => setEditModal(prev => ({ ...prev, isOpen: false }))}
                />
                : null}

            {/* Modal de visualização */}
            {viewModal.isOpen && viewModal.user
                ? <ViewUsuarioModal
                    user={viewModal.user}
                    onClose={() => setViewModal({ isOpen: false, user: null })}
                    onEdit={handleEdit}
                />
                : null}

            {/* Loading overlay do reenvio */}
            {resendingId && (
                <div className="fixed inset-0 bg-black/20 z-40 flex items-center justify-center backdrop-blur-[2px]">
                    <div className="bg-white rounded-2xl px-6 py-4 shadow-xl flex items-center gap-3">
                        <div className="w-4 h-4 border-2 border-primary border-t-transparent rounded-full animate-spin" />
                        <p className="text-sm font-semibold text-foreground">Reenviando convite...</p>
                    </div>
                </div>
            )}

            {/* Toasts */}
            <ToastList toasts={toasts} />
        </div>
    );
}