"use client"

import { useMemo, useState } from "react"
import { AlertTriangle, ArrowRight, Boxes, PackageOpen, Search, Truck, X } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { DrugImage } from "@/components/drug/drug-image"
import { useCurrent } from "@/hooks/use-current"
import { shipRequisition } from "@/lib/actions"
import { baht, dateShort, num } from "@/lib/format"
import { branchMap, daysUntil, drugMap, lotsAt } from "@/lib/selectors"
import { useDatabase, useDB } from "@/lib/store"
import type { Requisition } from "@/lib/types"
import { cn } from "@/lib/utils"
import { drugName } from "@/lib/drug-meta"

/** lot chips shown per row before collapsing into "+N" */
const LOTS_SHOWN = 3
/** the search / filter bar appears only when the list is long enough to need it */
const SEARCH_FROM = 6

type Filter = "all" | "short"

export function ShipDialog({ req, open, onOpenChange }: { req: Requisition; open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[92dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl">
        {/* mounted only while open, so search/filter reset each time */}
        {open && <ShipBody req={req} onClose={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  )
}

function ShipBody({ req, onClose }: { req: Requisition; onClose: () => void }) {
  const db = useDatabase()
  const commit = useDB((s) => s.commit)
  const { user } = useCurrent()
  const bm = branchMap(db.branches)
  const dm = drugMap(db.drugs)
  const from = bm.get(req.fromBranchId)!
  const to = bm.get(req.toBranchId)!
  const warn = db.settings.expiryWarnDays

  const [query, setQuery] = useState("")
  const [filter, setFilter] = useState<Filter>("all")

  // FEFO allocation preview: same order shipRequisition consumes lots in
  const rows = useMemo(
    () =>
      req.items
        .filter((it) => (it.approvedQty ?? 0) > 0)
        .flatMap((it) => {
          const drug = dm.get(it.drugId)
          if (!drug) return []
          const want = it.approvedQty ?? 0
          let left = want
          const lots: { lotNo: string; expiryDate: string | null; qty: number; cost: number }[] = []
          for (const l of lotsAt(db, req.toBranchId, it.drugId)) {
            if (left <= 0) break
            const t = Math.min(l.qty, left)
            lots.push({ lotNo: l.lotNo, expiryDate: l.expiryDate, qty: t, cost: l.cost })
            left -= t
          }
          return [{ it, drug, want, ship: want - left, shortage: left, lots }]
        }),
    [db, dm, req]
  )

  const totals = useMemo(
    () => ({
      units: rows.reduce((s, r) => s + r.ship, 0),
      lots: rows.reduce((s, r) => s + r.lots.length, 0),
      value: rows.reduce((s, r) => s + r.lots.reduce((a, l) => a + l.qty * l.cost, 0), 0),
      short: rows.filter((r) => r.shortage > 0).length,
      nothing: rows.every((r) => r.ship === 0),
    }),
    [rows]
  )

  const q = query.trim().toLowerCase()
  const visible = rows.filter(
    (r) =>
      (filter === "all" || r.shortage > 0) &&
      (!q || [drugName(r.drug), r.drug.code, ...r.lots.map((l) => l.lotNo)].some((s) => s?.toLowerCase().includes(q)))
  )

  const ship = () => {
    commit((d) => shipRequisition(d, req.id, user.id))
    toast.success(`จัดส่ง ${req.code} แล้ว`, { description: `แจ้ง${from.shortName}ให้ยืนยันรับยา` })
    onClose()
  }

  return (
    <>
      {/* header */}
      <div className="relative shrink-0 overflow-hidden border-b px-5 pt-5 pb-4 sm:px-6">
        <div className="pointer-events-none absolute -top-20 -right-16 size-56 rounded-full bg-linear-to-br from-indigo-200/50 to-sky-200/40 blur-3xl" />
        <div className="relative flex items-start gap-3.5 pr-8">
          <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-linear-to-br from-indigo-500 to-sky-500 text-white shadow-sm shadow-indigo-500/30">
            <Truck className="size-5" />
          </div>
          <div className="min-w-0">
            <DialogTitle className="text-lg font-semibold">
              จัดส่งยาตามใบเบิก <span className="font-mono">{req.code}</span>
            </DialogTitle>
            <DialogDescription className="mt-1 text-xs">ระบบจัดสรรล็อตแบบ FEFO (หมดอายุก่อน จ่ายก่อน) และตัดสต็อกคลังกลางทันทีที่ยืนยัน</DialogDescription>
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-xs">
              <span className="rounded-lg bg-indigo-50 px-2 py-1 font-medium text-indigo-800">{to.shortName}</span>
              <ArrowRight className="size-3.5 text-muted-foreground" />
              <span className="rounded-lg bg-sky-50 px-2 py-1 font-medium text-sky-800">{from.shortName}</span>
            </div>
          </div>
        </div>

        <div className="relative mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Stat label="รายการ" value={num(rows.length)} />
          <Stat label="จำนวนรวม" value={num(totals.units)} unit="หน่วย" />
          <Stat label="ล็อตที่ใช้" value={num(totals.lots)} unit="ล็อต" />
          <Stat label="มูลค่าทุน" value={baht(totals.value)} />
        </div>

        {totals.short > 0 && (
          <div className="relative mt-3 flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 ring-1 ring-amber-200">
            <AlertTriangle className="mt-px size-3.5 shrink-0" />
            <span>
              สต็อกคลังกลางไม่พอสำหรับ <b>{num(totals.short)}</b> รายการ ระบบจะจัดส่งเท่าที่มี
              {rows.length >= SEARCH_FROM && (
                <button type="button" className="ml-1.5 font-medium underline underline-offset-2" onClick={() => setFilter("short")}>
                  ดูรายการที่ขาด
                </button>
              )}
            </span>
          </div>
        )}
      </div>

      {/* search / filter for long lists */}
      {rows.length >= SEARCH_FROM && (
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b bg-muted/30 px-5 py-2.5 sm:px-6">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="ค้นหาชื่อยา รหัสยา หรือเลขล็อต" className="h-8 bg-card pr-8 pl-8" />
            {query && (
              <button type="button" aria-label="ล้างคำค้นหา" onClick={() => setQuery("")} className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground">
                <X className="size-3.5" />
              </button>
            )}
          </div>
          {totals.short > 0 && (
            <div className="flex rounded-lg bg-card p-0.5 text-xs ring-1 ring-border">
              {(["all", "short"] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFilter(f)}
                  className={cn("rounded-[calc(var(--radius-lg)-2px)] px-2.5 py-1 font-medium transition-colors", filter === f ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}
                >
                  {f === "all" ? `ทั้งหมด ${num(rows.length)}` : `ขาด ${num(totals.short)}`}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* item list: the only part that scrolls */}
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {visible.length ? (
          <ul className="divide-y">
            {visible.map(({ it, drug, want, ship, shortage, lots }) => {
              const pct = want ? Math.round((ship / want) * 100) : 0
              const extra = lots.length - LOTS_SHOWN
              return (
                <li key={it.drugId} className={cn("flex gap-3.5 px-5 py-3.5 sm:px-6", shortage > 0 && "bg-amber-50/40")}>
                  <DrugImage drug={drug} variant="thumb" className="size-14 shrink-0 rounded-xl" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="truncate font-medium" title={drugName(drug)}>
                          {drugName(drug)}
                        </div>
                        <div className="truncate text-[11px] text-muted-foreground">
                          <span className="font-mono">{drug.code}</span> · {drug.unit}
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <div className="num font-semibold">
                          {num(ship)}
                          {shortage > 0 && <span className="font-normal text-muted-foreground"> / {num(want)}</span>}{" "}
                          <span className="text-xs font-normal text-muted-foreground">{drug.unit}</span>
                        </div>
                        {shortage > 0 && <div className="text-[11px] font-medium text-amber-700">ขาด {num(shortage)}</div>}
                      </div>
                    </div>

                    {shortage > 0 && (
                      <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-amber-100">
                        <div className="h-full rounded-full bg-amber-500" style={{ width: `${pct}%` }} />
                      </div>
                    )}

                    <div className="mt-2 flex flex-wrap gap-1">
                      {lots.slice(0, LOTS_SHOWN).map((l) => (
                        <LotChip key={l.lotNo} lot={l} warn={warn} />
                      ))}
                      {extra > 0 && (
                        <span
                          className="rounded-md bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground"
                          title={lots
                            .slice(LOTS_SHOWN)
                            .map((l) => `${l.lotNo}${l.expiryDate ? ` · exp ${dateShort(l.expiryDate)}` : ""} · ×${num(l.qty)}`)
                            .join("\n")}
                        >
                          +{num(extra)} ล็อต
                        </span>
                      )}
                      {!lots.length && <span className="rounded-md bg-rose-50 px-1.5 py-0.5 text-[11px] text-rose-700">ไม่มีสต็อกในคลังกลาง</span>}
                    </div>
                  </div>
                </li>
              )
            })}
          </ul>
        ) : (
          <div className="grid place-items-center gap-2 px-6 py-14 text-center text-sm text-muted-foreground">
            <PackageOpen className="size-8 opacity-50" />
            ไม่พบรายการที่ตรงกับการค้นหา
          </div>
        )}
      </div>

      {/* footer */}
      <div className="flex shrink-0 flex-col-reverse gap-2 border-t bg-muted/50 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Boxes className="size-3.5" />
          {visible.length !== rows.length
            ? `แสดง ${num(visible.length)} จาก ${num(rows.length)} รายการ`
            : `จัดส่ง ${num(rows.length)} รายการ · ${num(totals.units)} หน่วย`}
        </div>
        <div className="flex flex-col-reverse gap-2 sm:flex-row">
          <Button variant="outline" onClick={onClose}>
            ยกเลิก
          </Button>
          <Button onClick={ship} disabled={totals.nothing}>
            <Truck /> ยืนยันจัดส่ง
          </Button>
        </div>
      </div>
    </>
  )
}

function Stat({ label, value, unit }: { label: string; value: string; unit?: string }) {
  return (
    <div className="rounded-xl bg-card/80 px-3 py-2 ring-1 ring-border/70 ring-inset">
      <div className="text-[11px] text-muted-foreground">{label}</div>
      <div className="num truncate text-sm font-semibold">
        {value} {unit && <span className="text-[11px] font-normal text-muted-foreground">{unit}</span>}
      </div>
    </div>
  )
}

function LotChip({ lot, warn }: { lot: { lotNo: string; expiryDate: string | null; qty: number }; warn: number }) {
  if (!lot.expiryDate)
    return (
      <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-700" title="ไม่มีข้อมูลวันหมดอายุ">
        {lot.lotNo} · ×{num(lot.qty)}
      </span>
    )
  const d = daysUntil(lot.expiryDate)
  const tone = d < 0 ? "bg-rose-50 text-rose-700" : d <= warn ? "bg-amber-50 text-amber-800" : "bg-indigo-50 text-indigo-700"
  return (
    <span className={cn("rounded-md px-1.5 py-0.5 font-mono text-[11px]", tone)} title={d < 0 ? "หมดอายุแล้ว" : `หมดอายุในอีก ${num(d)} วัน`}>
      {lot.lotNo} · exp {dateShort(lot.expiryDate)} · ×{num(lot.qty)}
    </span>
  )
}
