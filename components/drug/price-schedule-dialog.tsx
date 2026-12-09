"use client"

import { useEffect, useMemo, useState } from "react"
import { ArrowDownRight, ArrowLeft, ArrowUpRight, CalendarClock, Eraser, History, Pencil, Plus, Save, Search, X, Zap } from "lucide-react"
import { toast } from "sonner"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Table, TableBody, TableCell, TableHeader, TableRow } from "@/components/ui/table"
import { EmptyState, Pill } from "@/components/app/bits"
import { TablePagination } from "@/components/app/table-pagination"
import { SortableHead } from "@/components/app/sortable-head"
import { DrugImage } from "@/components/drug/drug-image"
import { useCurrent } from "@/hooks/use-current"
import { usePagination } from "@/hooks/use-pagination"
import { useSort } from "@/hooks/use-sort"
import { cancelPriceSchedule, runPriceScheduleNow, savePriceSchedule } from "@/lib/actions"
import { branchDrugIds, centralPricesOn, isoDay } from "@/lib/central"
import { drugName, drugSearchText, uomLabel } from "@/lib/drug-meta"
import { baht2, dateTime, num } from "@/lib/format"
import { userName } from "@/lib/selectors"
import { useDatabase, useDB } from "@/lib/store"
import type { Branch, Database, Drug, PriceSchedule, PriceScheduleLine } from "@/lib/types"
import { cn } from "@/lib/utils"

/** value for <input type="datetime-local"> (local time, minutes) */
function localInput(d: Date) {
  const p = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}

function tomorrowAt(hour: number) {
  const d = new Date()
  d.setDate(d.getDate() + 1)
  d.setHours(hour, 0, 0, 0)
  return d
}

const keyOf = (drugId: string, uom: string) => `${drugId}|${uom}`

/**
 * Price as typed, kept to a plain amount: digits and one decimal point (2 places), no leading
 * zeros ("0001" → "1", "00.5" → "0.5", ".5" → "0.5"), commas and other characters dropped.
 */
function cleanPrice(raw: string) {
  let s = raw.replace(/[^\d.]/g, "")
  const dot = s.indexOf(".")
  if (dot >= 0) s = s.slice(0, dot + 1) + s.slice(dot + 1).replace(/\./g, "").slice(0, 2)
  s = s.replace(/^0+(?=\d)/, "")
  return s.startsWith(".") ? `0${s}` : s
}

/** pending schedules of one or more branches, soonest first */
export function usePendingSchedules(branchIds: string | string[]) {
  const db = useDatabase()
  const list = db.priceSchedules
  const key = ([] as string[]).concat(branchIds).join("|")
  return useMemo(() => {
    const ids = new Set(key.split("|"))
    return (list ?? []).filter((s) => ids.has(s.branchId) && s.status === "pending").sort((a, b) => a.runAt.localeCompare(b.runAt))
  }, [list, key])
}

/** the prices a schedule sets; early schedules (no lines) took the central price at run time */
function linesOf(db: Database, s: PriceSchedule): PriceScheduleLine[] {
  if (s.lines) return s.lines
  const day = isoDay(new Date(s.runAt))
  const drugs = new Map(db.drugs.map((d) => [d.id, d]))
  return s.drugIds.flatMap((drugId) => {
    const d = drugs.get(drugId)
    return d ? [...centralPricesOn(db.prices, d, day)].map(([uom, price]) => ({ drugId, uom, price })) : []
  })
}

type View = { mode: "list" } | { mode: "edit"; schedule: PriceSchedule | null }

/**
 * Scheduled central price updates (main branch only): a table to set each drug's new central selling
 * price, saved per date/time and editable until it runs; at that time (or on "อัปเดตทันที") the
 * central prices change and the sub branches are asked to review them.
 */
export function PriceScheduleDialog({ branch, onClose }: { branch: Branch; onClose: () => void }) {
  const pending = usePendingSchedules(branch.id)
  const [view, setView] = useState<View>(() => (pending.length ? { mode: "list" } : { mode: "edit", schedule: null }))

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="gap-4 sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CalendarClock className="size-5 text-primary" /> ตั้งเวลาอัปเดตราคาคลังกลาง
          </DialogTitle>
          <DialogDescription>
            ตั้งราคาขายใหม่ของคลังกลางแต่ละรายการยาและวันเวลาที่มีผล บันทึกไว้แก้ไขภายหลังได้ เมื่อถึงเวลาระบบจะอัปเดตราคาให้อัตโนมัติ (หรือกดอัปเดตทันที)
            แล้วสาขาย่อยจะได้รับแจ้งให้ตรวจสอบราคาใหม่
          </DialogDescription>
        </DialogHeader>
        {view.mode === "list" ? (
          <ScheduleList branch={branch} onNew={() => setView({ mode: "edit", schedule: null })} onEdit={(s) => setView({ mode: "edit", schedule: s })} onClose={onClose} />
        ) : (
          <ScheduleEditor
            key={view.schedule?.id ?? "new"}
            branch={branch}
            schedule={view.schedule}
            pendingCount={pending.length}
            onBack={() => setView({ mode: "list" })}
            onClose={onClose}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

/* --------------------------------- editor --------------------------------- */

interface Row {
  key: string
  drug: Drug
  uom: string
  /** central price in effect now */
  current: number | null
  /** central price in effect on the chosen day from the price file, when it differs from now */
  onDay: number | null
}

function ScheduleEditor({
  branch: b,
  schedule,
  pendingCount,
  onBack,
  onClose,
}: {
  branch: Branch
  schedule: PriceSchedule | null
  pendingCount: number
  onBack: () => void
  onClose: () => void
}) {
  const db = useDatabase()
  const commit = useDB((s) => s.commit)
  const { user } = useCurrent()
  const [runAt, setRunAt] = useState(() => localInput(schedule ? new Date(schedule.runAt) : tomorrowAt(8)))
  const [note, setNote] = useState(schedule?.note ?? "")
  /** new price per drug + unit, as typed ("" = not set) */
  const [prices, setPrices] = useState<Map<string, string>>(() => new Map(schedule ? linesOf(db, schedule).map((l) => [keyOf(l.drugId, l.uom), String(l.price)]) : []))
  const [q, setQ] = useState("")
  // drugs the schedule being edited already prices: listed first, even if no longer in central stock
  const [savedDrugs] = useState(() => new Set(schedule ? linesOf(db, schedule).map((l) => l.drugId) : []))
  const [confirmNow, setConfirmNow] = useState(false)
  // current time, refreshed so a time that has just passed can no longer be scheduled
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30_000)
    return () => clearInterval(t)
  }, [])

  const when = runAt ? new Date(runAt) : null
  const whenOk = !!when && !Number.isNaN(when.getTime())
  const future = whenOk && when!.getTime() > now.getTime()
  // the input is local "yyyy-mm-ddThh:mm": its date part is the local day
  const day = whenOk ? runAt.slice(0, 10) : isoDay(now)

  // one row per drug + unit the central warehouse carries: the central price now (and on the chosen
  // day if a price-file row takes over before then)
  const rows = useMemo(() => {
    const stocked = branchDrugIds(db, b.id)
    const today = isoDay(new Date())
    const out: Row[] = []
    for (const drug of db.drugs) {
      if (!drug.active || drug.pharmacyId !== b.pharmacyId || !(stocked.has(drug.id) || savedDrugs.has(drug.id))) continue
      const curPrices = centralPricesOn(db.prices, drug, today)
      const then = day === today ? curPrices : centralPricesOn(db.prices, drug, day)
      const uoms = new Set([...curPrices.keys(), ...then.keys()])
      if (!uoms.size) uoms.add("")
      for (const uom of uoms) {
        const current = curPrices.get(uom) ?? null
        const onDay = then.get(uom) ?? null
        out.push({ key: keyOf(drug.id, uom), drug, uom, current, onDay: onDay !== current ? onDay : null })
      }
    }
    const first = (r: Row) => (savedDrugs.has(r.drug.id) ? 0 : 1)
    return out.sort((x, y) => first(x) - first(y) || x.drug.code.localeCompare(y.drug.code) || x.uom.localeCompare(y.uom))
  }, [db, b.id, b.pharmacyId, day, savedDrugs])

  const rowByKey = useMemo(() => new Map(rows.map((r) => [r.key, r])), [rows])
  const parsed = (v: string | undefined) => (v === undefined || v.trim() === "" ? null : Number(v))
  const bad = (v: string | undefined) => {
    const n = parsed(v)
    return n !== null && (!Number.isFinite(n) || n < 0)
  }

  const setKeys = [...prices.entries()].filter(([, v]) => v.trim() !== "")
  const invalid = setKeys.filter(([, v]) => bad(v)).length
  const lines: PriceScheduleLine[] = setKeys
    .filter(([, v]) => !bad(v))
    .map(([k, v]) => {
      const i = k.indexOf("|")
      return { drugId: k.slice(0, i), uom: k.slice(i + 1), price: Math.round(Number(v) * 100) / 100 }
    })

  const t = q.trim().toLowerCase()
  const shown = rows.filter((r) => {
    return !t || drugSearchText(r.drug).includes(t)
  })
  const newPrice = (r: Row) => {
    const v = prices.get(r.key)
    return bad(v) ? undefined : parsed(v)
  }
  const sort = useSort(
    shown,
    {
      name: (r) => drugName(r.drug),
      uom: (r) => uomLabel(r.drug, r.uom),
      current: (r) => r.current,
      next: (r) => newPrice(r),
      diff: (r) => {
        const n = newPrice(r)
        const base = r.onDay ?? r.current
        return n == null || base === null ? undefined : n - base
      },
    },
    { freezeKey: (r) => r.key }
  )
  const pg = usePagination(sort.rows, { pageSize: 20, resetKey: `${b.id}|${q}|${day}|${sort.id}` })

  // another schedule of this branch at the same minute: saving merges into it
  const minute = whenOk ? Math.floor(when!.getTime() / 60000) : null
  const clash = useMemo(
    () =>
      minute === null
        ? undefined
        : (db.priceSchedules ?? []).find(
            (s) => s.status === "pending" && s.branchId === b.id && s.id !== schedule?.id && Math.floor(new Date(s.runAt).getTime() / 60000) === minute
          ),
    [db.priceSchedules, b.id, schedule?.id, minute]
  )

  const setPrice = (key: string, v: string) =>
    setPrices((m) => {
      const n = new Map(m)
      if (v === "") n.delete(key)
      else n.set(key, v)
      return n
    })
  const canSave = lines.length > 0 && invalid === 0
  const save = () => {
    if (!canSave || !future || when!.getTime() <= new Date().getTime()) return
    commit((d) => savePriceSchedule(d, { id: schedule?.id, branchId: b.id, runAt: when!.toISOString(), lines, note }, user.id)[0])
    toast.success(clash ? `รวมเข้ากับรายการที่ตั้งไว้ ${dateTime(when!)} แล้ว` : schedule ? "บันทึกการแก้ไขแล้ว" : `ตั้งเวลาอัปเดตราคา ${num(lines.length)} รายการแล้ว`, {
      description: `ราคาคลังกลางจะเปลี่ยนเมื่อ ${dateTime(when!)}`,
    })
    onBack()
  }
  const runNow = () => {
    if (!canSave) return
    let applied = 0
    commit((d) => {
      const [saved, s] = savePriceSchedule(d, { id: schedule?.id, branchId: b.id, runAt: new Date().toISOString(), lines, note, merge: false }, user.id)
      const [next, done] = runPriceScheduleNow(saved, s.id, user.id)
      applied = done?.applied ?? 0
      return next
    })
    toast.success("อัปเดตราคาคลังกลางทันทีแล้ว", { description: applied ? `เปลี่ยนราคา ${num(applied)} รายการ — สาขาย่อยจะได้รับแจ้งให้ตรวจสอบ` : "ราคาตรงกับที่ตั้งไว้อยู่แล้ว" })
    setConfirmNow(false)
    onBack()
  }

  return (
    <>
      <div className="grid gap-3 md:grid-cols-[230px_1fr]">
        <div className="grid content-start gap-1.5">
          <Label htmlFor="ps-at">มีผลเมื่อ</Label>
          <Input id="ps-at" type="datetime-local" value={runAt} min={localInput(now)} onChange={(e) => setRunAt(e.target.value)} aria-invalid={(whenOk && !future) || undefined} />
          {whenOk && !future && <span className="text-xs text-rose-600">เวลาต้องอยู่ในอนาคต (หรือกด “อัปเดตทันที”)</span>}
          {clash && future && <span className="text-xs text-amber-700">มีรายการตั้งไว้เวลานี้แล้ว — บันทึกแล้วจะรวมกัน</span>}
        </div>
        <div className="grid content-start gap-1.5">
          <Label className="text-muted-foreground">เลือกเร็ว</Label>
          <div className="flex flex-wrap gap-1.5">
            {[0, 8].map((h) => (
              <Chip key={h} active={runAt === localInput(tomorrowAt(h))} onClick={() => setRunAt(localInput(tomorrowAt(h)))}>
                พรุ่งนี้ {String(h).padStart(2, "0")}:00
              </Chip>
            ))}
          </div>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl ring-1 ring-border">
        <div className="flex flex-wrap items-center gap-2 border-b bg-muted/30 p-2">
          <div className="relative min-w-44 flex-1">
            <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหายาในคลังกลาง ชื่อ รหัส…" className="h-9 border-none bg-background pl-9 shadow-none" />
          </div>
          <Button variant="ghost" size="sm" className="h-9 text-muted-foreground" disabled={!prices.size} onClick={() => setPrices(new Map())}>
            <Eraser /> ล้าง
          </Button>
        </div>
        <div className="max-h-[min(24rem,42vh)] overflow-y-auto">
          {shown.length === 0 ? (
            <EmptyState
              icon={CalendarClock}
              title={t ? "ไม่พบรายการ" : "ยังไม่มียาในคลังกลาง"}
              description={t ? "ไม่มีรายการยาในคลังกลางที่ตรงกับคำค้น" : "รับยาเข้าคลังหรือนำเข้าไฟล์ stock ก่อน"}
              className="py-8"
            />
          ) : (
            <Table>
              <TableHeader className="sticky top-0 z-10 bg-card">
                <TableRow className="bg-muted/40 text-xs">
                  <SortableHead sort={sort} k="name" className="pl-4">รายการยา</SortableHead>
                  <SortableHead sort={sort} k="uom">หน่วย</SortableHead>
                  <SortableHead sort={sort} k="current" className="text-right">ราคาปัจจุบัน</SortableHead>
                  <SortableHead sort={sort} k="next" className="w-36">ราคาใหม่</SortableHead>
                  <SortableHead sort={sort} k="diff" className="pr-4 text-right">ส่วนต่าง</SortableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pg.rows.map((r) => {
                  const v = prices.get(r.key) ?? ""
                  const n = parsed(v)
                  const err = bad(v)
                  // compared with the price that would be in effect at that time without this schedule
                  const base = r.onDay ?? r.current
                  const diff = n !== null && !err && base !== null ? n - base : null
                  return (
                    <TableRow key={r.key} className={cn(v.trim() && !err && "bg-primary/5")}>
                      <TableCell className="pl-4">
                        <div className="flex items-center gap-3">
                          <DrugImage drug={r.drug} variant="thumb" className="size-8 shrink-0" />
                          <div className="min-w-0 max-w-[16rem] leading-tight">
                            <div className="truncate text-sm font-medium" title={drugName(r.drug)}>
                              {drugName(r.drug)}
                            </div>
                            <div className="font-mono text-[11px] text-muted-foreground">{r.drug.code}</div>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="text-xs">{uomLabel(r.drug, r.uom)}</TableCell>
                      <TableCell className="text-right text-sm">
                        <div className="num">{r.current === null ? <span className="text-muted-foreground">ยังไม่มี</span> : baht2(r.current)}</div>
                        {r.onDay !== null && <div className="text-[11px] text-amber-700">ไฟล์ราคา ณ วันนั้น {baht2(r.onDay)}</div>}
                      </TableCell>
                      <TableCell>
                        <div className="relative">
                          <span className="pointer-events-none absolute inset-y-0 left-2.5 flex items-center text-xs text-muted-foreground">฿</span>
                          <Input
                            type="text"
                            inputMode="decimal"
                            autoComplete="off"
                            value={v}
                            onChange={(e) => setPrice(r.key, cleanPrice(e.target.value))}
                            placeholder={base !== null ? String(base) : ""}
                            aria-label={`ราคาใหม่ ${drugName(r.drug)} ${uomLabel(r.drug, r.uom)}`}
                            aria-invalid={err || undefined}
                            className="num h-8 pr-7 pl-6 text-right"
                          />
                          {v && (
                            <button
                              type="button"
                              onClick={() => setPrice(r.key, "")}
                              className="absolute inset-y-0 right-1.5 flex items-center text-muted-foreground hover:text-foreground"
                              aria-label="ล้างราคา"
                            >
                              <X className="size-3.5" />
                            </button>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="pr-4 text-right">
                        {err ? (
                          <span className="text-xs text-rose-600">ราคาไม่ถูกต้อง</span>
                        ) : n === null ? (
                          <span className="text-xs text-muted-foreground">-</span>
                        ) : diff === null ? (
                          <Pill className="bg-violet-50 text-violet-700 ring-violet-200">ราคาแรก</Pill>
                        ) : diff === 0 ? (
                          <span className="text-xs text-muted-foreground">เท่าเดิม</span>
                        ) : (
                          <span className={cn("num inline-flex items-center gap-0.5 text-sm font-medium", diff > 0 ? "text-rose-600" : "text-sky-600")}>
                            {diff > 0 ? <ArrowUpRight className="size-3.5" /> : <ArrowDownRight className="size-3.5" />}
                            {diff > 0 ? "+" : ""}
                            {baht2(diff)}
                            {base ? <span className="text-xs font-normal">({diff > 0 ? "+" : ""}{((diff / base) * 100).toFixed(1)}%)</span> : null}
                          </span>
                        )}
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          )}
        </div>
        <TablePagination pagination={pg} className="border-t px-4" />
      </div>

      <div className="grid gap-1.5">
        <Label htmlFor="ps-note">หมายเหตุ (ไม่บังคับ)</Label>
        <Input id="ps-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="เช่น ปรับราคาตามประกาศคลังกลาง ม.ค. 70" />
      </div>

      <DialogFooter className="items-center gap-2 sm:justify-between">
        <span className="text-xs text-muted-foreground">
          ตั้งราคา {num(lines.length)} รายการ
          {invalid > 0 && <span className="text-rose-600"> · ราคาไม่ถูกต้อง {num(invalid)} รายการ</span>}
          {lines.some((l) => !rowByKey.has(keyOf(l.drugId, l.uom))) && " · มีรายการยาที่ถูกปิดใช้งานแล้ว"}
        </span>
        <div className="flex flex-wrap gap-2">
          {schedule || pendingCount > 0 ? (
            <Button variant="outline" onClick={onBack}>
              <ArrowLeft /> รายการที่ตั้งไว้
            </Button>
          ) : (
            <Button variant="outline" onClick={onClose}>
              ปิด
            </Button>
          )}
          <Button variant="secondary" disabled={!canSave} onClick={() => setConfirmNow(true)}>
            <Zap /> อัปเดตทันที
          </Button>
          <Button disabled={!canSave || !future} onClick={save}>
            <Save /> {schedule ? "บันทึกการแก้ไข" : "บันทึกตั้งเวลา"}
          </Button>
        </div>
      </DialogFooter>

      <AlertDialog open={confirmNow} onOpenChange={setConfirmNow}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>อัปเดตราคา {num(lines.length)} รายการทันที?</AlertDialogTitle>
            <AlertDialogDescription>
              ราคาคลังกลางจะเปลี่ยนตามตารางตั้งแต่ตอนนี้ โดยไม่ต้องรอถึงเวลา{schedule ? " และรายการตั้งเวลานี้จะเสร็จสิ้น" : ""} สาขาย่อยจะได้รับแจ้งให้ตรวจสอบราคาใหม่
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>ยกเลิก</AlertDialogCancel>
            <AlertDialogAction onClick={runNow}>
              <Zap /> อัปเดตทันที
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn("h-8 rounded-full px-3 text-xs ring-1 transition", active ? "bg-primary/10 text-primary ring-primary/40" : "ring-border hover:bg-muted/60")}
    >
      {children}
    </button>
  )
}

/* ---------------------------------- list ---------------------------------- */

const STATUS: Record<PriceSchedule["status"], { label: string; cls: string }> = {
  pending: { label: "รอถึงเวลา", cls: "bg-amber-50 text-amber-700 ring-amber-200" },
  done: { label: "อัปเดตแล้ว", cls: "bg-emerald-50 text-emerald-700 ring-emerald-200" },
  cancelled: { label: "ยกเลิก", cls: "bg-muted text-muted-foreground ring-border" },
}

function ScheduleList({
  branch,
  onNew,
  onEdit,
  onClose,
}: {
  branch: Branch
  onNew: () => void
  onEdit: (s: PriceSchedule) => void
  onClose: () => void
}) {
  const db = useDatabase()
  const commit = useDB((s) => s.commit)
  const { user } = useCurrent()
  const drugs = useMemo(() => new Map(db.drugs.map((d) => [d.id, d])), [db.drugs])
  const branchId = branch.id
  const pending = usePendingSchedules(branchId)
  const [confirm, setConfirm] = useState<{ kind: "run" | "cancel"; s: PriceSchedule } | null>(null)
  const past = useMemo(
    () =>
      (db.priceSchedules ?? [])
        .filter((s) => s.branchId === branchId && s.status !== "pending")
        .sort((a, b) => (b.doneAt ?? b.runAt).localeCompare(a.doneAt ?? a.runAt))
        .slice(0, 10),
    [db.priceSchedules, branchId]
  )

  const act = () => {
    if (!confirm) return
    const { kind, s } = confirm
    if (kind === "cancel") {
      commit((d) => cancelPriceSchedule(d, s.id))
      toast.success("ยกเลิกการตั้งเวลาแล้ว")
    } else {
      let applied = 0
      commit((d) => {
        const [next, done] = runPriceScheduleNow(d, s.id, user.id)
        applied = done?.applied ?? 0
        return next
      })
      toast.success("อัปเดตราคาคลังกลางทันทีแล้ว", { description: applied ? `เปลี่ยนราคา ${num(applied)} รายการ — สาขาย่อยจะได้รับแจ้งให้ตรวจสอบ` : "ราคาตรงกับที่ตั้งไว้อยู่แล้ว" })
    }
    setConfirm(null)
  }

  const row = (s: PriceSchedule) => {
    const lines = linesOf(db, s)
    const names = [...new Set(lines.map((l) => l.drugId))].map((id) => drugs.get(id)).filter(Boolean).map((d) => drugName(d!))
    const st = STATUS[s.status]
    const isPending = s.status === "pending"
    return (
      <div key={s.id} className={cn("flex flex-wrap items-start gap-3 border-b px-4 py-3 last:border-b-0", !isPending && "opacity-75")}>
        <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-muted text-muted-foreground">
          {isPending ? <CalendarClock className="size-4.5" /> : <History className="size-4.5" />}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold">{dateTime(s.runAt)}</span>
            <Pill className={st.cls}>{st.label}</Pill>
            <span className="text-xs text-muted-foreground">
              ตั้งราคา {num(lines.length)} รายการ
              {s.status === "done" && ` · เปลี่ยนจริง ${num(s.applied ?? 0)} รายการ เมื่อ ${dateTime(s.doneAt ?? s.runAt)}`}
            </span>
          </div>
          <div className="mt-0.5 line-clamp-2 text-xs text-muted-foreground" title={names.join(", ")}>
            {names.slice(0, 4).join(", ")}
            {names.length > 4 && ` และอีก ${num(names.length - 4)} รายการ`}
          </div>
          <div className="mt-0.5 text-[11px] text-muted-foreground">
            ตั้งโดย {userName(db, s.createdBy)} · {dateTime(s.createdAt)}
            {s.updatedAt && ` · แก้ไขล่าสุด ${userName(db, s.updatedBy)} ${dateTime(s.updatedAt)}`}
            {s.note && ` · ${s.note}`}
          </div>
        </div>
        {isPending && (
          <div className="flex flex-wrap items-center gap-1">
            <Button variant="outline" size="sm" onClick={() => onEdit(s)}>
              <Pencil /> แก้ไข
            </Button>
            <Button variant="secondary" size="sm" onClick={() => setConfirm({ kind: "run", s })}>
              <Zap /> อัปเดตทันที
            </Button>
            <Button variant="ghost" size="sm" className="text-rose-600 hover:bg-rose-50 hover:text-rose-700" onClick={() => setConfirm({ kind: "cancel", s })}>
              <X /> ยกเลิก
            </Button>
          </div>
        )}
      </div>
    )
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Button className="ml-auto" onClick={onNew}>
          <Plus /> ตั้งเวลาใหม่
        </Button>
      </div>
      {!pending.length && !past.length ? (
        <div className="rounded-xl ring-1 ring-border">
          <EmptyState icon={CalendarClock} title="ยังไม่ได้ตั้งเวลาอัปเดตราคา" description="กด “ตั้งเวลาใหม่” เพื่อตั้งราคาคลังกลางล่วงหน้า" className="py-10" />
        </div>
      ) : (
        <div className="max-h-[min(30rem,60vh)] overflow-y-auto rounded-xl ring-1 ring-border">
          {pending.length > 0 && (
            <>
              <div className="border-b bg-muted/40 px-4 py-1.5 text-xs font-medium text-muted-foreground">รอถึงเวลา ({num(pending.length)})</div>
              {pending.map(row)}
            </>
          )}
          {past.length > 0 && (
            <>
              <div className="border-b bg-muted/40 px-4 py-1.5 text-xs font-medium text-muted-foreground">ล่าสุด</div>
              {past.map(row)}
            </>
          )}
        </div>
      )}
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          ปิด
        </Button>
      </DialogFooter>

      <AlertDialog open={!!confirm} onOpenChange={(o) => !o && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirm?.kind === "run" ? "อัปเดตราคาที่ตั้งไว้ทันที?" : "ยกเลิกการตั้งเวลานี้?"}</AlertDialogTitle>
            <AlertDialogDescription>
              {confirm &&
                (confirm.kind === "run"
                  ? `ราคาคลังกลางที่ตั้งไว้สำหรับ ${dateTime(confirm.s.runAt)} (${num(linesOf(db, confirm.s).length)} รายการ) จะมีผลตั้งแต่ตอนนี้ และสาขาย่อยจะได้รับแจ้งให้ตรวจสอบ`
                  : `ราคาที่ตั้งไว้สำหรับ ${dateTime(confirm.s.runAt)} จะไม่ถูกอัปเดต`)}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>ไม่ใช่</AlertDialogCancel>
            <AlertDialogAction onClick={act} className={cn(confirm?.kind === "cancel" && "bg-rose-600 hover:bg-rose-700")}>
              {confirm?.kind === "run" ? (
                <>
                  <Zap /> อัปเดตทันที
                </>
              ) : (
                "ยกเลิกการตั้งเวลา"
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
