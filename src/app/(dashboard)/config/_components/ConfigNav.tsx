"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { Breadcrumbs } from "@/components/layout/Breadcrumbs"
import {
    Building2,
    LayoutGrid,
    MapPin,
    MessagesSquare,
    Thermometer,
    Tractor,
    Users,
} from "lucide-react"

const NAV_ITEMS = [
    {
        href: "/config/clientes",
        label: "Clientes",
        icon: Users,
    },
    {
        href: "/config/fazendas",
        label: "Fazendas",
        icon: Tractor,
    },
    {
        href: "/config/empresas",
        label: "Empresas",
        icon: Building2,
    },
    {
        href: "/config/grupos-whatsapp",
        label: "Grupos de WhatsApp",
        icon: MessagesSquare,
        mobileWide: true,
    },
    {
        href: "/config/categorias",
        label: "Categorias",
        icon: LayoutGrid,
    },
    {
        href: "/config/frigorificos",
        label: "Frigoríficos",
        icon: Thermometer,
    },
    {
        href: "/config/localizacao",
        label: "Localização",
        icon: MapPin,
    },
]

export function ConfigNav() {
    const pathname = usePathname()

    return (
        <nav
            aria-label="Navegação das configurações"
            className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap"
        >
            {NAV_ITEMS.map((item) => {
                const isActive = pathname === item.href || pathname.startsWith(`${item.href}/`)
                const Icon = item.icon

                return (
                    <Link
                        key={item.href}
                        href={item.href}
                        aria-current={isActive ? "page" : undefined}
                        className={`flex min-h-11 w-full items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold whitespace-nowrap transition-all sm:w-auto ${
                            item.mobileWide ? "col-span-2 sm:col-span-1" : ""
                        } ${
                            isActive
                                ? "bg-primary text-white shadow-sm shadow-primary/20"
                                : "text-muted hover:text-foreground hover:bg-muted/10"
                        }`}
                    >
                        <Icon size={15} className="shrink-0" aria-hidden="true" />
                        {item.label}
                    </Link>
                )
            })}
        </nav>
    )
}

export function ConfigBreadcrumb() {
    const pathname = usePathname()
    const isClientDetails = /^\/config\/clientes\/[^/]+$/.test(pathname)
    const currentItem = NAV_ITEMS.find(
        (item) => pathname === item.href || pathname.startsWith(`${item.href}/`),
    )

    if (isClientDetails || !currentItem) return null

    return (
        <Breadcrumbs
            className="sm:text-right"
            items={[
                { label: "Painel Administrativo", href: "/admin" },
                { label: "Configurações", href: "/config/categorias" },
                { label: currentItem.label },
            ]}
        />
    )
}