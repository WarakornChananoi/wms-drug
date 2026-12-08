"use client"

import Link from "next/link"
import { useMemo, useState } from "react"
import {
  AlarmClock,
  ArrowRight,
  ArrowUpRight,
  Boxes,
  ClipboardCheck,
  Coins,
  PackageMinus,
  PackagePlus,
  Truck,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { BranchTypeBadge, ColumnFill, EmptyState, MeterBar, PageHeader, Panel, ReqStatusPill, StatCard } from "@/components/app/bits"
import { DrugImage } from "@/components/drug/drug-image"
import { NetworkMap } from "@/components/map"
import { NetworkMapLegend } from "@/components/map/map-legend"
import { useCurrent } from "@/hooks/use-current"
import { useNetwork } from "@/hooks/use-network"
import { baht, compactBaht, dateMed, num, timeAgo } from "@/lib/format"
import { branchMap, bucketSum, dailySeries, dayKey, daysUntil, expiryBuckets, lastNDays, pctChange, stockHistory, stockMovement, topDrugs, type MovementPeriod, hasExpiry } from "@/lib/selectors"
import { useDatabase } from "@/lib/store"
import { cn } from "@/lib/utils"
import { DashboardCalendar, expiryEvents, requisitionEvents, stockUpdateEvents } from "./dashboard-calendar"
import { ExpirySummary } from "./expiry-summary"
import { BarList, MOVEMENT_PERIODS, MovementPeriodToggle, StockMovementLine } from "./charts"
import { drugName } from "@/lib/drug-meta"

export function MainDashboard() {
  const db = useDatabase()
  const { user, branch, can } = useCurrent()
  const net = useNetwork()
  const main = net.main
  const bm = branchMap(db.branches)

  const stats = useMemo(() => {
    if (!branch || !main) return null
    const ids = new Set([branch.id])
    const series = dailySeries(db, ids, 30, ["receive", "transfer_out"])
    const reqs = db.requisitions.filter((r) => r.toBranchId === branch.id)
    const pending = reqs.filter((r) => r.status === "pending")
    const shipped = reqs.filter((r) => r.status === "shipped")
    const approved = reqs.filter((r) => r.status === "approved")
    const byCat = new Map<string, number>()
    for (const r of main.rows) {
      const k = r.drug.drugType || "ไม่ระบุประเภท"
      byCat.set(k, (byCat.get(k) ?? 0) + r.value)
    }
    const cats = [...byCat.entries()].sort((a, b) => b[1] - a[1])
    const top = topDrugs(db, ids, 30, "transfer_out", 6)
    const expiring = main.rows
      .flatMap((r) => r.lots.filter(hasExpiry).map((l) => ({ row: r, lot: l, days: daysUntil(l.expiryDate) })))
      .filter((x) => x.days <= db.settings.expiryWarnDays)
      .sort((a, b) => a.days - b.days)
    const lowRows = main.rows.filter((r) => r.status === "low" || r.status === "critical" || r.status === "out").sort((a, b) => a.qty / Math.max(1, a.min) - b.qty / Math.max(1, b.min))
    const outbound30 = series.reduce((s, d) => s + (d.transfer_out as number), 0)
    // 14-day trends for the stat cards
    const hist = stockHistory(db, branch.id, main.rows, 14)
    const reqDays = new Map(lastNDays(14).map((k) => [k, 0]))
    for (const r of reqs) {
      const k = dayKey(new Date(r.createdAt))
      if (reqDays.has(k)) reqDays.set(k, reqDays.get(k)! + 1)
    }
    const spark = {
      hist,
      newReqs: bucketSum([...reqDays.values()], 2),
      outbound: series.slice(-14).map((d) => d.transfer_out as number),
      expiry: expiryBuckets(expiring.map((e) => e.days), db.settings.expiryWarnDays),
    }
    const calendar = [
      ...expiryEvents(main.rows, db.settings.expiryCriticalDays),
      ...requisitionEvents(reqs, (r) => bm.get(r.fromBranchId)?.shortName),
      ...stockUpdateEvents(db.stockUpdates.filter((u) => u.branchId === branch.id)),
    ]
    return { series, pending, shipped, approved, cats, top, expiring, lowRows, outbound30, spark, calendar, recent: reqs.slice(0, 7) }
  }, [db, branch, main, bm])

  const [period, setPeriod] = useState<MovementPeriod>("day")
  const movement = useMemo(() => (branch && main ? stockMovement(db, branch.id, main.rows, period) : []), [db, branch, main, period])

  if (!branch || !main || !stats) return null
  const subs = net.summaries.filter((s) => s.branch.type === "sub")
  const urgent = stats.pending.filter((r) => r.priority === "urgent").length
  const h0 = stats.spark.hist[0]
  const h1 = stats.spark.hist[stats.spark.hist.length - 1]
  const today = new Date().toLocaleDateString("th-TH", { weekday: "long", day: "numeric", month: "long", year: "numeric" })

  return (
    <div className="space-y-5">
      {/* header, stats and the network row fill the first screen exactly: topbar 4rem + main pt-2 + a bottom gap matching the sidebar inset */}
      <div className="flex flex-col gap-5 xl:min-h-[calc(100dvh-5.25rem)]">
      <PageHeader
        eyebrow={today}
        title={`สวัสดี, ${user.name.split(" ")[0]}`}
        description={
          <span className="inline-flex flex-wrap items-center gap-2">
            ภาพรวม{branch.name} <BranchTypeBadge type="main" />
          </span>
        }
        actions={
          <>
            {can("inventory.receive") && (
              <Button variant="outline" className="h-9 bg-white" asChild>
                <Link href="/inventory?action=receive">
                  <PackagePlus /> รับยาเข้าคลัง
                </Link>
              </Button>
            )}
            <Button className="h-9" asChild>
              <Link href="/requisitions?status=pending">
                <ClipboardCheck /> ใบเบิกรอดำเนินการ
                {stats.pending.length + stats.approved.length > 0 && (
                  <span className="num rounded-full bg-white/25 px-1.5 text-xs">{stats.pending.length + stats.approved.length}</span>
                )}
              </Link>
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <StatCard
          icon={Coins}
          tone="indigo"
          label="มูลค่ายาในคลังกลาง"
          hint="มูลค่าตามต้นทุน"
          value={compactBaht(main.value)}
          trend={{ value: pctChange(h1.value, h0.value), suffix: "ใน 14 วัน" }}
          spark={{ data: stats.spark.hist.map((p) => p.value), variant: "area", label: "มูลค่าคงคลัง 14 วัน" }}
          info={<>มูลค่ารวม {baht(main.value)} · กราฟแสดงมูลค่าคงคลังสิ้นวัน 14 วันล่าสุด</>}
        />
        <StatCard
          icon={Boxes}
          tone="violet"
          label="รายการยาพร้อมจ่าย"
          hint={`${num(main.units)} หน่วยในคลัง`}
          value={num(main.skus)}
          unit={`/ ${main.rows.length}`}
          trend={{ value: pctChange(h1.skus, h0.skus), suffix: "ใน 14 วัน" }}
          spark={{ data: stats.spark.hist.map((p) => p.skus), variant: "dots", label: "จำนวนรายการยาที่มีสต็อก 14 วัน" }}
          info="จำนวนรายการยาที่มีสต็อกมากกว่า 0 · กราฟแสดงย้อนหลัง 14 วัน"
          href="/inventory"
        />
        <StatCard
          icon={ClipboardCheck}
          tone="amber"
          label="ใบเบิกรออนุมัติ"
          hint="ใบเบิกจากสาขาย่อย"
          value={stats.pending.length}
          unit="ใบ"
          note={urgent ? <span className="font-medium text-rose-600">ด่วน {urgent} ใบ</span> : `รอจัดส่ง ${stats.approved.length} ใบ`}
          spark={{ data: stats.spark.newReqs, variant: "bars", color: "#22b573", label: "ใบเบิกใหม่ 14 วัน" }}
          info="กราฟ: ใบเบิกใหม่ทุก 2 วัน ในช่วง 14 วันล่าสุด (แท่งเข้ม = 7 วันหลัง)"
          href="/requisitions?status=pending"
        />
        <StatCard
          icon={Truck}
          tone="sky"
          label="กำลังจัดส่ง"
          hint="ระหว่างทางไปสาขา"
          value={stats.shipped.length}
          unit="ใบ"
          note={`จ่ายออก 30 วัน ${num(stats.outbound30)} หน่วย`}
          spark={{ data: stats.spark.outbound, variant: "area", label: "หน่วยยาจ่ายออกให้สาขา 14 วัน" }}
          info="กราฟ: หน่วยยาที่จ่ายออกให้สาขาต่อวัน 14 วันล่าสุด"
          href="/requisitions?status=shipped"
        />
        <StatCard
          icon={PackageMinus}
          tone="orange"
          label="ยาต่ำกว่าจุดสั่งซื้อ"
          hint={`หมดสต็อก ${main.out} รายการ`}
          value={main.low + main.out}
          unit="รายการ"
          trend={{ value: pctChange(h1.low + h1.out, h0.low + h0.out), suffix: "ใน 14 วัน" }}
          spark={{ data: stats.spark.hist.map((p) => p.low + p.out), variant: "area", color: "#ea4c8c", label: "จำนวนยาต่ำกว่าจุดสั่งซื้อ 14 วัน" }}
          info="รวมยาที่ต่ำกว่าจุดสั่งซื้อและหมดสต็อก · กราฟแสดงย้อนหลัง 14 วัน"
          href="/inventory?status=low"
        />
        <StatCard
          icon={AlarmClock}
          tone="pink"
          label="ใกล้หมดอายุ"
          hint={`ภายใน ${db.settings.expiryWarnDays} วัน`}
          value={main.expiring + main.expired}
          unit="ล็อต"
          note={main.expired ? <span className="font-medium text-rose-600">หมดอายุแล้ว {main.expired} ล็อต</span> : "ยังไม่มีล็อตหมดอายุ"}
          spark={{ data: stats.spark.expiry, variant: "bars", emphasis: "start", label: "ล็อตที่จะหมดอายุแยกตามช่วงเวลา" }}
          info={`กราฟ: จำนวนล็อตที่จะหมดอายุ แบ่ง ${db.settings.expiryWarnDays} วันข้างหน้าเป็น 6 ช่วง (ซ้าย = ใกล้ที่สุด)`}
          href="/inventory?status=expiring"
        />
      </div>

      <div className="grid gap-5 xl:flex-1 xl:grid-cols-3">
        <section className="panel relative isolate min-h-[420px] overflow-hidden xl:col-span-2">
          <div className="absolute inset-0">
            <NetworkMap branches={net.branches} info={net.info} routes={net.routes} padding={{ top: 70, bottom: 40, left: 40, right: 40 }} />
          </div>
          <div className="pointer-events-none absolute inset-x-3 top-3 z-[500] flex items-start justify-between gap-2">
            <div className="glass pointer-events-auto rounded-2xl px-4 py-2.5">
              <div className="text-[13px] font-semibold">เครือข่ายสาขา</div>
              <div className="text-xs text-muted-foreground">
                {subs.length} สาขาย่อย · สุขภาพสต็อกเฉลี่ย {Math.round(subs.reduce((s, x) => s + x.health, 0) / Math.max(1, subs.length))}%
              </div>
            </div>
            {can("monitor.view") && (
              <Button size="sm" className="pointer-events-auto rounded-xl shadow-lg" asChild>
                <Link href="/monitor">
                  เปิดแผนที่ติดตาม <ArrowUpRight />
                </Link>
              </Button>
            )}
          </div>
          <NetworkMapLegend />
        </section>

        {/* the calendar's height sets the row; the map stretches to match */}
        <DashboardCalendar events={stats.calendar} />
      </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-3">
        <Panel
          className="xl:col-span-2"
          title="ความเคลื่อนไหวคลังกลาง"
          description={`จำนวนหน่วยยาคงคลัง · จุดสีแสดง${MOVEMENT_PERIODS[period].label}ที่มีรับเข้าหรือจ่ายออกให้สาขา (${MOVEMENT_PERIODS[period].span})`}
          action={<MovementPeriodToggle value={period} onChange={setPeriod} />}
        >
          <StockMovementLine data={movement} period={period} />
        </Panel>
        <Panel title="มูลค่าคงคลังตามประเภทยา" description="5 ประเภทแรก มูลค่าตามราคาขายคลังกลาง">
          <BarList
            format={compactBaht}
            items={[
              ...stats.cats.slice(0, 5).map(([k, v]) => ({ key: k, label: k, value: v })),
              ...(stats.cats.length > 5 ? [{ key: "other", label: <span className="text-muted-foreground">อื่นๆ ({stats.cats.length - 5} ประเภท)</span>, value: stats.cats.slice(5).reduce((s, [, v]) => s + v, 0), color: "#a5b4fc" }] : []),
            ]}
          />
        </Panel>
      </div>

      {/* the recent-requisition list and the top-dispensed ranking are about the same height, so they share a row */}
      <div className="grid gap-5 xl:grid-cols-3">
        <Panel className="xl:col-span-2" title="ใบเบิกยาล่าสุด" action={<Link href="/requisitions" className="text-xs text-primary hover:underline">ดูทั้งหมด</Link>} bodyClassName="px-2 pb-2">
          <div className="space-y-1">
            {stats.recent.map((r) => {
              const from = bm.get(r.fromBranchId)
              const total = r.items.reduce((s, i) => s + i.requestedQty, 0)
              return (
                <Link key={r.id} href={`/requisitions/${r.id}`} className="flex items-center gap-3 rounded-xl px-3 py-2.5 transition hover:bg-muted">
                  <div className="grid size-9 place-items-center rounded-xl bg-secondary text-primary">
                    <ClipboardCheck className="size-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-[13px] font-medium">
                      <span className="font-mono">{r.code}</span>
                      {r.priority === "urgent" && <span className="rounded-md bg-rose-50 px-1.5 text-[10px] font-semibold text-rose-600">ด่วน</span>}
                    </div>
                    <div className="truncate text-xs text-muted-foreground">
                      {main.branch.shortName} <ArrowRight className="inline size-3" /> {from?.shortName} · {r.items.length} รายการ · {num(total)} หน่วย
                    </div>
                  </div>
                  <div className="hidden text-right text-xs text-muted-foreground sm:block">{timeAgo(r.createdAt)}</div>
                  <ReqStatusPill status={r.status} />
                </Link>
              )
            })}
          </div>
        </Panel>
        <Panel title="ยาที่จ่ายให้สาขามากที่สุด" description="จัดอันดับตามมูลค่า 30 วันล่าสุด">
          <BarList
            format={compactBaht}
            items={stats.top.map((t) => ({
              key: t.drug.id,
              label: (
                <span className="flex items-center gap-2">
                  <DrugImage drug={t.drug} variant="thumb" className="size-6" />
                  {drugName(t.drug)}
                </span>
              ),
              value: t.value,
              sub: `${num(t.qty)} ${t.drug.unit}`,
            }))}
          />
        </Panel>
      </div>

      <div className="grid gap-5 xl:grid-cols-3">
        {/* follows the height of its neighbours; a long list scrolls inside */}
        <ColumnFill className="xl:min-h-[24rem]">
          <Panel
            title="ยาใกล้หมดอายุในคลังกลาง"
            description={`ภายใน ${db.settings.expiryWarnDays} วัน · เรียงตามวันหมดอายุ`}
            action={<Link href="/inventory?status=expiring" className="text-xs text-primary hover:underline">ดูทั้งหมด</Link>}
            className="min-h-0 flex-1"
            bodyClassName="flex min-h-0 flex-col px-2 pb-2"
            footer={<ListFooter shown={Math.min(6, stats.expiring.length)} total={stats.expiring.length} unit="ล็อต" href="/inventory?status=expiring" />}
          >
            {stats.expiring.length === 0 && <EmptyState icon={AlarmClock} title="ไม่มียาใกล้หมดอายุ" className="h-full py-8" />}
            <div className="min-h-0 space-y-1 overflow-y-auto">
              {stats.expiring.slice(0, 6).map(({ row, lot, days }) => (
                <Link key={lot.id} href={`/drugs/${row.drug.id}`} className="flex items-center gap-3 rounded-xl px-3 py-2 transition hover:bg-muted">
                  <div className={cn("grid size-11 shrink-0 place-items-center rounded-xl text-center leading-none", days <= db.settings.expiryCriticalDays ? "bg-rose-50 text-rose-600" : "bg-amber-50 text-amber-700")}>
                    <div>
                      <div className="num text-base font-semibold">{days < 0 ? "!" : days}</div>
                      <div className="text-[9px]">{days < 0 ? "หมดแล้ว" : "วัน"}</div>
                    </div>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px] font-medium">
                      {drugName(row.drug)}
                    </div>
                    <div className="truncate text-[11px] text-muted-foreground">
                      Lot {lot.lotNo} · หมดอายุ {dateMed(lot.expiryDate)} · {num(lot.qty)} {row.drug.unit}
                    </div>
                  </div>
                </Link>
              ))}
            </div>
            {stats.expiring.length > 0 && (
              <ExpirySummary days={stats.expiring.map((e) => e.days)} criticalDays={db.settings.expiryCriticalDays} warnDays={db.settings.expiryWarnDays} />
            )}
          </Panel>
        </ColumnFill>
        <Panel title="ยาในคลังกลางที่ต้องสั่งซื้อ" description="ต่ำกว่าจุดสั่งซื้อ (Reorder point)" action={<Link href="/inventory?status=low" className="text-xs text-primary hover:underline">ดูทั้งหมด</Link>} bodyClassName="px-2 pb-2"
          footer={<ListFooter shown={Math.min(6, stats.lowRows.length)} total={stats.lowRows.length} unit="รายการ" href="/inventory?status=low" />}
        >
          {stats.lowRows.length === 0 && <EmptyState icon={Boxes} title="สต็อกคลังกลางเพียงพอทุกรายการ" className="h-full py-8" />}
          <div className="space-y-1">
            {stats.lowRows.slice(0, 6).map((r) => (
              <Link key={r.drug.id} href={`/drugs/${r.drug.id}`} className="flex items-center gap-3 rounded-xl px-3 py-2 transition hover:bg-muted">
                <DrugImage drug={r.drug} variant="thumb" className="size-10" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px] font-medium">
                    {drugName(r.drug)}
                  </div>
                  <MeterBar value={r.qty} max={r.max} marker={r.min} className="mt-1.5" barClassName={r.status === "low" ? "bg-amber-400" : "bg-rose-500"} />
                </div>
                <div className="w-24 text-right">
                  <div className="num text-[13px] font-semibold">{num(r.qty)}</div>
                  <div className="text-[11px] text-muted-foreground">ขั้นต่ำ {num(r.min)}</div>
                </div>
              </Link>
            ))}
          </div>
        </Panel>
        {/* follows the height of its neighbours; the branch list scrolls inside */}
        <ColumnFill className="xl:min-h-[24rem]">
        <Panel
          title="สถานะสต็อกรายสาขา"
          description="อัปเดตจากการบันทึกของแต่ละสาขา"
          action={<Link href="/monitor" className="text-xs text-primary hover:underline">ดูทั้งหมด</Link>}
          className="min-h-0 flex-1"
          bodyClassName="min-h-0 overflow-y-auto"
        >
          <div className="-mx-2 space-y-1">
            {subs.map((s) => (
              <Link key={s.branch.id} href={`/monitor?branch=${s.branch.id}`} className="block rounded-xl px-2 py-2 transition hover:bg-muted">
                <div className="flex items-center gap-2">
                  <span className={cn("size-2 rounded-full", s.tone === "good" ? "bg-emerald-500" : s.tone === "warn" ? "bg-amber-500" : "bg-rose-500")} />
                  <span className="flex-1 truncate text-[13px] font-medium">{s.branch.shortName}</span>
                  <span className="num text-[13px] font-semibold">{s.health}%</span>
                </div>
                <MeterBar
                  value={s.health}
                  max={100}
                  className="mt-1.5"
                  barClassName={s.tone === "good" ? "bg-emerald-500" : s.tone === "warn" ? "bg-amber-400" : "bg-rose-500"}
                />
                <div className="mt-1 flex justify-between text-[11px] text-muted-foreground">
                  <span>
                    ใกล้หมด {s.low} · หมด {s.out}
                  </span>
                  <span className={cn(s.staleDays !== null && s.staleDays >= db.settings.staleUpdateDays && "font-medium text-amber-600")}>
                    อัปเดต {s.branch.lastStockUpdateAt ? timeAgo(s.branch.lastStockUpdateAt) : "ยังไม่เคย"}
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </Panel>
        </ColumnFill>
      </div>
    </div>
  )
}

/** "showing x of y" + link, pinned to the panel bottom so neighbouring panels line up */
function ListFooter({ shown, total, unit, href }: { shown: number; total: number; unit: string; href: string }) {
  return (
    <>
      <span>{total ? `แสดง ${num(shown)} จาก ${num(total)} ${unit}` : `ไม่มี${unit}ที่ต้องดำเนินการ`}</span>
      <Link href={href} className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
        ไปที่สต็อกยา <ArrowRight className="size-3" />
      </Link>
    </>
  )
}
