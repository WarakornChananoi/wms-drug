"use client"

import { useMemo, useState } from "react"
import { Check, ChevronsUpDown, FilterX, Plus, Search } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { EmptyState } from "@/components/app/bits"
import { CATEGORIES, FORMS } from "@/lib/constants"
import { num } from "@/lib/format"
import type { CategoryKey, DosageForm, Drug } from "@/lib/types"
import { cn } from "@/lib/utils"
import { DrugImage } from "./drug-image"

/**
 * Modal drug chooser with search + category / dosage-form filters.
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
  title = single ? "เลือกรายการยา" : "เพิ่มรายการยา",
  description = single ? "ค้นหาหรือกรองตามหมวดยา แล้วกดเพื่อเลือก" : "ค้นหาหรือกรองตามหมวดยา แล้วกดเพื่อเพิ่มเข้ารายการ เลือกได้หลายรายการ",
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
  title?: string
  description?: string
}) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState("")
  const [cat, setCat] = useState<CategoryKey | "all">("all")
  const [form, setForm] = useState<DosageForm | "all">("all")
  const [added, setAdded] = useState(0)

  const onOpenChange = (v: boolean) => {
    setOpen(v)
    if (v) {
      setQ("")
      setAdded(0)
    }
  }

  // search + form apply first, so the category counts reflect what the chips would show
  const searched = useMemo(() => {
    const s = q.trim().toLowerCase()
    return drugs.filter((d) => {
      if (form !== "all" && d.form !== form) return false
      return !s || `${d.code} ${d.genericName} ${d.strength} ${d.thaiName} ${d.barcode ?? ""}`.toLowerCase().includes(s)
    })
  }, [drugs, q, form])
  const catCounts = useMemo(() => {
    const m = new Map<CategoryKey, number>()
    for (const d of searched) m.set(d.category, (m.get(d.category) ?? 0) + 1)
    return m
  }, [searched])
  const presentCats = useMemo(() => {
    const have = new Set(drugs.map((d) => d.category))
    return (Object.keys(CATEGORIES) as CategoryKey[]).filter((k) => have.has(k))
  }, [drugs])
  const presentForms = useMemo(() => {
    const have = new Set(drugs.map((d) => d.form))
    return (Object.keys(FORMS) as DosageForm[]).filter((k) => have.has(k))
  }, [drugs])
  const shown = cat === "all" ? searched : searched.filter((d) => d.category === cat)
  const filtered = cat !== "all" || form !== "all" || q.trim() !== ""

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
                <span className="truncate">
                  {selected.genericName} <span className="text-muted-foreground">{selected.strength}</span>
                </span>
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
              <Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="พิมพ์ชื่อยา รหัส ชื่อไทย หรือบาร์โค้ด…" className="h-9 border-none bg-muted/60 pl-9 shadow-none" />
            </div>
            <Select value={cat} onValueChange={(v) => setCat(v as CategoryKey | "all")}>
              <SelectTrigger className="h-9 w-[230px]" aria-label="หมวดยา">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">
                  ทุกหมวดยา <span className="num text-xs text-muted-foreground">({searched.length})</span>
                </SelectItem>
                {presentCats.map((k) => (
                  <SelectItem key={k} value={k}>
                    <span className="size-2 shrink-0 rounded-full" style={{ background: CATEGORIES[k].color }} />
                    {CATEGORIES[k].label} <span className="num text-xs text-muted-foreground">({catCounts.get(k) ?? 0})</span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={form} onValueChange={(v) => setForm(v as DosageForm | "all")}>
              <SelectTrigger className="h-9 w-[160px]" aria-label="รูปแบบยา">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">ทุกรูปแบบ</SelectItem>
                {presentForms.map((k) => (
                  <SelectItem key={k} value={k}>
                    {FORMS[k].label}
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
                  setCat("all")
                  setForm("all")
                }}
              >
                <FilterX /> ล้าง
              </Button>
            )}
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-2">
          {shown.length === 0 ? (
            <EmptyState icon={Search} title="ไม่พบรายการยา" description="ลองเปลี่ยนคำค้นหาหรือหมวดยา" className="py-10" />
          ) : (
            <ul className="space-y-0.5">
              {shown.map((d) => {
                const isAdded = disabledIds?.has(d.id)
                const isSelected = single && d.id === value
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
                        <div className="truncate text-[13px] font-medium">
                          {d.genericName} <span className="font-normal text-muted-foreground">{d.strength}</span>
                        </div>
                        <div className="truncate text-[11px] text-muted-foreground">
                          <span className="font-mono">{d.code}</span> · {d.thaiName}
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                          <span className="size-1.5 rounded-full" style={{ background: CATEGORIES[d.category].color }} />
                          {CATEGORIES[d.category].label} · {FORMS[d.form].label}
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
            แสดง <b className="num text-foreground">{num(shown.length)}</b> จาก {num(drugs.length)} รายการ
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
