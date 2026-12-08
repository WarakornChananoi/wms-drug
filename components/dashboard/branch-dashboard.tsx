"use client"

import Link from "next/link"
import { useMemo } from "react"
import {
  AlarmClock,
  ArrowRight,
  Boxes,
  ClipboardPlus,
  History,
  PackageX,
  RefreshCcw,
  ShoppingCart,
  TriangleAlert,
  Truck,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { BranchTypeBadge, ColumnFill, EmptyState, MeterBar, PageHeader, Panel, ReqStatusPill, StatCard, StockStatusPill } from "@/components/app/bits"
import { DrugImage } from "@/components/drug/drug-image"
import { ReqStepper } from "@/components/requisition/req-stepper"
import { useCurrent } from "@/hooks/use-current"
import { STOCK_STATUS } from "@/lib/constants"
import { dateMed, dateTime, num, timeAgo } from "@/lib/format"
import { branchMap, branchStock, bucketSum, dailySeries, daysUntil, expiryBuckets, pctChange, stockHistory, topDrugs, userName, hasExpiry } from "@/lib/selectors"
import { useDatabase } from "@/lib/store"
import { cn } from "@/lib/utils"
import { DashboardCalendar, expiryEvents, requisitionEvents, stockUpdateEvents } from "./dashboard-calendar"
import { ExpirySummary } from "./expiry-summary"
import { BarList, DailyBars } from "./charts"
import { drugName } from "@/lib/drug-meta"

export function BranchDashboard() {
  const db = useDatabase()
  const { branch, user, can } = useCurrent()

  const s = useMemo(() => {
    if (!branch) return null
    const rows = branchStock(db, branch.id)
    const ids = new Set([branch.id])
    const usage = dailySeries(db, ids, 14, ["dispense"])
    const need = rows
      .filter((r) => r.status === "out" || r.status === "critical" || r.status === "low")
      .sort((a, b) => a.qty / Math.max(1, a.min) - b.qty / Math.max(1, b.min))
    const expiring = rows
      .flatMap((r) => r.lots.filter(hasExpiry).map((l) => ({ row: r, lot: l, days: daysUntil(l.expiryDate) })))
      .filter((x) => x.days <= db.settings.expiryWarnDays)
      .sort((a, b) => a.days - b.days)
    const reqs = db.requisitions.filter((r) => r.fromBranchId === branch.id)
    const active = reqs.find((r) => ["shipped", "approved", "pending"].includes(r.status)) ?? reqs[0]
    const updates = db.stockUpdates.filter((u) => u.branchId === branch.id).sort((a, b) => b.at.localeCompare(a.at))
    const top = topDrugs(db, ids, 14, "dispense", 6)
    const week = usage.slice(-7).reduce((x, d) => x + (d.dispense as number), 0)
    const prevWeek = usage.slice(0, 7).reduce((x, d) => x + (d.dispense as number), 0)
    const hist = stockHistory(db, branch.id, rows, 14)
    const expiryBars = expiryBuckets(expiring.map((e) => e.days), db.settings.expiryWarnDays)
    const bm = branchMap(db.branches)
    const calendar = [
      ...expiryEvents(rows, db.settings.expiryCriticalDays),
      ...requisitionEvents(reqs, (r) => bm.get(r.toBranchId)?.shortName),
      ...stockUpdateEvents(updates),
    ]
    return { rows, usage, need, expiring, reqs, active, updates, top, week, prevWeek, hist, expiryBars, calendar }
  }, [db, branch])

  if (!branch || !s) return null
  const out = s.rows.filter((r) => r.status === "out").length
  const low = s.rows.filter((r) => r.status === "low" || r.status === "critical").length
  const stale = branch.lastStockUpdateAt ? -daysUntil(branch.lastStockUpdateAt) : 999
  const change = s.prevWeek ? Math.round(((s.week - s.prevWeek) / s.prevWeek) * 100) : 0
  const h0 = s.hist[0]
  const h1 = s.hist[s.hist.length - 1]

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={new Date().toLocaleDateString("th-TH", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
        title={branch.name}
        description={
          <span className="inline-flex flex-wrap items-center gap-2">
            <BranchTypeBadge type="sub" /> ผู้ใช้งาน: {user.name} · {branch.openHours}
          </span>
        }
        actions={
          <>
            {can("inventory.update") && (
              <Button variant="outline" className="h-9 bg-white" asChild>
                <Link href="/stock-update">
                  <RefreshCcw /> อัปเดตสต็อก
                </Link>
              </Button>
            )}
            {can("requisition.create") && (
              <Button className="h-9" asChild>
                <Link href="/requisitions/new">
                  <ClipboardPlus /> สร้างใบเบิกยา
                </Link>
              </Button>
            )}
          </>
        }
      />

      {stale >= db.settings.staleUpdateDays && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-800 ring-1 ring-amber-200">
          <TriangleAlert className="size-4" />
          <span className="flex-1">
            สาขานี้ไม่ได้อัปเดตสต็อกมา {stale >= 999 ? "นาน" : `${stale} วัน`} — คลังกลางจะไม่เห็นยอดคงเหลือที่ถูกต้อง
          </span>
          {can("inventory.update") && (
            <Button size="sm" variant="outline" className="bg-white" asChild>
              <Link href="/stock-update">อัปเดตตอนนี้</Link>
            </Button>
          )}
        </div>
      )}

      {/* 3 cards on the first row, 2 wider ones on the second */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-6">
        <div className="xl:col-span-2">
          <StatCard
            icon={Boxes}
            tone="indigo"
            label="รายการยาในสาขา"
            hint={`${num(s.rows.reduce((x, r) => x + r.qty, 0))} หน่วยคงเหลือ`}
            value={s.rows.filter((r) => r.qty > 0).length}
            unit={`/ ${s.rows.length}`}
            trend={{ value: pctChange(h1.skus, h0.skus), suffix: "ใน 14 วัน" }}
            spark={{ data: s.hist.map((p) => p.skus), variant: "area", label: "จำนวนรายการยาที่มีสต็อก 14 วัน" }}
            info="จำนวนรายการยาที่มีสต็อกมากกว่า 0 · กราฟแสดงย้อนหลัง 14 วัน"
            href="/inventory"
          />
        </div>
        <div className="xl:col-span-2">
          <StatCard
            icon={TriangleAlert}
            tone="amber"
            label="ยาใกล้หมด"
            hint="ต่ำกว่าจุดสั่งซื้อ"
            value={low}
            unit="รายการ"
            trend={{ value: pctChange(h1.low, h0.low), suffix: "ใน 14 วัน" }}
            spark={{ data: s.hist.map((p) => p.low), variant: "dots", label: "จำนวนยาใกล้หมด 14 วัน" }}
            info="ยาที่คงเหลือไม่เกินจุดสั่งซื้อ · กราฟแสดงย้อนหลัง 14 วัน"
            href="/inventory?status=low"
          />
        </div>
        <div className="sm:col-span-2 xl:col-span-2">
          <StatCard
            icon={PackageX}
            tone="rose"
            label="ยาหมดสต็อก"
            hint={out ? "ควรเบิกด่วน" : "ไม่มียาหมด"}
            value={out}
            unit="รายการ"
            trend={{ value: pctChange(h1.out, h0.out), suffix: "ใน 14 วัน" }}
            spark={{ data: s.hist.map((p) => p.out), variant: "area", label: "จำนวนยาหมดสต็อก 14 วัน" }}
            info="กราฟแสดงจำนวนยาหมดสต็อกย้อนหลัง 14 วัน"
            href="/inventory?status=out"
          />
        </div>
        <div className="xl:col-span-3">
          <StatCard
            icon={AlarmClock}
            tone="violet"
            label="ใกล้หมดอายุ"
            hint={`ภายใน ${db.settings.expiryWarnDays} วัน`}
            value={s.expiring.length}
            unit="ล็อต"
            note={s.expiring.some((e) => e.days < 0) ? <span className="font-medium text-rose-600">หมดอายุแล้ว {s.expiring.filter((e) => e.days < 0).length} ล็อต</span> : "ยังไม่มีล็อตหมดอายุ"}
            spark={{ data: s.expiryBars, variant: "bars", emphasis: "start", color: "#ea4c8c", label: "ล็อตที่จะหมดอายุแยกตามช่วงเวลา" }}
            info={`กราฟ: จำนวนล็อตที่จะหมดอายุ แบ่ง ${db.settings.expiryWarnDays} วันข้างหน้าเป็น 6 ช่วง (ซ้าย = ใกล้ที่สุด)`}
            href="/inventory?status=expiring"
          />
        </div>
        <div className="xl:col-span-3">
          <StatCard
            icon={RefreshCcw}
            label="อัปเดตสต็อกล่าสุด"
            hint={branch.lastStockUpdateAt ? dateTime(branch.lastStockUpdateAt) : "-"}
            value={<span className="text-[26px]">{branch.lastStockUpdateAt ? timeAgo(branch.lastStockUpdateAt) : "ยังไม่เคย"}</span>}
            tone={stale >= db.settings.staleUpdateDays ? "amber" : "emerald"}
            note={`บันทึกจ่ายยา 7 วัน ${num(s.week)} หน่วย`}
            spark={{ data: bucketSum(s.usage.map((d) => d.dispense as number), 2), variant: "bars", label: "หน่วยยาที่บันทึกจ่าย 14 วัน" }}
            info="กราฟ: หน่วยยาที่บันทึกจ่ายทุก 2 วัน ในช่วง 14 วันล่าสุด (แท่งเข้ม = 7 วันหลัง)"
            href={can("inventory.update") ? "/stock-update" : undefined}
          />
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-3">
        <Panel
          className="xl:col-span-2"
          title="ปริมาณการใช้ยา 14 วัน"
          description={
            <>
              สัปดาห์นี้ {num(s.week)} หน่วย{" "}
              {s.prevWeek > 0 && (
                <span className={cn("font-medium", change >= 0 ? "text-indigo-600" : "text-slate-500")}>
                  ({change >= 0 ? "+" : ""}
                  {change}% จากสัปดาห์ก่อน)
                </span>
              )}
            </>
          }
        >
          <DailyBars data={s.usage} dataKey="dispense" label="จ่ายยา" />
        </Panel>

        <Panel title="ติดตามใบเบิกยา" action={<Link href="/requisitions" className="text-xs text-primary hover:underline">ทั้งหมด</Link>}>
          {s.active ? (
            <div className="space-y-4">
              <Link href={`/requisitions/${s.active.id}`} className="block rounded-2xl bg-gradient-to-br from-indigo-50 to-sky-50 p-4 ring-1 ring-indigo-100 transition hover:shadow-md">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="font-mono text-sm font-semibold">{s.active.code}</div>
                    <div className="text-xs text-muted-foreground">
                      {s.active.items.length} รายการ · สร้าง {timeAgo(s.active.createdAt)}
                    </div>
                  </div>
                  <ReqStatusPill status={s.active.status} />
                </div>
                <div className="mt-4">
                  <ReqStepper req={s.active} compact />
                </div>
                {s.active.status === "shipped" && (
                  <div className="mt-3 flex items-center gap-2 rounded-xl bg-white/80 px-3 py-2 text-xs text-sky-700">
                    <Truck className="size-4" /> ยากำลังเดินทางมาที่สาขา กดเพื่อยืนยันรับยา
                  </div>
                )}
              </Link>
              <div className="space-y-1">
                {s.reqs
                  .filter((r) => r.id !== s.active!.id)
                  .slice(0, 3)
                  .map((r) => (
                    <Link key={r.id} href={`/requisitions/${r.id}`} className="flex items-center justify-between gap-2 rounded-xl px-2 py-1.5 text-[13px] transition hover:bg-muted">
                      <span className="font-mono">{r.code}</span>
                      <span className="text-xs text-muted-foreground">{dateMed(r.createdAt)}</span>
                      <ReqStatusPill status={r.status} />
                    </Link>
                  ))}
              </div>
            </div>
          ) : (
            <EmptyState icon={ShoppingCart} title="ยังไม่มีใบเบิก" />
          )}
        </Panel>
      </div>

      {/* the refill list and the top-usage ranking are about the same height, so they share a row */}
      <div className="grid gap-5 xl:grid-cols-3">
        <Panel
          className="xl:col-span-2"
          title="ยาที่ต้องเติมสต็อก"
          description="ต่ำกว่าจุดสั่งซื้อ เรียงตามความเร่งด่วน"
          action={
            can("requisition.create") && s.need.length > 0 ? (
              <Button size="sm" asChild>
                <Link href="/requisitions/new">
                  <ClipboardPlus /> เบิกทั้งหมด ({s.need.length})
                </Link>
              </Button>
            ) : undefined
          }
          bodyClassName="px-2 pb-2"
        >
          {s.need.length === 0 && <EmptyState icon={Boxes} title="สต็อกเพียงพอทุกรายการ" description="ยังไม่มียาที่ต่ำกว่าจุดสั่งซื้อ" />}
          <div className="space-y-1">
            {s.need.slice(0, 7).map((r) => (
              <div key={r.drug.id} className="flex items-center gap-3 rounded-xl px-3 py-2 transition hover:bg-muted">
                <DrugImage drug={r.drug} variant="thumb" className="size-11" />
                <Link href={`/drugs/${r.drug.id}`} className="min-w-0 flex-1">
                  <div className="truncate text-[13px] font-medium">
                    {drugName(r.drug)}
                  </div>
                  <div className="mt-1.5 flex items-center gap-2">
                    <MeterBar value={r.qty} max={r.max} marker={r.min} className="max-w-48" barClassName={STOCK_STATUS[r.status].bar} />
                    <span className="num text-[11px] whitespace-nowrap text-muted-foreground">
                      {num(r.qty)} / {num(r.max)} {r.drug.unit}
                    </span>
                  </div>
                </Link>
                <StockStatusPill status={r.status} />
                {can("requisition.create") && (
                  <Button size="sm" variant={r.status === "out" || r.status === "critical" ? "default" : "outline"} asChild>
                    <Link href={`/requisitions/new?add=${r.drug.id}`}>เบิก</Link>
                  </Button>
                )}
              </div>
            ))}
          </div>
        </Panel>
        <Panel title="ยาที่ใช้มากที่สุด" description="14 วันล่าสุด จัดอันดับตามมูลค่า">
          <BarList
            items={s.top.map((t) => ({
              key: t.drug.id,
              label: (
                <span className="flex items-center gap-2">
                  <DrugImage drug={t.drug} variant="thumb" className="size-6" />
                  {drugName(t.drug)}
                </span>
              ),
              value: t.qty,
              sub: `มูลค่า ${num(t.value)} บาท`,
            }))}
            format={(n) => `${num(n)} หน่วย`}
          />
        </Panel>
      </div>

      <div className="grid gap-5 xl:grid-cols-3">
        {/* follows the height of its neighbours; a long list scrolls inside */}
        <ColumnFill className="xl:min-h-[24rem]">
          <Panel
            title="ใกล้หมดอายุ"
            description={`ภายใน ${db.settings.expiryWarnDays} วัน · เรียงตามวันหมดอายุ`}
            className="min-h-0 flex-1"
            bodyClassName="flex min-h-0 flex-col px-2 pb-2"
            footer={
              <>
                <span>{s.expiring.length ? `แสดง ${num(Math.min(6, s.expiring.length))} จาก ${num(s.expiring.length)} ล็อต` : "ไม่มีล็อตที่ต้องจัดการ"}</span>
                <Link href="/inventory?status=expiring" className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
                  ไปที่สต็อกยา <ArrowRight className="size-3" />
                </Link>
              </>
            }
          >
            {s.expiring.length === 0 && <EmptyState icon={AlarmClock} title="ไม่มียาใกล้หมดอายุ" className="h-full py-8" />}
            <div className="min-h-0 space-y-1 overflow-y-auto">
              {s.expiring.slice(0, 6).map(({ row, lot, days }) => (
                <div key={lot.id} className="flex items-center gap-3 rounded-xl px-3 py-2">
                  <div className={cn("grid size-11 shrink-0 place-items-center rounded-xl text-center leading-none", days < 0 ? "bg-rose-500 text-white" : days <= db.settings.expiryCriticalDays ? "bg-rose-50 text-rose-600" : "bg-amber-50 text-amber-700")}>
                    <div>
                      <div className="num text-base font-semibold">{days < 0 ? Math.abs(days) : days}</div>
                      <div className="text-[9px]">{days < 0 ? "วันที่แล้ว" : "วัน"}</div>
                    </div>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px] font-medium">
                      {drugName(row.drug)}
                    </div>
                    <div className="truncate text-[11px] text-muted-foreground">
                      Lot {lot.lotNo} · {days < 0 ? "หมดอายุแล้ว" : `exp ${dateMed(lot.expiryDate)}`} · {num(lot.qty)} {row.drug.unit}
                    </div>
                  </div>
                </div>
              ))}
            </div>
            {s.expiring.length > 0 && (
              <ExpirySummary days={s.expiring.map((e) => e.days)} criticalDays={db.settings.expiryCriticalDays} warnDays={db.settings.expiryWarnDays} />
            )}
          </Panel>
        </ColumnFill>
        <Panel
          title="ประวัติการอัปเดตสต็อก"
          icon={History}
          bodyClassName="px-2 pb-2"
          footer={
            <>
              <span>{s.updates.length ? `แสดง ${num(Math.min(6, s.updates.length))} จาก ${num(s.updates.length)} ครั้ง` : "ยังไม่มีการอัปเดต"}</span>
              {can("inventory.update") && (
                <Link href="/stock-update" className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
                  อัปเดตสต็อก <ArrowRight className="size-3" />
                </Link>
              )}
            </>
          }
        >
          <div className="space-y-1">
            {s.updates.slice(0, 6).map((u) => (
              <div key={u.id} className="flex items-center gap-3 rounded-xl px-3 py-2">
                <div className={cn("grid size-9 place-items-center rounded-xl", u.type === "count" ? "bg-violet-50 text-violet-600" : "bg-sky-50 text-sky-600")}>
                  <RefreshCcw className="size-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] font-medium">{u.type === "count" ? "นับสต็อกจริง" : "บันทึกการจ่ายยา"}</div>
                  <div className="truncate text-[11px] text-muted-foreground">
                    {u.itemCount} รายการ · {num(u.totalQty)} หน่วย · โดย {userName(db, u.by)}
                  </div>
                </div>
                <div className="text-right text-[11px] text-muted-foreground">{timeAgo(u.at)}</div>
              </div>
            ))}
            {s.updates.length === 0 && <EmptyState icon={History} title="ยังไม่มีประวัติ" className="h-full py-8" />}
          </div>
        </Panel>
        <DashboardCalendar events={s.calendar} />
      </div>
    </div>
  )
}
