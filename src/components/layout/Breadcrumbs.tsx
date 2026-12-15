"use client"

import Link from "next/link"
import { ChevronRight } from "lucide-react"

export interface BreadcrumbItem {
    label: string
    href?: string
}

interface BreadcrumbsProps {
    items: BreadcrumbItem[]
    className?: string
}

export function Breadcrumbs({ items, className = "" }: BreadcrumbsProps) {
    return (
        <nav
            aria-label="Navegação estrutural"
            className={`min-w-0 text-xs text-muted sm:text-sm ${className}`}
        >
            <ol className="flex flex-wrap items-center gap-x-2 gap-y-1">
                {items.map((item, index) => {
                    const isCurrent = index === items.length - 1

                    return (
                        <li key={`${item.label}-${index}`} className="inline-flex min-w-0 items-center gap-2">
                            {index > 0 && (
                                <ChevronRight
                                    size={14}
                                    className="shrink-0 text-muted"
                                    aria-hidden="true"
                                />
                            )}
                            {item.href && !isCurrent ? (
                                <Link href={item.href} className="whitespace-nowrap hover:text-primary">
                                    {item.label}
                                </Link>
                            ) : (
                                <span
                                    aria-current="page"
                                    className="min-w-0 break-words font-medium text-foreground"
                                >
                                    {item.label}
                                </span>
                            )}
                        </li>
                    )
                })}
            </ol>
        </nav>
    )
}
