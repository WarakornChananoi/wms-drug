"use client"

import Link from "next/link"
import { useMemo, useState } from "react"
import { AlarmClock, ArrowUpRight, CalendarDays, ChevronLeft, ChevronRight, ClipboardList, PackageCheck, RefreshCcw, Truck, type LucideIcon } from "lucide-react"
import { Panel } from "@/components/app/bits"
import { Button } from "@/components/ui/button"
import { useCurrent } from "@/hooks/use-current"
import { num, time } from "@/lib/format"
import { dayKey, daysUntil, hasExpiry, type StockRow } from "@/lib/selectors"
import type { ReqEvent, Requisition, StockUpdate } from "@/lib/types"
import { cn } from "@/lib/utils"
import { drugName } from "@/lib/drug-meta"

export type CalendarEventKind = "expiry" | "request" | "shipped" | "received" | "update"

export interface CalendarEvent {
  id: string
  /** local day, YYYY-MM-DD */
  date: string
  kind: CalendarEventKind
  title: React.ReactNode
  sub?: React.ReactNode
  href?: string
  /** expiry within the critical window or already past */
  urgent?: boolean
}

const KIND: Record<CalendarEventKind, { label: string; icon: LucideIcon; dot: string; chip: string }> = {
  expiry: { label: "ยาหมดอายุ", icon: AlarmClock, dot: "bg-amber-400", chip: "bg-amber-50 text-amber-700" },
  request: { label: "ใบเบิก", icon: ClipboardList, dot: "bg-indigo-500", chip: "bg-indigo-50 text-indigo-600" },
  shipped: { label: "จัดส่ง", icon: Truck, dot: "bg-sky-500", chip: "bg-sky-50 text-sky-600" },
  received: { label: "รับยา", icon: PackageCheck, dot: "bg-emerald-500", chip: "bg-emerald-50 text-emerald-600" },
  update: { label: "อัปเดตสต็อก", icon: RefreshCcw, dot: "bg-violet-500", chip: "bg-violet-50 text-violet-600" },
}
const ORDER: CalendarEventKind[] = ["expiry", "request", "shipped", "received", "update"]
const WEEKDAYS = ["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"]

/** month grid of the branch's dated work: lot expiries, requisition steps, stock updates */
export function DashboardCalendar({
  events,
  className,
  drugId,
}: {
  events: CalendarEvent[]
  className?: string
  /** the card shows one drug's work: the full calendar opens filtered to it */
  drugId?: string
}) {
  const { can } = useCurrent()
  const todayKey = dayKey(new Date())
  const [cursor, setCursor] = useState(() => {
    const d = new Date()
    return { y: d.getFullYear(), m: d.getMonth() }
  })
  const [selected, setSelected] = useState(todayKey)

  const byDay = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>()
    for (const e of events) {
      const list = map.get(e.date)
      if (list) list.push(e)
      else map.set(e.date, [e])
    }
    for (const list of map.values()) list.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind))
    return map
  }, [events])

  // always six weeks, Sunday first, so the card keeps one height from month to month
  const cells = useMemo(() => {
    const first = new Date(cursor.y, cursor.m, 1, 12)
    const start = new Date(first)
    start.setDate(1 - first.getDay())
    return Array.from({ length: 42 }, (_, i) => {
      const d = new Date(start)
      d.setDate(start.getDate() + i)
      return { key: dayKey(d), day: d.getDate(), inMonth: d.getMonth() === cursor.m }
    })
  }, [cursor])

  const monthLabel = new Date(cursor.y, cursor.m, 1).toLocaleDateString("th-TH", { month: "long", year: "numeric" })
  const monthPrefix = `${cursor.y}-${String(cursor.m + 1).padStart(2, "0")}`
  const monthCount = events.filter((e) => e.date.startsWith(monthPrefix)).length
  const dayEvents = byDay.get(selected) ?? []
  const selectedLabel = new Date(`${selected}T12:00:00`).toLocaleDateString("th-TH", { weekday: "long", day: "numeric", month: "long" })

  const shift = (delta: number) =>
    setCursor((c) => {
      const d = new Date(c.y, c.m + delta, 1)
      return { y: d.getFullYear(), m: d.getMonth() }
    })
  const goToday = () => {
    const d = new Date()
    setCursor({ y: d.getFullYear(), m: d.getMonth() })
    setSelected(todayKey)
  }
  const pick = (key: string, inMonth: boolean) => {
    setSelected(key)
    if (!inMonth) {
      const [y, m] = key.split("-").map(Number)
      setCursor({ y, m: m - 1 })
    }
  }

  return (
    <Panel
      title="ปฏิทินงาน"
      icon={CalendarDays}
      description={monthCount ? `${num(monthCount)} รายการในเดือนนี้` : "ไม่มีรายการในเดือนนี้"}
      action={
        <div className="flex items-center gap-1.5">
          <Button variant="outline" size="sm" className="rounded-lg" onClick={goToday}>
            วันนี้
          </Button>
          {/* the full calendar page, opened on the day picked here */}
          {can("dashboard.view") && (
            <Button variant="outline" size="sm" className="rounded-lg" asChild>
              <Link href={`/calendar?date=${selected}${drugId ? `&drug=${encodeURIComponent(drugId)}` : ""}`}>
                เปิดปฏิทิน <ArrowUpRight />
              </Link>
            </Button>
          )}
        </div>
      }
      className={className}
      bodyClassName="flex min-h-0 flex-col"
      footer={
        <div className="flex flex-wrap gap-x-3 gap-y-1">
          {ORDER.map((k) => (
            <span key={k} className="inline-flex items-center gap-1.5">
              <span className={cn("size-1.5 rounded-full", KIND[k].dot)} />
              {KIND[k].label}
            </span>
          ))}
        </div>
      }
    >
      <div className="flex items-center justify-between">
        <div className="text-sm font-semibold tracking-tight">{monthLabel}</div>
        <div className="flex items-center gap-0.5">
          <Button variant="ghost" size="icon-sm" aria-label="เดือนก่อนหน้า" onClick={() => shift(-1)}>
            <ChevronLeft />
          </Button>
          <Button variant="ghost" size="icon-sm" aria-label="เดือนถัดไป" onClick={() => shift(1)}>
            <ChevronRight />
          </Button>
        </div>
      </div>

      <div className="mt-1 grid grid-cols-7 text-center text-[11px] font-medium text-muted-foreground">
        {WEEKDAYS.map((w, i) => (
          <div key={w} className={cn("py-1", (i === 0 || i === 6) && "text-slate-400")}>
            {w}
          </div>
        ))}
      </div>

      <div role="grid" aria-label={monthLabel} className="grid grid-cols-7 gap-0.5">
        {cells.map((c) => {
          const list = byDay.get(c.key)
          const kinds = list ? ORDER.filter((k) => list.some((e) => e.kind === k)).slice(0, 3) : []
          const urgent = list?.some((e) => e.urgent)
          const isToday = c.key === todayKey
          const isSel = c.key === selected
          return (
            <button
              key={c.key}
              type="button"
              role="gridcell"
              aria-selected={isSel}
              aria-label={`${c.key}${list ? ` ${list.length} รายการ` : ""}`}
              onClick={() => pick(c.key, c.inMonth)}
              className={cn(
                "flex h-9 flex-col items-center justify-center gap-0.5 rounded-lg text-[13px] transition outline-none focus-visible:ring-2 focus-visible:ring-primary",
                c.inMonth ? "text-foreground" : "text-slate-300",
                !isSel && "hover:bg-muted",
                isSel && !isToday && "bg-indigo-50 font-semibold text-indigo-700 ring-1 ring-indigo-200 ring-inset"
              )}
            >
              <span
                className={cn(
                  "num grid size-6 place-items-center rounded-md leading-none",
                  isToday && "bg-primary font-semibold text-primary-foreground",
                  isToday && isSel && "ring-2 ring-indigo-200 ring-offset-1"
                )}
              >
                {c.day}
              </span>
              <span className="flex h-1 gap-0.5">
                {kinds.map((k) => (
                  <span key={k} className={cn("size-1 rounded-full", k === "expiry" && urgent ? "bg-rose-500" : KIND[k].dot, !c.inMonth && "opacity-40")} />
                ))}
              </span>
            </button>
          )
        })}
      </div>

      {/* fixed base height, so picking a day never resizes the card (or the map beside it); extra row height goes here */}
      <div className="mt-3 flex min-h-0 flex-1 basis-28 flex-col border-t pt-3">
        <div className="flex items-baseline justify-between gap-2">
          <div className="text-[13px] font-semibold">{selected === todayKey ? `วันนี้ · ${selectedLabel}` : selectedLabel}</div>
          {dayEvents.length > 0 && <div className="num text-[11px] text-muted-foreground">{num(dayEvents.length)} รายการ</div>}
        </div>
        {dayEvents.length === 0 ? (
          <div className="grid flex-1 place-items-center text-xs text-muted-foreground">{selected === todayKey ? "ไม่มีรายการในวันนี้" : "ไม่มีรายการในวันที่เลือก"}</div>
        ) : (
          <div className="-mx-2 mt-1.5 min-h-0 flex-1 basis-0 space-y-0.5 overflow-y-auto">
            {dayEvents.map((e) => {
              const k = KIND[e.kind]
              const Icon = k.icon
              const body = (
                <>
                  <div className={cn("grid size-8 shrink-0 place-items-center rounded-lg", e.kind === "expiry" && e.urgent ? "bg-rose-50 text-rose-600" : k.chip)}>
                    <Icon className="size-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px] font-medium">{e.title}</div>
                    {e.sub && <div className="truncate text-[11px] text-muted-foreground">{e.sub}</div>}
                  </div>
                </>
              )
              return e.href ? (
                <Link key={e.id} href={e.href} className="flex items-center gap-2.5 rounded-xl px-2 py-1.5 transition hover:bg-muted">
                  {body}
                </Link>
              ) : (
                <div key={e.id} className="flex items-center gap-2.5 rounded-xl px-2 py-1.5">
                  {body}
                </div>
              )
            })}
          </div>
        )}
      </div>
    </Panel>
  )
}

/** one event per lot still in stock, on its expiry date */
export function expiryEvents(rows: StockRow[], criticalDays: number): CalendarEvent[] {
  return rows.flatMap((r) =>
    r.lots
      .filter((l) => l.qty > 0)
      .filter(hasExpiry)
      .map((l) => ({
        id: `exp-${l.id}`,
        date: l.expiryDate.slice(0, 10),
        kind: "expiry" as const,
        title: drugName(r.drug),
        sub: `Lot ${l.lotNo} · ${num(l.qty)} ${r.drug.unit}`,
        href: `/drugs/${r.drug.id}`,
        urgent: daysUntil(l.expiryDate) <= criticalDays,
      }))
  )
}

const REQ_STEP: Partial<Record<ReqEvent["status"], { kind: CalendarEventKind; verb: string }>> = {
  created: { kind: "request", verb: "สร้างใบเบิก" },
  approved: { kind: "request", verb: "อนุมัติใบเบิก" },
  shipped: { kind: "shipped", verb: "จัดส่ง" },
  received: { kind: "received", verb: "รับยา" },
}

/** requisition steps from each history entry; `party` names the other branch */
export function requisitionEvents(reqs: Requisition[], party: (r: Requisition) => string | undefined): CalendarEvent[] {
  return reqs.flatMap((r) =>
    r.history.flatMap((h, i) => {
      const step = REQ_STEP[h.status]
      if (!step) return []
      const other = party(r)
      return [
        {
          id: `req-${r.id}-${i}`,
          date: dayKey(new Date(h.at)),
          kind: step.kind,
          title: `${step.verb} ${r.code}`,
          sub: [other, `${r.items.length} รายการ`, time(h.at)].filter(Boolean).join(" · "),
          href: `/requisitions/${r.id}`,
        },
      ]
    })
  )
}

export function stockUpdateEvents(updates: StockUpdate[]): CalendarEvent[] {
  return updates.map((u) => ({
    id: `upd-${u.id}`,
    date: dayKey(new Date(u.at)),
    kind: "update" as const,
    title: u.type === "count" ? "นับสต็อกจริง" : "บันทึกการจ่ายยา",
    sub: `${u.itemCount} รายการ · ${num(u.totalQty)} หน่วย · ${time(u.at)}`,
  }))
}
