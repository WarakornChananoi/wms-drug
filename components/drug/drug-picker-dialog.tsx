"use client"

import { useMemo, useState } from "react"
import { Check, ChevronsUpDown, FilterX, Plus, Search } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { EmptyState } from "@/components/app/bits"
import { drugName, drugSearchText, drugSub } from "@/lib/drug-meta"
import { num } from "@/lib/format"
import type { Drug } from "@/lib/types"
import { cn } from "@/lib/utils"
import { DrugImage } from "./drug-image"

/** rows rendered at once: the list can hold thousands of drugs */
const SHOW_LIMIT = 200

/**
 * Modal drug chooser with search + dosage-form filter.
 * multiple (default): stays open so several drugs can be added.
 * single: picking a drug selects it and closes the modal.
 */
export function DrugPickerDialog({
  drugs,
  onAdd,
  disabledIds,
  meta,
  trigger,
  single = false,
  value = null,
  placeholder = "เลือกรายการยา…",
  className,
  toolbar,
  emptyDescription = "ลองเปลี่ยนคำค้นหาหรือรูปแบบยา",
  title = single ? "เลือกรายการยา" : "เพิ่มรายการยา",
  description = single ? "ค้นหาหรือกรองตามรูปแบบยา แล้วกดเพื่อเลือก" : "ค้นหาหรือกรองตามรูปแบบยา แล้วกดเพื่อเพิ่มเข้ารายการ เลือกได้หลายรายการ",
}: {
  drugs: Drug[]
  onAdd: (id: string) => void
  /** drugs already in the list: shown as added */
  disabledIds?: Set<string>
  /** extra right-aligned info for each option, e.g. stock on hand */
  meta?: (d: Drug) => React.ReactNode
  /** custom trigger element (default: select-like button showing the chosen drug) */
  trigger?: React.ReactNode
  single?: boolean
  /** chosen drug, for single mode */
  value?: string | null
  placeholder?: string
  /** class for the default trigger */
  className?: string
  /** extra controls after the search/filter row, e.g. a scope switch */
  toolbar?: React.ReactNode
  emptyDescription?: string
  title?: string
  description?: string
}) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState("")
  const [form, setForm] = useState<string>("all")
  const [added, setAdded] = useState(0)

  const onOpenChange = (v: boolean) => {
    setOpen(v)
    if (v) {
      setQ("")
      setAdded(0)
    }
  }

  // search applies first, so the form counts reflect what the filter would show
  const searched = useMemo(() => {
    const s = q.trim().toLowerCase()
    return s ? drugs.filter((d) => drugSearchText(d).includes(s)) : drugs
  }, [drugs, q])
  const formCounts = useMemo(() => {
    const m = new Map<string, number>()
    for (const d of searched) m.set(d.form, (m.get(d.form) ?? 0) + 1)
    return m
  }, [searched])
  const presentForms = useMemo(
    () => [...new Set(drugs.map((d) => d.form))].filter(Boolean).sort((a, b) => a.localeCompare(b, "th")),
    [drugs]
  )
  const matched = form === "all" ? searched : searched.filter((d) => d.form === form)
  const shown = matched.slice(0, SHOW_LIMIT)
  const filtered = form !== "all" || q.trim() !== ""

  const selected = single ? drugs.find((d) => d.id === value) : undefined

  const add = (id: string) => {
    if (disabledIds?.has(id)) return
    onAdd(id)
    if (single) setOpen(false)
    else setAdded((n) => n + 1)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button variant="outline" aria-haspopup="dialog" className={cn("h-10 w-full justify-between px-2.5 font-normal", className)}>
            {selected ? (
              <span className="flex min-w-0 items-center gap-2">
                <DrugImage drug={selected} variant="thumb" className="size-6 rounded-md" />
                <span className="truncate">{drugName(selected)}</span>
              </span>
            ) : (
              <span className="text-muted-foreground">{placeholder}</span>
            )}
            <ChevronsUpDown className="opacity-50" />
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="flex h-[min(760px,90dvh)] flex-col gap-0 p-0 sm:max-w-3xl">
        <DialogHeader className="border-b px-5 pt-5 pb-4">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        <div className="border-b px-5 py-3">
          <div className="flex flex-wrap gap-2">
            <div className="relative min-w-[220px] flex-1">
              <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                autoFocus
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="พิมพ์ชื่อยา รหัส ประเภทยา หรือบาร์โค้ด…"
                className="h-9 border-none bg-muted/60 pl-9 shadow-none"
              />
            </div>
            <Select value={form} onValueChange={setForm}>
              <SelectTrigger className="h-9 w-[200px]" aria-label="รูปแบบยา">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">
                  ทุกรูปแบบ <span className="num text-xs text-muted-foreground">({num(searched.length)})</span>
                </SelectItem>
                {presentForms.map((k) => (
                  <SelectItem key={k} value={k}>
                    {k} <span className="num text-xs text-muted-foreground">({num(formCounts.get(k) ?? 0)})</span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {filtered && (
              <Button
                variant="ghost"
                className="h-9 text-muted-foreground"
                onClick={() => {
                  setQ("")
                  setForm("all")
                }}
              >
                <FilterX /> ล้าง
              </Button>
            )}
            {toolbar}
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-2">
          {shown.length === 0 ? (
            <EmptyState icon={Search} title="ไม่พบรายการยา" description={emptyDescription} className="py-10" />
          ) : (
            <ul className="space-y-0.5">
              {shown.map((d) => {
                const isAdded = disabledIds?.has(d.id)
                const isSelected = single && d.id === value
                const sub = drugSub(d)
                return (
                  <li key={d.id}>
                    <button
                      type="button"
                      disabled={isAdded}
                      onClick={() => add(d.id)}
                      className={cn(
                        "group flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left outline-none transition",
                        isAdded ? "cursor-default opacity-60" : "hover:bg-muted focus-visible:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50",
                        isSelected && "bg-primary/5 ring-1 ring-primary/30"
                      )}
                    >
                      <DrugImage drug={d} variant="thumb" className="size-10 rounded-md" />
                      <div className="min-w-0 flex-1 leading-tight">
                        <div className="truncate text-[13px] font-medium">{drugName(d)}</div>
                        <div className="truncate text-[11px] text-muted-foreground">
                          <span className="font-mono">{d.code}</span>
                          {sub && <> · {sub}</>}
                        </div>
                        <div className="mt-0.5 truncate text-[11px] text-muted-foreground">
                          {[d.form, d.packSize, d.unit].filter(Boolean).join(" · ")}
                        </div>
                      </div>
                      {meta && <div className="shrink-0 text-right text-[11px] text-muted-foreground">{meta(d)}</div>}
                      <span
                        className={cn(
                          "flex h-7 shrink-0 items-center gap-1 rounded-md px-2.5 text-xs font-medium",
                          isAdded || isSelected ? "text-primary" : "ring-1 ring-border group-hover:bg-primary group-hover:text-primary-foreground group-hover:ring-primary"
                        )}
                      >
                        {isAdded || isSelected ? (
                          <>
                            <Check className="size-3.5" /> {isSelected ? "เลือกอยู่" : "เพิ่มแล้ว"}
                          </>
                        ) : single ? (
                          "เลือก"
                        ) : (
                          <>
                            <Plus className="size-3.5" /> เพิ่ม
                          </>
                        )}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>

        <DialogFooter className="m-0 flex-row items-center justify-between rounded-b-xl border-t bg-muted/40 px-5 py-3 sm:justify-between">
          <div className="text-xs text-muted-foreground">
            แสดง <b className="num text-foreground">{num(shown.length)}</b>
            {matched.length > shown.length ? ` จาก ${num(matched.length)} รายการที่ตรงเงื่อนไข — พิมพ์เพื่อค้นหาเพิ่ม` : ` จาก ${num(drugs.length)} รายการ`}
            {added > 0 && (
              <>
                {" "}
                · เพิ่มแล้ว <b className="num text-primary">{num(added)}</b> รายการ
              </>
            )}
          </div>
          <Button variant={single ? "outline" : "default"} onClick={() => setOpen(false)}>
            {single ? "ยกเลิก" : "เสร็จสิ้น"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
