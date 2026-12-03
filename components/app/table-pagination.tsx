"use client"

import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { PAGE_SIZE_OPTIONS, type Pagination } from "@/hooks/use-pagination"
import { cn } from "@/lib/utils"

/** page numbers with ellipses, e.g. 1 … 4 5 6 … 12 */
function pageList(page: number, count: number): (number | "…")[] {
  if (count <= 7) return Array.from({ length: count }, (_, i) => i + 1)
  const out: (number | "…")[] = [1]
  const from = Math.max(2, Math.min(page - 1, count - 4))
  const to = Math.min(count - 1, Math.max(page + 1, 5))
  if (from > 2) out.push("…")
  for (let i = from; i <= to; i++) out.push(i)
  if (to < count - 1) out.push("…")
  out.push(count)
  return out
}

export function TablePagination<T>({
  pagination: p,
  unit = "รายการ",
  className,
  sizeOptions = PAGE_SIZE_OPTIONS,
}: {
  pagination: Pagination<T>
  unit?: string
  className?: string
  sizeOptions?: readonly number[]
}) {
  // nothing to page through — keep the table clean
  if (p.total <= Math.min(...sizeOptions)) return null

  const end = Math.min(p.start + p.pageSize, p.total)
  return (
    <div className={cn("no-print flex flex-col gap-2 border-t px-4 py-2.5 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between", className)}>
      <div className="flex items-center gap-3">
        <span className="tabular-nums">
          แสดง {(p.start + 1).toLocaleString()}–{end.toLocaleString()} จาก {p.total.toLocaleString()} {unit}
        </span>
        <div className="flex items-center gap-1.5">
          <span className="hidden sm:inline">ต่อหน้า</span>
          <Select value={String(p.pageSize)} onValueChange={(v) => p.setPageSize(Number(v))}>
            <SelectTrigger size="sm" className="h-7 w-[68px] text-xs" aria-label="จำนวนแถวต่อหน้า">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {sizeOptions.map((n) => (
                <SelectItem key={n} value={String(n)}>
                  {n}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <nav className="flex items-center gap-1" aria-label="เลือกหน้า">
        <Button type="button" variant="ghost" size="icon-sm" disabled={p.page <= 1} onClick={() => p.setPage(1)} aria-label="หน้าแรก">
          <ChevronsLeft />
        </Button>
        <Button type="button" variant="ghost" size="icon-sm" disabled={p.page <= 1} onClick={() => p.setPage(p.page - 1)} aria-label="หน้าก่อนหน้า">
          <ChevronLeft />
        </Button>
        {pageList(p.page, p.pageCount).map((n, i) =>
          n === "…" ? (
            <span key={`gap${i}`} className="w-6 text-center">
              …
            </span>
          ) : (
            <Button
              key={n}
              type="button"
              variant={n === p.page ? "outline" : "ghost"}
              size="icon-sm"
              className={cn("min-w-7 w-auto px-1.5 text-xs tabular-nums", n === p.page && "border-primary/40 font-semibold text-primary")}
              onClick={() => p.setPage(n)}
              aria-current={n === p.page ? "page" : undefined}
            >
              {n}
            </Button>
          )
        )}
        <Button type="button" variant="ghost" size="icon-sm" disabled={p.page >= p.pageCount} onClick={() => p.setPage(p.page + 1)} aria-label="หน้าถัดไป">
          <ChevronRight />
        </Button>
        <Button type="button" variant="ghost" size="icon-sm" disabled={p.page >= p.pageCount} onClick={() => p.setPage(p.pageCount)} aria-label="หน้าสุดท้าย">
          <ChevronsRight />
        </Button>
      </nav>
    </div>
  )
}
