"use client"

import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useEffect, useMemo, useRef, useState } from "react"
import {
  AlarmClock,
  ArrowRight,
  BellRing,
  Boxes,
  CalendarCheck2,
  CalendarDays,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  ClipboardPlus,
  Clock3,
  Columns3,
  Ellipsis,
  Factory,
  Hourglass,
  List,
  MapPin,
  PackageCheck,
  PackagePlus,
  RefreshCcw,
  Truck,
  UserRound,
  X,
  type LucideIcon,
} from "lucide-react"
import { Forbidden } from "@/components/app/bits"
import { DrugImage } from "@/components/drug/drug-image"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { useAlerts } from "@/hooks/use-alerts"
import { useCurrent } from "@/hooks/use-current"
import { dateMed, num, time, timeAgo } from "@/lib/format"
import { branchMap, branchStock, dayKey, daysUntil, drugMap, userName } from "@/lib/selectors"
import { useDatabase } from "@/lib/store"
import type { Drug, ReqEvent } from "@/lib/types"
import { cn } from "@/lib/utils"
import { drugName } from "@/lib/drug-meta"

export default function CalendarPage() {
  const { can } = useCurrent()
  if (!can("dashboard.view")) return <Forbidden />
  return <WarehouseCalendar />
}

// ---------------------------------------------------------------------------
// events
// ---------------------------------------------------------------------------

type Kind = "expiry" | "request" | "shipped" | "received" | "supply" | "update"

const KIND: Record<
  Kind,
  {
    label: string
    icon: LucideIcon
    bar: string
    dot: string
    chip: string
    text: string
  }
> = {
  expiry: {
    label: "ยาหมดอายุ",
    icon: AlarmClock,
    bar: "bg-amber-500",
    dot: "bg-amber-500",
    chip: "bg-amber-50 text-amber-700",
    text: "text-amber-600",
  },
  request: {
    label: "ใบเบิก",
    icon: ClipboardList,
    bar: "bg-indigo-500",
    dot: "bg-indigo-500",
    chip: "bg-indigo-50 text-indigo-600",
    text: "text-indigo-600",
  },
  shipped: {
    label: "จัดส่ง",
    icon: Truck,
    bar: "bg-sky-500",
    dot: "bg-sky-500",
    chip: "bg-sky-50 text-sky-600",
    text: "text-sky-600",
  },
  received: {
    label: "รับยาจากใบเบิก",
    icon: PackageCheck,
    bar: "bg-emerald-500",
    dot: "bg-emerald-500",
    chip: "bg-emerald-50 text-emerald-600",
    text: "text-emerald-600",
  },
  supply: {
    label: "รับจากผู้จำหน่าย",
    icon: Factory,
    bar: "bg-teal-500",
    dot: "bg-teal-500",
    chip: "bg-teal-50 text-teal-600",
    text: "text-teal-600",
  },
  update: {
    label: "อัปเดตสต็อก",
    icon: RefreshCcw,
    bar: "bg-violet-500",
    dot: "bg-violet-500",
    chip: "bg-violet-50 text-violet-600",
    text: "text-violet-600",
  },
}
const ORDER: Kind[] = ["expiry", "request", "shipped", "received", "supply", "update"]

interface DayEvent {
  id: string
  /** local day, YYYY-MM-DD */
  date: string
  /** ISO time; null = all day (lot expiries) */
  at: string | null
  kind: Kind
  title: string
  /** short step label under the time */
  step: string
  meta: { icon: LucideIcon; text: string }[]
  drugs: Drug[]
  /** time since the previous step of the same requisition */
  took?: string
  urgent?: boolean
  links: { label: string; href: string }[]
}

const REQ_STEP: Partial<Record<ReqEvent["status"], { kind: Kind; verb: string; step: string }>> = {
  created: { kind: "request", verb: "สร้างใบเบิก", step: "ส่งคำขอ" },
  approved: { kind: "request", verb: "อนุมัติใบเบิก", step: "อนุมัติ" },
  rejected: { kind: "request", verb: "ปฏิเสธใบเบิก", step: "ปฏิเสธ" },
  cancelled: { kind: "request", verb: "ยกเลิกใบเบิก", step: "ยกเลิก" },
  shipped: { kind: "shipped", verb: "จัดส่งใบเบิก", step: "จัดส่ง" },
  received: { kind: "received", verb: "รับยาตามใบเบิก", step: "รับยา" },
}

function duration(ms: number) {
  const min = Math.max(1, Math.round(ms / 60000))
  if (min < 60) return `${min} นาที`
  const h = Math.floor(min / 60)
  if (h < 24) return min % 60 ? `${h} ชม. ${min % 60} นาที` : `${h} ชม.`
  return `${Math.round(h / 24)} วัน`
}

/** the branch's dated work; with `drug`, only what touches that drug, quantities counted for it alone */
function useBranchEvents(drug: Drug | null): DayEvent[] {
  const db = useDatabase()
  const { branch } = useCurrent()
  return useMemo(() => {
    if (!branch) return []
    const bm = branchMap(db.branches)
    const dm = drugMap(db.drugs)
    const pick = (ids: string[]) => ids.map((id) => dm.get(id)).filter((d): d is Drug => !!d)
    const out: DayEvent[] = []

    // lots still on the shelf, on their expiry day
    for (const r of branchStock(db, branch.id)) {
      if (drug && r.drug.id !== drug.id) continue
      for (const l of r.lots) {
        if (l.qty <= 0 || !l.expiryDate) continue
        out.push({
          id: `exp-${l.id}`,
          date: l.expiryDate.slice(0, 10),
          at: null,
          kind: "expiry",
          title: drugName(r.drug),
          step: "หมดอายุ",
          meta: [
            {
              icon: Boxes,
              text: `Lot ${l.lotNo} · ${num(l.qty)} ${r.drug.unit}`,
            },
            {
              icon: MapPin,
              text: r.item?.location ? `ชั้นวาง ${r.item.location}` : branch.shortName,
            },
          ],
          drugs: [r.drug],
          urgent: daysUntil(l.expiryDate) <= db.settings.expiryCriticalDays,
          links: [
            { label: "ดูข้อมูลยา", href: `/drugs/${r.drug.id}` },
            { label: "ดูยาใกล้หมดอายุ", href: "/inventory?status=expiring" },
          ],
        })
      }
    }

    // every step of requisitions this branch sent or serves
    for (const r of db.requisitions) {
      if (r.fromBranchId !== branch.id && r.toBranchId !== branch.id) continue
      const line = drug ? r.items.find((i) => i.drugId === drug.id) : undefined
      if (drug && !line) continue
      const from = bm.get(r.fromBranchId)?.shortName ?? "-"
      const to = bm.get(r.toBranchId)?.shortName ?? "-"
      const lines = line ? [line] : r.items
      const drugs = drug ? [drug] : pick(r.items.map((i) => i.drugId))
      r.history.forEach((h, i) => {
        const s = REQ_STEP[h.status]
        if (!s) return
        const qty = lines.reduce(
          (sum, it) =>
            sum + ((h.status === "shipped" ? it.shippedQty : h.status === "received" ? it.receivedQty : h.status === "approved" ? it.approvedQty : null) ?? it.requestedQty),
          0,
        )
        const prev = r.history[i - 1]
        out.push({
          id: `req-${r.id}-${i}`,
          date: dayKey(new Date(h.at)),
          at: h.at,
          kind: s.kind,
          title: `${s.verb} ${r.code}`,
          step: s.step,
          meta: [
            {
              icon: Boxes,
              text: drug ? `${num(qty)} ${drug.unit} · จาก ${r.items.length} รายการ` : `${r.items.length} รายการ · ${num(qty)} หน่วย`,
            },
            { icon: MapPin, text: `${from} → ${to}` },
          ],
          drugs,
          took: prev ? duration(new Date(h.at).getTime() - new Date(prev.at).getTime()) : undefined,
          urgent: r.priority === "urgent" && h.status === "created",
          links: [{ label: "เปิดใบเบิก", href: `/requisitions/${r.id}` }],
        })
      })
    }

    // supplier receipts, one event per delivery note
    const receipts = new Map<string, typeof db.transactions>()
    for (const t of db.transactions) {
      if (t.branchId !== branch.id || t.type !== "receive" || (drug && t.drugId !== drug.id)) continue
      const k = t.refId ?? t.at
      const list = receipts.get(k)
      if (list) list.push(t)
      else receipts.set(k, [t])
    }
    for (const [ref, txs] of receipts) {
      const first = txs.reduce((a, b) => (a.at < b.at ? a : b))
      const supplier = first.note?.replace(/^รับจากผู้จำหน่าย\s*/, "") || "ผู้จำหน่าย"
      out.push({
        id: `rcv-${ref}`,
        date: dayKey(new Date(first.at)),
        at: first.at,
        kind: "supply",
        title: first.refId ? `รับยาเข้าคลัง ${first.refId}` : "รับยาเข้าคลัง",
        step: "รับเข้า",
        meta: [
          {
            icon: Boxes,
            text: drug
              ? `${num(txs.reduce((s, t) => s + t.qty, 0))} ${drug.unit} · Lot ${[...new Set(txs.map((t) => t.lotNo))].join(", ")}`
              : `${txs.length} รายการ · ${num(txs.reduce((s, t) => s + t.qty, 0))} หน่วย`,
          },
          { icon: Factory, text: supplier },
        ],
        drugs: pick([...new Set(txs.map((t) => t.drugId))]),
        links: [{ label: "ดูสต็อกยา", href: "/inventory" }],
      })
    }

    for (const u of db.stockUpdates) {
      if (u.branchId !== branch.id) continue
      const line = drug ? u.items.find((i) => i.drugId === drug.id) : undefined
      if (drug && !line) continue
      out.push({
        id: `upd-${u.id}`,
        date: dayKey(new Date(u.at)),
        at: u.at,
        kind: "update",
        title: u.type === "count" ? "นับสต็อกจริง" : "บันทึกการจ่ายยา",
        step: u.type === "count" ? "นับสต็อก" : "จ่ายยา",
        meta: [
          {
            icon: Boxes,
            text:
              drug && line
                ? u.type === "count"
                  ? `นับได้ ${num(line.qty)} ${drug.unit} (ระบบ ${num(line.systemQty)})`
                  : `จ่าย ${num(line.qty)} ${drug.unit} · จาก ${u.itemCount} รายการ`
                : `${u.itemCount} รายการ · ${num(u.totalQty)} หน่วย`,
          },
          { icon: UserRound, text: userName(db, u.by) },
        ],
        drugs: drug ? [drug] : pick(u.items.map((i) => i.drugId)),
        links: [{ label: "ดูสต็อกยา", href: "/inventory" }],
      })
    }
    return out
  }, [db, branch, drug])
}

// ---------------------------------------------------------------------------
// page
// ---------------------------------------------------------------------------

const MONTHS = Array.from({ length: 12 }, (_, m) => new Date(2000, m, 1).toLocaleDateString("th-TH", { month: "long" }))

function WarehouseCalendar() {
  const db = useDatabase()
  const { branch, pharmacy, can, isMain } = useCurrent()
  const params = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()
  // ?drug=<id> narrows everything to one drug (the drug page's calendar card links here)
  const drugId = params.get("drug")
  const drug = useMemo(() => (drugId ? (db.drugs.find((d) => d.id === drugId && d.active && d.pharmacyId === pharmacy?.id) ?? null) : null), [db.drugs, drugId, pharmacy?.id])
  const events = useBranchEvents(drug)
  const todayKey = dayKey(new Date())
  // ?date=YYYY-MM-DD opens on that day (the dashboards' calendar cards link here)
  const [selected, setSelected] = useState(() => {
    const d = params.get("date")
    return d && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(new Date(`${d}T12:00:00`).getTime()) ? d : todayKey
  })
  const [view, setView] = useState<"list" | "board">("list")

  const [y, m] = selected.split("-").map(Number)
  const year = y
  const month = m - 1

  const byDay = useMemo(() => {
    const map = new Map<string, DayEvent[]>()
    for (const e of events) {
      const list = map.get(e.date)
      if (list) list.push(e)
      else map.set(e.date, [e])
    }
    // all-day expiries first, then by time
    for (const list of map.values()) list.sort((a, b) => (a.at ?? "").localeCompare(b.at ?? "") || ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind))
    return map
  }, [events])

  const monthCounts = useMemo(() => {
    const counts = Array<number>(12).fill(0)
    for (const e of events) if (e.date.startsWith(`${year}-`)) counts[Number(e.date.slice(5, 7)) - 1]++
    return counts
  }, [events, year])

  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const key = (d: number, mm = month, yy = year) => `${yy}-${String(mm + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`

  /** jump to a month: today if it is this month, else its first busy day, else the 1st */
  const goMonth = (yy: number, mm: number) => {
    const t = new Date()
    if (t.getFullYear() === yy && t.getMonth() === mm) return setSelected(todayKey)
    const last = new Date(yy, mm + 1, 0).getDate()
    for (let d = 1; d <= last; d++) if (byDay.has(key(d, mm, yy))) return setSelected(key(d, mm, yy))
    setSelected(key(1, mm, yy))
  }

  const dayEvents = byDay.get(selected) ?? []
  const nextBusy = useMemo(() => [...byDay.keys()].filter((k) => k > selected).sort()[0], [byDay, selected])
  const selectedLabel = new Date(`${selected}T12:00:00`).toLocaleDateString("th-TH", { weekday: "long", day: "numeric", month: "long", year: "numeric" })

  // keep the chosen day visible when the strip scrolls sideways
  const stripRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const strip = stripRef.current
    const el = strip?.querySelector<HTMLElement>("[data-selected=true]")
    if (!strip || !el || strip.scrollWidth <= strip.clientWidth) return
    strip.scrollTo({
      left: el.offsetLeft - strip.clientWidth / 2 + el.clientWidth / 2,
      behavior: "smooth",
    })
  }, [selected])

  const clearDrug = () => router.replace(`${pathname}?date=${selected}`, { scroll: false })

  if (!branch) return null

  return (
    <div className="space-y-5">
      {/* hero: title, latest notice, month tabs, day strip */}
      <section className="panel relative isolate overflow-hidden">
        <div
          aria-hidden
          className="pointer-events-none absolute -top-24 right-[-6rem] -z-10 size-[30rem] rounded-full bg-[radial-gradient(closest-side,oklch(0.86_0.08_255/0.55),transparent)] blur-2xl"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute top-10 right-40 -z-10 h-56 w-80 rotate-[-18deg] rounded-[45%] bg-gradient-to-br from-indigo-100/80 via-sky-50/60 to-transparent blur-xl"
        />

        <div className="flex flex-col gap-5 px-5 pt-5 sm:px-7 sm:pt-6 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <div className="mb-1 text-xs font-medium text-primary">{branch.name}</div>
            <h1 className="text-[30px] leading-[1.1] font-semibold tracking-tight text-slate-900 sm:text-[38px]">ปฏิทินคลังยา</h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {drug && <DrugFilter drug={drug} onClear={clearDrug} />}
            <Button variant="outline" className="h-10 rounded-xl bg-white/80 px-4" onClick={() => goMonth(new Date().getFullYear(), new Date().getMonth())}>
              <CalendarCheck2 /> วันนี้
            </Button>
            {isMain && can("inventory.receive") ? (
              <Button className="h-10 rounded-xl px-4 shadow-[0_10px_24px_-12px_rgba(59,93,224,0.9)]" asChild>
                <Link href="/inventory?action=receive">
                  <PackagePlus /> รับยาเข้าคลัง
                </Link>
              </Button>
            ) : !isMain && can("requisition.create") ? (
              <Button className="h-10 rounded-xl px-4 shadow-[0_10px_24px_-12px_rgba(59,93,224,0.9)]" asChild>
                <Link href="/requisitions/new">
                  <ClipboardPlus /> สร้างใบเบิก
                </Link>
              </Button>
            ) : null}
          </div>
        </div>

        {/* month tabs */}
        <div className="mt-6 flex items-center gap-2 px-3 sm:px-5">
          <Button variant="ghost" size="icon-sm" aria-label="ปีก่อนหน้า" onClick={() => goMonth(year - 1, month)}>
            <ChevronLeft />
          </Button>
          <div className="num w-12 shrink-0 text-center text-sm font-semibold text-slate-700">{year + 543}</div>
          <Button variant="ghost" size="icon-sm" aria-label="ปีถัดไป" onClick={() => goMonth(year + 1, month)}>
            <ChevronRight />
          </Button>
          <div role="tablist" aria-label="เดือน" className="no-scrollbar ml-2 flex min-w-0 flex-1 gap-1 overflow-x-auto xl:justify-between">
            {MONTHS.map((label, i) => {
              const active = i === month
              return (
                <button
                  key={label}
                  role="tab"
                  aria-selected={active}
                  onClick={() => goMonth(year, i)}
                  className={cn(
                    "relative shrink-0 px-2.5 pt-1 pb-2.5 text-[15px] whitespace-nowrap transition outline-none focus-visible:text-primary",
                    active ? "font-semibold text-slate-900" : "text-slate-400 hover:text-slate-600",
                  )}
                >
                  {label}
                  {monthCounts[i] > 0 && !active && <span className="absolute top-1 -right-0.5 size-1.5 rounded-full bg-indigo-300" />}
                  {active && <span className="absolute inset-x-2.5 bottom-0 h-[3px] rounded-full bg-primary" />}
                </button>
              )
            })}
          </div>
        </div>

        {/* day strip */}
        <div className="mt-1 border-t border-slate-900/[0.05] bg-slate-50/50 px-3 py-4 sm:px-5">
          <div
            ref={stripRef}
            className="no-scrollbar relative -mx-2 -my-4 flex gap-1 overflow-x-auto px-2 py-4 xl:gap-0.5 xl:justify-between"
            role="listbox"
            aria-label={`${MONTHS[month]} ${year + 543}`}
          >
            {Array.from({ length: daysInMonth }, (_, i) => {
              const d = i + 1
              const k = key(d)
              const list = byDay.get(k)
              const isSel = k === selected
              const isToday = k === todayKey
              const urgent = list?.some((e) => e.urgent)
              const weekday = new Date(year, month, d).toLocaleDateString("th-TH", { weekday: "short" })
              return (
                <button
                  key={k}
                  role="option"
                  aria-selected={isSel}
                  data-selected={isSel}
                  aria-label={`${d} ${MONTHS[month]}${list ? ` · ${list.length} กิจกรรม` : ""}`}
                  onClick={() => setSelected(k)}
                  className={cn(
                    "relative flex h-[68px] w-11 shrink-0 flex-col xl:w-auto xl:max-w-12 xl:min-w-0 xl:flex-1 xl:shrink items-center justify-center gap-1 rounded-2xl transition outline-none focus-visible:ring-2 focus-visible:ring-primary",
                    isSel
                      ? "bg-primary text-primary-foreground shadow-[0_12px_24px_-10px_rgba(59,93,224,0.85)]"
                      : list
                        ? "text-slate-900 hover:bg-white hover:shadow-sm"
                        : "text-slate-400 hover:bg-white",
                  )}
                >
                  <span className={cn("num text-[15px] leading-none", (list || isSel || isToday) && "font-semibold")}>{String(d).padStart(2, "0")}</span>
                  <span className={cn("h-3 text-[10px] leading-none", isSel ? "text-white/85" : "text-slate-500", !(list || isSel || isToday) && "invisible")}>
                    {isToday && !isSel ? "วันนี้" : weekday}
                  </span>
                  {list && !isSel && <span className={cn("absolute bottom-1.5 size-1 rounded-full", urgent ? "bg-rose-500" : "bg-indigo-400")} />}
                  {isToday && !isSel && <span className="absolute inset-0 rounded-2xl ring-1 ring-primary/40 ring-inset" />}
                </button>
              )
            })}
          </div>
        </div>
      </section>

      {/* side by side the two columns share one fixed height, whatever the day holds; each scrolls inside its own panel */}
      <div className="grid grid-cols-1 gap-5 xl:h-[calc(100dvh-7rem)] xl:min-h-[32rem] xl:grid-cols-[minmax(0,1fr)_400px]">
        {/* schedule */}
        <section className="flex min-h-0 min-w-0 flex-col">
          <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-[20px] font-semibold tracking-tight">ภาพรวมกิจกรรม</h2>
              <p className="text-xs text-muted-foreground">
                {selected === todayKey ? "วันนี้ · " : ""}
                {selectedLabel}
                {dayEvents.length > 0 && ` · ${num(dayEvents.length)} กิจกรรม`}
              </p>
            </div>
            <div className="flex items-center gap-1" role="group" aria-label="มุมมอง">
              {(
                [
                  { v: "list", label: "รายการ", icon: List },
                  { v: "board", label: "บอร์ด", icon: Columns3 },
                ] as const
              ).map((o) => (
                <button
                  key={o.v}
                  aria-pressed={view === o.v}
                  onClick={() => setView(o.v)}
                  className={cn(
                    "flex h-9 items-center gap-2 rounded-xl px-3.5 text-sm font-medium transition outline-none focus-visible:ring-2 focus-visible:ring-primary",
                    view === o.v ? "bg-indigo-50 text-primary ring-1 ring-indigo-100" : "text-slate-700 hover:bg-white",
                  )}
                >
                  <o.icon className="size-4" /> {o.label}
                </button>
              ))}
            </div>
          </div>

          <div className="panel flex min-h-0 flex-1 flex-col bg-slate-50/60 p-3">
            {dayEvents.length === 0 ? (
              <div className="grid flex-1 place-content-center justify-items-center px-6 py-16 text-center">
                <div className="grid size-12 place-items-center rounded-2xl bg-indigo-50 text-primary">
                  <CalendarDays className="size-5" />
                </div>
                <div className="mt-3 text-sm font-semibold">{drug ? `ไม่มีกิจกรรมของ ${drugName(drug)} ในวันที่เลือก` : "ไม่มีกิจกรรมในวันที่เลือก"}</div>
                <p className="mt-1 text-xs text-muted-foreground">ใบเบิก การจัดส่ง การรับยา และยาที่หมดอายุจะแสดงที่นี่</p>
                {nextBusy && (
                  <Button variant="outline" size="sm" className="mt-4 rounded-lg" onClick={() => setSelected(nextBusy)}>
                    กิจกรรมถัดไป · {dateMed(nextBusy)} <ArrowRight />
                  </Button>
                )}
              </div>
            ) : (
              <div className="-mr-1 min-h-0 flex-1 overflow-y-auto pr-1">
                {view === "list" ? (
                  <div className="space-y-3">
                    {dayEvents.map((e) => (
                      <EventCard key={e.id} e={e} />
                    ))}
                  </div>
                ) : (
                  <Board events={dayEvents} />
                )}
              </div>
            )}
          </div>
        </section>

        <TaskList drug={drug} />
      </div>

      <div className="flex flex-wrap gap-x-4 gap-y-1.5 px-1 text-[11px] text-muted-foreground">
        {ORDER.map((k) => (
          <span key={k} className="inline-flex items-center gap-1.5">
            <span className={cn("h-2.5 w-1 rounded-full", KIND[k].bar)} />
            {KIND[k].label}
          </span>
        ))}
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-1 rounded-full bg-rose-500" />
          ด่วน / หมดอายุในช่วงวิกฤต
        </span>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// pieces
// ---------------------------------------------------------------------------

function DrugFilter({ drug, onClear }: { drug: Drug; onClear: () => void }) {
  return (
    <div className="flex h-10 items-center gap-2 rounded-xl bg-indigo-50 pr-1 pl-1.5 text-sm ring-1 ring-indigo-100">
      <div className="size-7 overflow-hidden rounded-lg bg-white">
        <DrugImage drug={drug} variant="card" className="size-7" />
      </div>
      <div className="leading-tight">
        <div className="text-[10px] text-indigo-500">กรองเฉพาะยา</div>
        <Link href={`/drugs/${drug.id}`} className="block max-w-[180px] truncate text-[13px] font-medium text-slate-900 hover:text-primary">
          {drugName(drug)}
        </Link>
      </div>
      <Button variant="ghost" size="icon-sm" aria-label="ล้างตัวกรองยา" title="แสดงทุกยา" className="text-indigo-500 hover:bg-indigo-100" onClick={onClear}>
        <X />
      </Button>
    </div>
  )
}

function DrugStack({ drugs, max = 4 }: { drugs: Drug[]; max?: number }) {
  if (!drugs.length) return null
  const shown = drugs.slice(0, max)
  return (
    <div className="flex items-center -space-x-2">
      {shown.map((d) => (
        <div key={d.id} title={drugName(d)} className="size-8 overflow-hidden rounded-full bg-white ring-2 ring-white">
          <DrugImage drug={d} variant="card" className="size-8" />
        </div>
      ))}
      {drugs.length > max && (
        <div className="num grid size-8 place-items-center rounded-full bg-primary text-[11px] font-semibold text-white ring-2 ring-white">+{drugs.length - max}</div>
      )}
    </div>
  )
}

function EventMenu({ e }: { e: DayEvent }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label="ตัวเลือก" className="text-slate-500">
          <Ellipsis />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        <DropdownMenuLabel className="truncate text-xs">{e.title}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {e.links.map((l) => (
          <DropdownMenuItem key={l.href} asChild>
            <Link href={l.href}>{l.label}</Link>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function EventCard({ e }: { e: DayEvent }) {
  const k = KIND[e.kind]
  const bar = e.urgent ? "bg-rose-500" : k.bar
  return (
    <div className="relative flex items-stretch gap-4 rounded-2xl bg-white py-4 pr-3 pl-5 ring-1 ring-slate-900/[0.05] transition hover:shadow-[0_10px_28px_-16px_rgba(30,41,90,0.35)]">
      <span className={cn("absolute top-4 bottom-4 left-0 w-1.5 rounded-r-full", bar)} />

      {/* time */}
      <div className="flex w-[72px] shrink-0 flex-col items-center justify-center text-center">
        {e.at ? (
          <div className="num text-[22px] leading-none font-medium text-slate-900">{time(e.at)}</div>
        ) : (
          <>
            <AlarmClock className={cn("size-5", e.urgent ? "text-rose-500" : k.text)} />
            <div className="mt-1.5 text-[11px] text-muted-foreground">ทั้งวัน</div>
          </>
        )}
        <div className={cn("mt-2 rounded-md px-1.5 py-0.5 text-[10px] font-medium", e.urgent ? "bg-rose-50 text-rose-600" : k.chip)}>{e.step}</div>
      </div>

      <div className="hidden w-px shrink-0 self-stretch bg-slate-200/80 sm:block" />

      {/* meta */}
      <div className="hidden w-[200px] shrink-0 flex-col justify-center gap-2.5 text-[13px] text-slate-700 sm:flex">
        {e.meta.map((m) => (
          <div key={m.text} className="flex items-center gap-2.5">
            <m.icon className="size-4 shrink-0 text-slate-500" />
            <span className="truncate">{m.text}</span>
          </div>
        ))}
      </div>

      {/* title + drugs */}
      <div className="flex min-w-0 flex-1 flex-col justify-center gap-2.5">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="truncate text-[15px] font-medium text-slate-900">{e.title}</span>
          {e.urgent && <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-600">{e.kind === "expiry" ? "วิกฤต" : "ด่วน"}</span>}
          {e.took && (
            <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
              <Hourglass className="size-3" /> หลังขั้นก่อนหน้า {e.took}
            </span>
          )}
        </div>
        {/* meta repeats here on phones, where the meta column is hidden */}
        <div className="space-y-1 text-xs text-slate-600 sm:hidden">
          {e.meta.map((m) => (
            <div key={m.text} className="flex items-center gap-2">
              <m.icon className="size-3.5 shrink-0 text-slate-500" />
              <span className="truncate">{m.text}</span>
            </div>
          ))}
        </div>
        <DrugStack drugs={e.drugs} />
      </div>

      <div className="flex shrink-0 items-center">
        <EventMenu e={e} />
      </div>
    </div>
  )
}

function Board({ events }: { events: DayEvent[] }) {
  const cols = ORDER.map((k) => ({
    k,
    list: events.filter((e) => e.kind === k),
  })).filter((c) => c.list.length)
  return (
    <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
      {cols.map(({ k, list }) => (
        <div key={k} className="flex flex-col rounded-2xl bg-slate-100/70 p-3 ring-1 ring-slate-900/[0.04]">
          <div className="mb-2.5 flex items-center gap-2 px-1">
            <span className={cn("h-3 w-1 rounded-full", KIND[k].bar)} />
            <span className="text-[13px] font-semibold">{KIND[k].label}</span>
            <span className="num ml-auto rounded-full bg-white px-2 text-[11px] text-muted-foreground ring-1 ring-slate-900/5">{list.length}</span>
          </div>
          <div className="space-y-2">
            {list.map((e) => (
              <div key={e.id} className="rounded-xl bg-white p-3 ring-1 ring-slate-900/[0.05]">
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                      <Clock3 className="size-3" />
                      {e.at ? time(e.at) : "ทั้งวัน"} · {e.step}
                      {e.urgent && <span className="font-semibold text-rose-600">· {e.kind === "expiry" ? "วิกฤต" : "ด่วน"}</span>}
                    </div>
                    <div className="mt-1 truncate text-[13px] font-medium">{e.title}</div>
                  </div>
                  <EventMenu e={e} />
                </div>
                <div className="mt-1.5 space-y-1 text-[11px] text-slate-600">
                  {e.meta.map((m) => (
                    <div key={m.text} className="flex items-center gap-1.5">
                      <m.icon className="size-3 shrink-0 text-slate-400" />
                      <span className="truncate">{m.text}</span>
                    </div>
                  ))}
                </div>
                <div className="mt-2">
                  <DrugStack drugs={e.drugs} max={5} />
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

// ---------------------------------------------------------------------------
// task list: today's to-dos from the branch's alerts
// ---------------------------------------------------------------------------

interface Task {
  id: string
  title: string
  detail: string
  deadline: string
  overdue?: boolean
  critical?: boolean
  href?: string
}

function useTasks(drug: Drug | null): Task[] {
  const db = useDatabase()
  const { branch } = useCurrent()
  const alerts = useAlerts()
  return useMemo(() => {
    if (!branch) return []
    const today = dayKey(new Date())
    const reqs = new Map(db.requisitions.map((r) => [r.id, r]))
    const lots = new Map(db.lots.map((l) => [l.id, l]))
    const tasks: Task[] = []
    let out = 0
    let low = 0
    let expiringSoon = 0
    for (const a of alerts) {
      const [, ref] = a.id.split(":")
      if (drug) {
        // stock and expiry alerts name their drug; requisition alerts count when the drug is on the slip; branch-wide ones drop out
        const r = a.kind.startsWith("req_") ? reqs.get(ref) : undefined
        if (r ? !r.items.some((i) => i.drugId === drug.id) : a.drugId !== drug.id) continue
      }
      switch (a.kind) {
        case "out":
          out++
          break
        case "low":
          low++
          break
        case "expired": {
          const l = lots.get(ref)
          tasks.push({
            id: a.id,
            title: `คัดแยกยาหมดอายุ: ${a.message.split(" Lot")[0]}`,
            detail: a.message,
            deadline: l?.expiryDate ? `หมดอายุแล้ว ${dateMed(l.expiryDate)}` : "หมดอายุแล้ว",
            overdue: true,
            critical: true,
            href: a.link,
          })
          break
        }
        case "expiring": {
          if (a.level !== "critical") {
            expiringSoon++
            break
          }
          const l = lots.get(ref)
          tasks.push({
            id: a.id,
            title: `จัดการยาใกล้หมดอายุ: ${a.message.split(" Lot")[0]}`,
            detail: a.message,
            deadline: l?.expiryDate ? `หมดอายุ ${dateMed(l.expiryDate)}` : a.title,
            critical: true,
            href: a.link,
          })
          break
        }
        case "req_pending": {
          const r = reqs.get(ref)
          tasks.push({
            id: a.id,
            title: `อนุมัติ${a.title.replace("ใบเบิกรออนุมัติ", "ใบเบิก")}`,
            detail: a.message,
            deadline: r?.priority === "urgent" ? "ด่วน · ภายในวันนี้" : r ? `ส่งคำขอ ${timeAgo(r.createdAt)}` : "-",
            critical: r?.priority === "urgent",
            href: a.link,
          })
          break
        }
        case "req_approved": {
          const r = reqs.get(ref)
          tasks.push({
            id: a.id,
            title: `จัดส่ง${a.title.replace("รอจัดส่ง", "ใบเบิก")}`,
            detail: a.message,
            deadline: r ? `อนุมัติ ${timeAgo(r.updatedAt)}` : "-",
            href: a.link,
          })
          break
        }
        case "req_shipped": {
          const r = reqs.get(ref)
          tasks.push({
            id: a.id,
            title: `ยืนยันรับยา ${r?.code ?? ""}`.trim(),
            detail: a.message,
            deadline: r ? `จัดส่ง ${timeAgo(r.updatedAt)}` : "-",
            href: a.link,
          })
          break
        }
        case "stale":
          tasks.push({
            id: a.id,
            title: `ติดตามการอัปเดตสต็อก`,
            detail: a.message,
            deadline: "ภายในวันนี้",
            href: a.link,
          })
          break
      }
    }
    // the many per-drug stock alerts become one task each, renewed daily
    if (out)
      tasks.push({
        id: `out:${branch.id}:${today}`,
        title: `เติมยาที่หมดสต็อก ${num(out)} รายการ`,
        detail: branch.type === "sub" ? "สร้างใบเบิกยาจากคลังหลัก" : "สั่งซื้อหรือรับยาเข้าคลัง",
        deadline: "ภายในวันนี้",
        critical: true,
        href: "/inventory?status=out",
      })
    if (low)
      tasks.push({
        id: `low:${branch.id}:${today}`,
        title: `ตรวจยาต่ำกว่าจุดสั่งซื้อ ${num(low)} รายการ`,
        detail: "วางแผนเบิกหรือสั่งซื้อเพิ่ม",
        deadline: "ไม่มีกำหนด",
        href: "/inventory?status=low",
      })
    if (expiringSoon)
      tasks.push({
        id: `exps:${branch.id}:${today}`,
        title: `ทบทวนยาใกล้หมดอายุ ${num(expiringSoon)} Lot`,
        detail: `ภายใน ${db.settings.expiryWarnDays} วัน`,
        deadline: "ไม่มีกำหนด",
        href: "/inventory?status=expiring",
      })
    return tasks
  }, [alerts, db.requisitions, db.lots, db.settings.expiryWarnDays, branch, drug])
}

/** read only: each task links to where the work is done */
function TaskList({ drug }: { drug: Drug | null }) {
  const { can } = useCurrent()
  const tasks = useTasks(drug)
  const critical = tasks.filter((t) => t.critical).length

  return (
    <section className="flex min-h-0 min-w-0 flex-col max-xl:max-h-[40rem]">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-[20px] font-semibold tracking-tight">งานที่ต้องทำ</h2>
          <p className="num text-xs text-muted-foreground">{tasks.length ? `${num(tasks.length)} งาน${critical ? ` · สำคัญ ${num(critical)} งาน` : ""}` : "ไม่มีงานค้าง"}</p>
        </div>
        {can("alert.view") && (
          <Link
            href="/alerts"
            className="flex h-9 items-center gap-2 rounded-xl bg-white px-3.5 text-sm font-medium text-slate-700 ring-1 ring-slate-900/[0.06] transition outline-none hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-primary"
          >
            <BellRing className="size-4" /> ดูการแจ้งเตือนทั้งหมด
          </Link>
        )}
      </div>

      <div className="panel flex min-h-0 flex-1 flex-col bg-slate-50/60 p-3">
        {tasks.length === 0 ? (
          <div className="grid flex-1 place-items-center py-12 text-center">
            <div>
              <div className="mx-auto grid size-11 place-items-center rounded-2xl bg-emerald-50 text-emerald-600">
                <CheckCheck className="size-5" />
              </div>
              <div className="mt-3 text-sm font-semibold">เรียบร้อยทั้งหมด</div>
              <p className="mt-1 text-xs text-muted-foreground">ไม่มีใบเบิกหรือยาที่ต้องจัดการ</p>
            </div>
          </div>
        ) : (
          <div className="-mr-1 min-h-0 flex-1 space-y-2.5 overflow-y-auto pr-1">
            {tasks.map((t) => {
              const body = (
                <>
                  {t.critical && <span className="size-2 shrink-0 rounded-full bg-rose-500" aria-label="สำคัญ" />}
                  <div className="min-w-0 flex-1">
                    <div className="text-[14px] leading-snug font-medium text-slate-900 group-hover:text-primary">{t.title}</div>
                    <div className="mt-0.5 truncate text-[11px] text-slate-500">{t.detail}</div>
                    <div className={cn("mt-1 text-xs", t.overdue ? "text-rose-600" : "text-muted-foreground")}>กำหนด: {t.deadline}</div>
                  </div>
                  {t.href && <ChevronRight className="size-4 shrink-0 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-primary" />}
                </>
              )
              const cls = "group flex items-center gap-3 rounded-2xl bg-white px-4 py-3.5 ring-1 ring-slate-900/[0.05] transition"
              return t.href ? (
                <Link
                  key={t.id}
                  href={t.href}
                  className={cn(cls, "outline-none hover:shadow-[0_10px_24px_-16px_rgba(30,41,90,0.35)] focus-visible:ring-2 focus-visible:ring-primary")}
                >
                  {body}
                </Link>
              ) : (
                <div key={t.id} className={cls}>
                  {body}
                </div>
              )
            })}
          </div>
        )}
      </div>
    </section>
  )
}
