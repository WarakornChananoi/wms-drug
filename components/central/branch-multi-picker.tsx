"use client"

import { useState } from "react"
import { Building2, ChevronsUpDown } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { num } from "@/lib/format"
import type { Branch } from "@/lib/types"
import { cn } from "@/lib/utils"

/** pick any number of branches (popover with checkboxes) */
export function BranchMultiPicker({
  branches,
  value,
  onChange,
  carriedBy,
  placeholder = "เลือกสาขา",
  className,
}: {
  branches: Branch[]
  value: string[]
  onChange: (ids: string[]) => void
  /** branchId → drugs it carries: shown as a count next to each branch */
  carriedBy?: Map<string, Set<string>>
  placeholder?: string
  className?: string
}) {
  const [q, setQ] = useState("")
  const sel = new Set(value)
  const t = q.trim().toLowerCase()
  const shown = branches.filter((b) => !t || `${b.shortName} ${b.name} ${b.code}`.toLowerCase().includes(t))
  const allOn = branches.length > 0 && branches.every((b) => sel.has(b.id))
  const label =
    value.length === 0
      ? placeholder
      : allOn
        ? `ทุกสาขา (${num(branches.length)})`
        : value.length === 1
          ? (branches.find((b) => b.id === value[0])?.shortName ?? "1 สาขา")
          : `${num(value.length)} สาขา`
  const toggle = (id: string, on: boolean) => onChange(branches.filter((b) => (b.id === id ? on : sel.has(b.id))).map((b) => b.id))

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" className={cn("h-10 w-[280px] justify-start font-normal", value.length === 0 && "text-muted-foreground", className)}>
          <Building2 className="text-muted-foreground" />
          <span className="flex-1 truncate text-left">{label}</span>
          <ChevronsUpDown className="text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[320px] p-0">
        {branches.length > 6 && (
          <div className="border-b p-2">
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหาสาขา…" className="h-8" />
          </div>
        )}
        <div className="flex items-center justify-between border-b px-3 py-1.5 text-xs">
          <span className="text-muted-foreground">
            เลือกแล้ว {num(value.length)}/{num(branches.length)}
          </span>
          <div className="flex gap-1">
            <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" disabled={allOn} onClick={() => onChange(branches.map((b) => b.id))}>
              เลือกทั้งหมด
            </Button>
            <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" disabled={value.length === 0} onClick={() => onChange([])}>
              ล้าง
            </Button>
          </div>
        </div>
        <div className="max-h-72 overflow-y-auto p-1">
          {shown.length === 0 ? (
            <div className="px-3 py-6 text-center text-xs text-muted-foreground">ไม่พบสาขา</div>
          ) : (
            shown.map((b) => (
              <label key={b.id} className="flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 text-sm hover:bg-muted">
                <Checkbox checked={sel.has(b.id)} onCheckedChange={(c) => toggle(b.id, c === true)} />
                <span className="min-w-0 flex-1 truncate">
                  {b.shortName} <span className="text-xs text-muted-foreground">({b.code})</span>
                </span>
                {carriedBy && <span className="num shrink-0 text-[11px] text-muted-foreground">{num(carriedBy.get(b.id)?.size ?? 0)} ยา</span>}
              </label>
            ))
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}
