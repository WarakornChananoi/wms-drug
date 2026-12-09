"use client"

import type * as React from "react"
import { ArrowDown, ArrowUp, ChevronsUpDown } from "lucide-react"
import { TableHead } from "@/components/ui/table"
import type { Sorter } from "@/hooks/use-sort"
import { cn } from "@/lib/utils"

/**
 * A table header cell that sorts its column when clicked (asc → desc → off).
 * Alignment follows the cell's own text-align (text-right / text-center classes still work).
 */
export function SortableHead<K extends string>({
  sort,
  k,
  className,
  children,
  ...props
}: Omit<React.ComponentProps<typeof TableHead>, "children"> & {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  sort: Sorter<any, K>
  k: K
  children?: React.ReactNode
}) {
  const active = sort.key === k
  const Icon = !active ? ChevronsUpDown : sort.dir === "asc" ? ArrowUp : ArrowDown
  return (
    <TableHead aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"} className={className} {...props}>
      <button
        type="button"
        onClick={() => sort.toggle(k)}
        className={cn(
          "group/sort -mx-1 inline-flex items-center gap-1 rounded px-1 py-0.5 font-[inherit] whitespace-nowrap outline-none select-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50",
          active && "text-foreground"
        )}
        title="คลิกเพื่อเรียงลำดับ"
      >
        {children}
        <Icon
          aria-hidden
          className={cn("size-3.5 shrink-0 transition-opacity", active ? "text-primary opacity-100" : "opacity-30 group-hover/sort:opacity-70")}
        />
      </button>
    </TableHead>
  )
}
