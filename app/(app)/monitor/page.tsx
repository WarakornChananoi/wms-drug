"use client"

import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { useCallback, useMemo, useState } from "react"
import type L from "leaflet"
import {
  Activity,
  ArrowRight,
  Boxes,
  Building2,
  ClipboardList,
  Coins,
  Locate,
  Minus,
  Plus,
  RefreshCcw,
  Search,
  TriangleAlert,
  Truck,
  Warehouse,
} from "lucide-react"
import { BranchLogo } from "@/components/app/pharmacy-logo"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { ScrollArea } from "@/components/ui/scroll-area"
import { BranchTypeBadge, Forbidden, MeterBar, ReqStatusPill } from "@/components/app/bits"
import { DrugImage } from "@/components/drug/drug-image"
import { NetworkMap } from "@/components/map"
import { ReqStepper } from "@/components/requisition/req-stepper"
import { useCurrent } from "@/hooks/use-current"
import { useNetwork, type BranchSummary } from "@/hooks/use-network"
import { REQ_STATUS } from "@/lib/constants"
import { compactBaht, num, timeAgo } from "@/lib/format"
import { branchMap, userName } from "@/lib/selectors"
import { useDatabase, useSession } from "@/lib/store"
import { cn } from "@/lib/utils"
import { drugName } from "@/lib/drug-meta"

const toneColor = { good: "#10b981", warn: "#f59e0b", bad: "#f43f5e", idle: "#94a3b8" }

export default function MonitorPage() {
  const { can } = useCurrent()
  if (!can("monitor.view")) return <Forbidden />
  return <Monitor />
}

function Monitor() {
  const db = useDatabase()
  const net = useNetwork()
  const params = useSearchParams()
  const router = useRouter()
  const { branches: myBranches } = useCurrent()
  const setBranch = useSession((s) => s.setBranch)
  const [selected, setSelected] = useState<string | null>(params.get("branch") ?? net.main?.branch.id ?? null)
  const [map, setMap] = useState<L.Map | null>(null)
  const [q, setQ] = useState("")
  const onReady = useCallback((m: L.Map) => setMap(m), [])

  const sel = net.summaries.find((s) => s.branch.id === selected) ?? null
  const subs = net.summaries.filter((s) => s.branch.type === "sub")
  const totals = useMemo(() => {
    const value = net.summaries.reduce((s, x) => s + x.value, 0)
    const units = net.summaries.reduce((s, x) => s + x.units, 0)
    const shipping = db.requisitions.filter((r) => r.status === "shipped" && net.branches.some((b) => b.id === r.fromBranchId)).length
    const pending = db.requisitions.filter((r) => r.status === "pending" && net.branches.some((b) => b.id === r.fromBranchId)).length
    const critical = net.summaries.reduce((s, x) => s + x.out + x.expired, 0)
    return { value, units, shipping, pending, critical }
  }, [net, db.requisitions])

  const activity = useMemo(() => {
    const ids = new Set(net.branches.map((b) => b.id))
    const bm = branchMap(db.branches)
    const items: { id: string; at: string; icon: typeof Activity; tone: string; text: React.ReactNode }[] = []
    for (const r of db.requisitions) {
      if (!ids.has(r.fromBranchId)) continue
      for (const h of r.history.slice(-2)) {
        items.push({
          id: `${r.id}-${h.status}`,
          at: h.at,
          icon: h.status === "shipped" ? Truck : ClipboardList,
          tone: h.status === "created" ? "bg-amber-50 text-amber-600" : h.status === "received" ? "bg-emerald-50 text-emerald-600" : "bg-indigo-50 text-indigo-600",
          text: (
            <>
              <b className="font-medium">{bm.get(r.fromBranchId)?.shortName}</b> · {r.code} {h.status === "created" ? "ส่งคำขอเบิก" : REQ_STATUS[h.status as keyof typeof REQ_STATUS]?.label}
            </>
          ),
        })
      }
    }
    for (const u of db.stockUpdates) {
      if (!ids.has(u.branchId)) continue
      items.push({
        id: u.id,
        at: u.at,
        icon: RefreshCcw,
        tone: "bg-sky-50 text-sky-600",
        text: (
          <>
            <b className="font-medium">{bm.get(u.branchId)?.shortName}</b> อัปเดตสต็อก {u.itemCount} รายการ
          </>
        ),
      })
    }
    return items.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 12)
  }, [db.requisitions, db.stockUpdates, db.branches, net.branches])

  const filtered = subs.filter((s) => !q || s.branch.name.includes(q) || s.branch.shortName.includes(q) || s.branch.district.includes(q))

  return (
    <div className="panel relative isolate -mt-1 -mb-7 h-[calc(100dvh-5rem)] min-h-[560px] overflow-hidden rounded-3xl">
      <div className="absolute inset-0">
        <NetworkMap
          branches={net.branches}
          info={net.info}
          routes={net.routes}
          selectedId={selected}
          onSelect={setSelected}
          onReady={onReady}
          padding={{ top: 110, left: 330, right: 380, bottom: 90 }}
        />
      </div>

      {/* KPI strip */}
      <div className="pointer-events-none absolute inset-x-3 top-3 z-[500] flex flex-wrap gap-2">
        <Kpi icon={Building2} label="สาขาในเครือข่าย" value={`${net.branches.length}`} sub={`${subs.length} สาขาย่อย`} />
        <Kpi icon={Boxes} label="ยาคงคลังทั้งหมด" value={num(totals.units)} sub="หน่วย" />
        <Kpi icon={Coins} label="มูลค่ารวม" value={compactBaht(totals.value)} sub="ตามต้นทุน" />
        <Kpi icon={Truck} label="กำลังจัดส่ง" value={`${totals.shipping}`} sub={`รออนุมัติ ${totals.pending}`} accent="text-sky-600" />
        <Kpi icon={TriangleAlert} label="วิกฤต" value={`${totals.critical}`} sub="ยาหมด/หมดอายุ" accent="text-rose-600" />
      </div>

      {/* branch list */}
      <div className="glass absolute top-[92px] bottom-3 left-3 z-[500] hidden w-[300px] flex-col rounded-2xl md:flex">
        <div className="p-3 pb-2">
          <div className="mb-2 flex items-center justify-between">
            <div className="text-sm font-semibold">สาขาทั้งหมด</div>
            <div className="text-[11px] text-muted-foreground">เรียงตามรหัส</div>
          </div>
          <div className="relative">
            <Search className="absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหาสาขา…" className="h-8 bg-white/80 pl-8 text-xs" />
          </div>
        </div>
        <ScrollArea className="min-h-0 flex-1">
          <div className="pt-1 pr-4 pb-3 pl-2">
            {net.main && <BranchRow s={net.main} active={selected === net.main.branch.id} onClick={() => setSelected(net.main!.branch.id)} />}
            <div className="my-1.5 px-2 text-[10px] font-medium tracking-wide text-muted-foreground uppercase">สาขาย่อย</div>
            <div className="space-y-1">
              {filtered.map((s) => (
                <BranchRow key={s.branch.id} s={s} active={selected === s.branch.id} onClick={() => setSelected(s.branch.id)} />
              ))}
            </div>
          </div>
        </ScrollArea>
      </div>

      {/* zoom controls */}
      <div className="absolute top-1/2 right-[388px] z-[500] hidden -translate-y-1/2 flex-col gap-1.5 lg:flex">
        {[
          { icon: Plus, fn: () => map?.zoomIn(), label: "ซูมเข้า" },
          { icon: Minus, fn: () => map?.zoomOut(), label: "ซูมออก" },
          {
            icon: Locate,
            fn: () => {
              setSelected(null)
              map?.flyToBounds(
                net.branches.map((b) => [b.lat, b.lng] as [number, number]),
                { paddingTopLeft: [330, 110], paddingBottomRight: [380, 90], duration: 0.8 }
              )
            },
            label: "แสดงทั้งหมด",
          },
        ].map((b) => (
          <button key={b.label} onClick={b.fn} aria-label={b.label} title={b.label} className="glass grid size-10 place-items-center rounded-xl text-slate-600 transition hover:text-primary">
            <b.icon className="size-4" />
          </button>
        ))}
      </div>

      {/* detail */}
      <div className="glass absolute top-[92px] right-3 bottom-3 z-[500] hidden w-[370px] flex-col overflow-hidden rounded-2xl lg:flex">
        {sel ? (
          <BranchDetail
            s={sel}
            canOpen={myBranches.some((b) => b.id === sel.branch.id)}
            onOpen={() => {
              setBranch(sel.branch.id)
              router.push("/inventory")
            }}
          />
        ) : (
          <div className="flex flex-1 flex-col p-4">
            <div className="text-sm font-semibold">กิจกรรมล่าสุดในเครือข่าย</div>
            <p className="text-xs text-muted-foreground">เลือกสาขาบนแผนที่เพื่อดูรายละเอียด</p>
            <ActivityList items={activity} />
          </div>
        )}
      </div>

      {/* legend + activity ticker */}
      <div className="glass absolute bottom-3 left-1/2 z-[500] hidden -translate-x-1/2 items-center gap-3 rounded-xl px-3 py-2 text-[11px] text-slate-600 xl:flex">
        <LegendDot c="bg-emerald-500" l="สต็อกปกติ" />
        <LegendDot c="bg-amber-500" l="มียาใกล้หมด" />
        <LegendDot c="bg-rose-500" l="วิกฤต" />
        <span className="h-3 w-px bg-slate-300" />
        <LegendLine c="#0ea5e9" l="กำลังจัดส่ง" />
        <LegendLine c="#3b5de0" l="อนุมัติแล้ว" />
        <LegendLine c="#f59e0b" l="รออนุมัติ" />
      </div>
    </div>
  )
}

function Kpi({ icon: Icon, label, value, sub, accent }: { icon: typeof Activity; label: string; value: string; sub: string; accent?: string }) {
  return (
    <div className="glass pointer-events-auto flex min-w-[160px] items-center gap-3 rounded-2xl px-3.5 py-2.5">
      <div className="grid size-9 place-items-center rounded-xl bg-white text-primary shadow-sm ring-1 ring-slate-900/5">
        <Icon className="size-4" />
      </div>
      <div className="leading-tight">
        <div className="text-[11px] text-muted-foreground">{label}</div>
        <div className="flex items-baseline gap-1.5">
          <span className={cn("num text-lg font-semibold", accent)}>{value}</span>
          <span className="text-[11px] text-muted-foreground">{sub}</span>
        </div>
      </div>
    </div>
  )
}

function BranchRow({ s, active, onClick }: { s: BranchSummary; active: boolean; onClick: () => void }) {
  const isMain = s.branch.type === "main"
  return (
    <button
      onClick={onClick}
      className={cn(
        "w-full rounded-xl px-2.5 py-2 text-left transition",
        active ? "bg-white shadow-md ring-1 ring-indigo-200" : "hover:bg-white/70"
      )}
    >
      <div className="flex items-center gap-2.5">
        {s.branch.logo ? (
          <BranchLogo branch={s.branch} className="size-8 rounded-lg" />
        ) : (
          <div className={cn("grid size-8 shrink-0 place-items-center rounded-lg text-white", isMain ? "bg-gradient-to-br from-indigo-600 to-indigo-400" : "")} style={isMain ? undefined : { background: toneColor[s.tone] }}>
            {isMain ? <Warehouse className="size-4" /> : <Building2 className="size-4" />}
          </div>
        )}
        <div className="min-w-0 flex-1 leading-tight">
          <div className="truncate text-[13px] font-medium">{s.branch.shortName}</div>
          <div className="truncate text-[11px] text-muted-foreground">
            {isMain ? `คลังกลาง · ${s.branch.district}` : `${s.branch.district} · อัปเดต ${s.branch.lastStockUpdateAt ? timeAgo(s.branch.lastStockUpdateAt) : "-"}`}
          </div>
        </div>
        <div className="num text-[13px] font-semibold" style={{ color: toneColor[s.tone] }}>
          {s.health}%
        </div>
      </div>
      <MeterBar value={s.health} max={100} className="mt-2 h-1" barClassName={s.tone === "good" ? "bg-emerald-500" : s.tone === "warn" ? "bg-amber-400" : s.tone === "bad" ? "bg-rose-500" : "bg-slate-300"} />
    </button>
  )
}

function HealthRing({ value, color }: { value: number; color: string }) {
  const r = 34
  const c = 2 * Math.PI * r
  return (
    <svg viewBox="0 0 84 84" className="size-[84px]">
      <circle cx="42" cy="42" r={r} fill="none" stroke="#eef0f7" strokeWidth="8" />
      <circle
        cx="42"
        cy="42"
        r={r}
        fill="none"
        stroke={color}
        strokeWidth="8"
        strokeLinecap="round"
        strokeDasharray={`${(value / 100) * c} ${c}`}
        transform="rotate(-90 42 42)"
      />
      <text x="42" y="46" textAnchor="middle" className="num fill-slate-800 text-[17px] font-semibold">
        {value}%
      </text>
    </svg>
  )
}

function BranchDetail({ s, canOpen, onOpen }: { s: BranchSummary; canOpen: boolean; onOpen: () => void }) {
  const db = useDatabase()
  const needs = s.rows.filter((r) => r.status !== "healthy" && r.status !== "over").sort((a, b) => a.qty / Math.max(1, a.min) - b.qty / Math.max(1, b.min))
  const lastUpdate = db.stockUpdates.filter((u) => u.branchId === s.branch.id).sort((a, b) => b.at.localeCompare(a.at))[0]
  return (
    <div className="h-full overflow-y-auto overscroll-contain">
      <div className="space-y-4 p-4">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <BranchTypeBadge type={s.branch.type} />
            <div className="mt-1.5 text-[15px] leading-snug font-semibold">{s.branch.name}</div>
            <div className="mt-0.5 text-xs text-muted-foreground">{s.branch.address}</div>
            <div className="mt-0.5 text-xs text-muted-foreground">
              ผู้รับผิดชอบ: {s.branch.manager} · {s.branch.phone}
            </div>
          </div>
          <HealthRing value={s.health} color={toneColor[s.tone]} />
        </div>

        <div className="grid grid-cols-3 gap-2">
          <Mini label="รายการยา" value={num(s.skus)} />
          <Mini label="หน่วยคงเหลือ" value={num(s.units)} />
          <Mini label="มูลค่า" value={compactBaht(s.value)} />
          <Mini label="ใกล้หมด" value={num(s.low)} tone="text-amber-600" />
          <Mini label="หมดสต็อก" value={num(s.out)} tone="text-rose-600" />
          <Mini label="ใกล้หมดอายุ" value={num(s.expiring + s.expired)} tone="text-violet-600" />
        </div>

        {s.branch.type === "sub" && (
          <div className={cn("flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs ring-1", (s.staleDays ?? 0) >= db.settings.staleUpdateDays ? "bg-amber-50 text-amber-800 ring-amber-200" : "bg-white/80 text-slate-600 ring-slate-900/5")}>
            <RefreshCcw className="size-4 shrink-0" />
            <div className="min-w-0 flex-1">
              อัปเดตสต็อกล่าสุด <b className="font-semibold">{s.branch.lastStockUpdateAt ? timeAgo(s.branch.lastStockUpdateAt) : "ยังไม่เคย"}</b>
              {lastUpdate && (
                <div className="truncate text-[11px] opacity-80">
                  {lastUpdate.type === "count" ? "นับสต็อก" : "บันทึกจ่ายยา"} {lastUpdate.itemCount} รายการ โดย {userName(db, lastUpdate.by)}
                </div>
              )}
            </div>
          </div>
        )}

        {s.activeReq && (
          <Link href={`/requisitions/${s.activeReq.id}`} className="block rounded-xl bg-white/80 p-3 ring-1 ring-slate-900/5 transition hover:shadow-md">
            <div className="mb-3 flex items-center justify-between">
              <div className="font-mono text-xs font-semibold">{s.activeReq.code}</div>
              <ReqStatusPill status={s.activeReq.status} />
            </div>
            <ReqStepper req={s.activeReq} compact />
          </Link>
        )}

        <div>
          <div className="mb-2 flex items-center justify-between">
            <div className="text-xs font-semibold">ยาที่ต้องเติม ({needs.length})</div>
          </div>
          <div className="space-y-1.5">
            {needs.slice(0, 5).map((r) => (
              <div key={r.drug.id} className="flex items-center gap-2.5 rounded-xl bg-white/70 p-2 ring-1 ring-slate-900/5">
                <DrugImage drug={r.drug} variant="thumb" className="size-9" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-medium">
                    {drugName(r.drug)}
                  </div>
                  <MeterBar value={r.qty} max={r.max} marker={r.min} className="mt-1 h-1" barClassName={r.status === "low" ? "bg-amber-400" : "bg-rose-500"} />
                </div>
                <div className="num w-14 text-right text-xs">
                  <b>{num(r.qty)}</b>
                  <span className="text-muted-foreground">/{num(r.min)}</span>
                </div>
              </div>
            ))}
            {needs.length === 0 && <div className="rounded-xl bg-emerald-50 p-3 text-center text-xs text-emerald-700">สต็อกเพียงพอทุกรายการ</div>}
          </div>
        </div>

        {canOpen && (
          <Button className="w-full" onClick={onOpen}>
            เปิดสต็อกของสาขานี้ <ArrowRight />
          </Button>
        )}
      </div>
    </div>
  )
}

function Mini({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className="rounded-xl bg-white/80 px-2.5 py-2 ring-1 ring-slate-900/5">
      <div className="text-[10px] text-muted-foreground">{label}</div>
      <div className={cn("num text-sm font-semibold", tone)}>{value}</div>
    </div>
  )
}

function ActivityList({ items }: { items: { id: string; at: string; icon: typeof Activity; tone: string; text: React.ReactNode }[] }) {
  return (
    <ScrollArea className="mt-3 min-h-0 flex-1">
      <div className="relative space-y-3 pl-1">
        {items.map((i) => (
          <div key={i.id} className="flex gap-2.5">
            <div className={cn("grid size-7 shrink-0 place-items-center rounded-lg", i.tone)}>
              <i.icon className="size-3.5" />
            </div>
            <div className="min-w-0 text-xs leading-snug">
              <div>{i.text}</div>
              <div className="text-[11px] text-muted-foreground">{timeAgo(i.at)}</div>
            </div>
          </div>
        ))}
      </div>
    </ScrollArea>
  )
}

function LegendDot({ c, l }: { c: string; l: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className={cn("size-2 rounded-full", c)} />
      {l}
    </span>
  )
}
function LegendLine({ c, l }: { c: string; l: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className="h-0.5 w-4 rounded-full" style={{ background: c }} />
      {l}
    </span>
  )
}
