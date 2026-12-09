"use client"

import Link from "next/link"
import { useParams, useRouter } from "next/navigation"
import { useMemo, useState } from "react"
import {
  ArrowLeft,
  Barcode,
  Boxes,
  CalendarClock,
  Factory,
  History,
  Layers,
  PackageOpen,
  Pencil,
  Pill as PillIcon,
  Tag,
  Trash2,
  TrendingDown,
  Warehouse,
} from "lucide-react"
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
import { Table, TableBody, TableCell, TableHeader, TableRow } from "@/components/ui/table"
import { TablePagination } from "@/components/app/table-pagination"
import { SortableHead } from "@/components/app/sortable-head"
import { usePagination } from "@/hooks/use-pagination"
import { useSort } from "@/hooks/use-sort"
import { BranchTypeBadge, ColumnFill, EmptyState, Forbidden, MeterBar, Panel, Pill, StatCard, StockStatusPill } from "@/components/app/bits"
import { MOVEMENT_PERIODS, MovementPeriodToggle, StockMovementLine } from "@/components/dashboard/charts"
import { DashboardCalendar, requisitionEvents, stockUpdateEvents, type CalendarEvent } from "@/components/dashboard/dashboard-calendar"
import { AddToCartButton } from "@/components/cart/add-to-cart-button"
import { DrugFormDialog } from "@/components/drug/drug-form-dialog"
import { DrugImage } from "@/components/drug/drug-image"
import { PriceHistoryChart } from "@/components/drug/price-history-chart"
import { QtyHint } from "@/components/drug/qty"
import { useCurrent } from "@/hooks/use-current"
import { deleteDrug } from "@/lib/actions"
import { currentPrices, priceIndex } from "@/lib/central"
import { packIndex, splitQty } from "@/lib/units"
import { STOCK_STATUS, STOCK_STATUS_RANK, TX_TYPES } from "@/lib/constants"
import { baht2, dateShort, dateTime, num, time, todayIso } from "@/lib/format"
import { branchMap, branchStock, daysUntil, dayKey, hasExpiry, pharmacyBranches, signFlow, stockMovement, userName, type MovementPeriod } from "@/lib/selectors"
import { useDatabase, useDB } from "@/lib/store"
import { cn } from "@/lib/utils"
import { drugName, uomLabel } from "@/lib/drug-meta"

const LOT_SOURCE = { supplier: "ผู้จำหน่าย", transfer: "โอนจากคลัง", adjust: "ปรับยอด", import: "นำเข้าจากไฟล์ stock" } as const

export default function DrugDetailPage() {
  const { can } = useCurrent()
  if (!can("drug.view")) return <Forbidden />
  return <DrugDetail />
}

function DrugDetail() {
  const { id } = useParams<{ id: string }>()
  const router = useRouter()
  const db = useDatabase()
  const commit = useDB((s) => s.commit)
  const { pharmacy, branch, can, isMain, multiBranch } = useCurrent()
  // the main warehouse (or a user over several branches) oversees the network; a sub branch sees itself and the main warehouse it requisitions from
  const seeAll = isMain || multiBranch
  const [editing, setEditing] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const drug = db.drugs.find((d) => d.id === id && d.pharmacyId === pharmacy?.id)

  const perBranch = useMemo(() => {
    if (!drug) return []
    return pharmacyBranches(db, pharmacy?.id)
      .filter((b) => seeAll || b.id === branch?.id || b.type === "main")
      .sort((a, b) => (a.type === b.type ? a.code.localeCompare(b.code) : a.type === "main" ? -1 : 1))
      .map((b) => ({ branch: b, row: branchStock(db, b.id).find((r) => r.drug.id === drug.id) ?? null }))
  }, [db, drug, pharmacy?.id, seeAll, branch?.id])
  const branchSort = useSort(perBranch, {
    branch: (p) => p.branch.shortName,
    level: (p) => (p.row ? p.row.qty / Math.max(p.row.max, p.row.qty, 1) : undefined),
    qty: (p) => p.row?.qty ?? 0,
    minmax: (p) => p.row?.min,
    expiry: (p) => (p.row?.nextExpiry ? new Date(p.row.nextExpiry) : undefined),
    status: (p) => (p.row ? STOCK_STATUS_RANK[p.row.status] : undefined),
  })
  const branchPg = usePagination(branchSort.rows, { resetKey: `${drug?.id ?? ""}|${branchSort.id}` })

  // this drug's stock line at the current branch: every increase counts as in, every decrease as out
  const [period, setPeriod] = useState<MovementPeriod>("day")
  const hereRows = useMemo(() => {
    const row = perBranch.find((p) => p.branch.id === branch?.id)?.row
    return row ? [row] : []
  }, [perBranch, branch?.id])
  const daily = useMemo(
    () => (drug && branch ? stockMovement(db, branch.id, hereRows, "day", { drugId: drug.id, flow: signFlow }) : []),
    [db, drug, branch, hereRows]
  )
  const movement = useMemo(
    () => (drug && branch ? stockMovement(db, branch.id, hereRows, period, { drugId: drug.id, flow: signFlow }) : []),
    [db, drug, branch, hereRows, period]
  )

  const recent = useMemo(() => {
    if (!drug) return []
    const ids = new Set(seeAll ? pharmacyBranches(db, pharmacy?.id).map((b) => b.id) : branch ? [branch.id] : [])
    return db.transactions
      .filter((t) => t.drugId === drug.id && ids.has(t.branchId))
      .sort((a, b) => b.at.localeCompare(a.at))
      .slice(0, 12)
  }, [db, drug, pharmacy?.id, seeAll, branch])

  // this drug's dated work at the current branch: lot expiries, supplier receipts, requisitions, stock updates
  const calendar = useMemo<CalendarEvent[]>(() => {
    if (!drug || !branch) return []
    const bm = branchMap(db.branches)
    const row = branchStock(db, branch.id).find((r) => r.drug.id === drug.id)
    const expiries: CalendarEvent[] = (row?.lots ?? [])
      .filter((l) => l.qty > 0)
      .filter(hasExpiry)
      .map((l) => ({
        id: `exp-${l.id}`,
        date: l.expiryDate.slice(0, 10),
        kind: "expiry",
        title: `Lot ${l.lotNo} หมดอายุ`,
        sub: `คงเหลือ ${num(l.qty)} ${drug.unit}`,
        urgent: daysUntil(l.expiryDate) <= db.settings.expiryCriticalDays,
      }))
    const receipts: CalendarEvent[] = db.transactions
      .filter((t) => t.drugId === drug.id && t.branchId === branch.id && t.type === "receive")
      .map((t) => ({
        id: `rcv-${t.id}`,
        date: dayKey(new Date(t.at)),
        kind: "received",
        title: `รับเข้าจากผู้จำหน่าย${t.lotNo ? ` · Lot ${t.lotNo}` : ""}`,
        sub: `+${num(t.qty)} ${drug.unit} · ${time(t.at)}`,
      }))
    const reqs = db.requisitions.filter((r) => (r.fromBranchId === branch.id || r.toBranchId === branch.id) && r.items.some((i) => i.drugId === drug.id))
    const updates = db.stockUpdates.filter((u) => u.branchId === branch.id && u.items.some((i) => i.drugId === drug.id))
    return [
      ...expiries,
      ...receipts,
      ...requisitionEvents(reqs, (r) => bm.get(r.fromBranchId === branch.id ? r.toBranchId : r.fromBranchId)?.shortName),
      ...stockUpdateEvents(updates),
    ]
  }, [db, drug, branch])

  // central price list of this drug: what is in effect per unit, and the full history
  const prices = useMemo(() => {
    if (!drug) return null
    const rows = priceIndex(db.prices).get(drug.id) ?? []
    const today = todayIso()
    const current = currentPrices(rows, today)
    const units = [...new Set(rows.map((r) => r.uom))].sort((a, b) => (a === "" ? -1 : b === "" ? 1 : a.localeCompare(b)))
    const history = [...rows].sort(
      (a, b) => units.indexOf(a.uom) - units.indexOf(b.uom) || (b.startDate ?? "").localeCompare(a.startDate ?? "")
    )
    const mine = branch && branch.type === "sub" ? db.branchPrices.filter((p) => p.branchId === branch.id && p.drugId === drug.id) : []
    return { today, current, units, history, mine }
  }, [db.prices, db.branchPrices, drug, branch])
  const historySort = useSort(prices?.history ?? [], {
    uom: (p) => uomLabel(drug, p.uom),
    price: (p) => p.price,
    start: (p) => p.startDate,
    end: (p) => p.endDate,
    status: (p) => (prices?.current.get(p.uom) === p ? 0 : p.startDate && prices && p.startDate > prices.today ? 1 : 2),
  })

  if (!drug || !drug.active) {
    return (
      <div className="panel mx-auto mt-10 max-w-lg">
        <EmptyState
          icon={PillIcon}
          title="ไม่พบรายการยา"
          description="รายการยานี้อาจถูกลบไปแล้ว หรือไม่ได้อยู่ในร้านยาที่คุณเลือก"
          action={
            <Button asChild variant="outline">
              <Link href="/inventory">กลับหน้าสต็อกยา</Link>
            </Button>
          }
        />
      </div>
    )
  }

  const bm = branchMap(db.branches)
  const here = perBranch.find((p) => p.branch.id === branch?.id)?.row ?? null
  const network = perBranch.reduce((s, p) => s + (p.row?.qty ?? 0), 0)
  const networkValue = perBranch.reduce((s, p) => s + (p.row?.value ?? 0), 0)
  const used30 = daily.reduce((s, d) => s + d.out, 0)
  const perDay = used30 / 30
  const coverDays = here && perDay > 0 ? Math.floor(here.qty / perDay) : null
  const lots = here?.lots ?? []
  const lotQty = lots.reduce((s, l) => s + l.qty, 0)

  const packs = packIndex(db.prices).get(drug.id) ?? []
  const info: { label: string; value: React.ReactNode }[] = [
    { label: "รหัสยา", value: <span className="font-mono">{drug.code}</span> },
    { label: "รหัสบาร์โค้ด", value: <span className="font-mono">{drug.barcode || "-"}</span> },
    { label: "ชื่อยาสามัญ", value: drug.genericName || "-" },
    { label: "ประเภทยา", value: drug.drugType || "-" },
    { label: "รูปแบบยา", value: drug.form || "-" },
    { label: "ความแรง", value: drug.strength || "-" },
    { label: "ขนาดบรรจุ", value: drug.packSize || "-" },
    { label: "หน่วยนับ", value: drug.unit || "-" },
    {
      label: "หน่วยขายแบบแพ็ก",
      value: packs.length ? packs.map((p) => `1 ${p.name} = ${num(p.factor)} ${drug.unit || "หน่วย"}`).join(" · ") : "-",
    },
    { label: "ราคาขาย/หน่วยนับ (คลังกลาง)", value: drug.price !== null ? baht2(drug.price) : "-" },
    { label: "ผู้จัดจำหน่าย", value: drug.distributor || "-" },
    { label: "ผู้ผลิต", value: drug.manufacturer || "-" },
    { label: "ISED", value: drug.ised || "-" },
    { label: "สถานะ", value: drug.status || "-" },
  ]

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="ghost" size="sm" className="-ml-2 text-muted-foreground" asChild>
          <Link href="/inventory">
            <ArrowLeft /> สต็อกยา
          </Link>
        </Button>
        <div className="flex gap-2">
          <AddToCartButton drug={drug} className="h-9" />
          {can("requisition.create") && branch?.type === "sub" && (
            <Button variant="outline" className="h-9" asChild>
              <Link href={`/requisitions/new?add=${drug.id}`}>
                <PackageOpen /> เบิกยานี้
              </Link>
            </Button>
          )}
          {can("drug.edit") && (
            <Button variant="outline" className="h-9" onClick={() => setEditing(true)}>
              <Pencil /> แก้ไข
            </Button>
          )}
          {can("drug.delete") && (
            <Button variant="outline" className="h-9 text-rose-600 hover:bg-rose-50 hover:text-rose-700" onClick={() => setDeleting(true)}>
              <Trash2 /> ลบ
            </Button>
          )}
        </div>
      </div>

      {/* row 1: identity card beside the key numbers — the chart stretches to the card's height, so neither side leaves a gap */}
      <div className="grid gap-5 xl:grid-cols-[380px_1fr]">
        <section className="panel flex flex-col p-3">
          <div className="relative">
            <DrugImage drug={drug} className="aspect-square w-full rounded-[calc(var(--radius-2xl)-12px)]" />
            <div className="absolute top-3 left-3 flex flex-col items-start gap-1.5">
              {here ? <StockStatusPill status={here.status} /> : <Pill className="bg-white/90 text-slate-500 ring-slate-200">ไม่มีในสาขานี้</Pill>}
            </div>
          </div>
          <div className="flex-1 px-2 pt-4 pb-2">
            <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
              <span className="font-mono">{drug.code}</span>
              {drug.drugType && (
                <>
                  <span>·</span>
                  {drug.drugType}
                </>
              )}
              {drug.form && (
                <>
                  <span>·</span>
                  {drug.form}
                </>
              )}
            </div>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight">
              {drugName(drug)}
            </h1>
            {drug.genericName && <div className="text-sm text-muted-foreground">{drug.genericName}</div>}
            <div className="mt-3 flex flex-wrap gap-1.5">
              {[drug.strength, drug.packSize, drug.unit].filter(Boolean).map((t) => (
                <Pill key={t} className="bg-slate-50 text-slate-600 ring-slate-200">
                  {t}
                </Pill>
              ))}
              {drug.status && drug.status !== "NORMAL" && <Pill className="bg-amber-50 text-amber-700 ring-amber-200">{drug.status}</Pill>}
            </div>
            {drug.usage && (
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                <span className="font-medium text-foreground">วิธีใช้:</span> {drug.usage}
              </p>
            )}
          </div>
        </section>

        <div className="flex min-w-0 flex-col gap-5">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <StatCard icon={Warehouse} tone="indigo" label={`คงเหลือที่${branch?.shortName ?? "สาขานี้"}`} value={num(here?.qty ?? 0)} unit={drug.unit} hint={splitQty(here?.qty ?? 0, drug.unit, packs) ?? undefined}>
              {here && <MeterBar value={here.qty} max={Math.max(here.max, here.qty)} marker={here.min} barClassName={STOCK_STATUS[here.status].bar} />}
            </StatCard>
            <StatCard icon={Boxes} tone="violet" label="คงเหลือทั้งเครือข่าย" value={num(network)} unit={drug.unit} hint={[splitQty(network, drug.unit, packs), `มูลค่า ${baht2(networkValue)}`].filter(Boolean).join(" · ")} />
            <StatCard icon={TrendingDown} tone="amber" label="ใช้/โอนออก 30 วัน" value={num(used30)} unit={drug.unit} hint={`เฉลี่ย ${perDay.toFixed(1)} ${drug.unit}/วัน`} />
            <StatCard
              icon={CalendarClock}
              tone={coverDays !== null && coverDays < 7 ? "rose" : "emerald"}
              label="ใช้ได้อีกประมาณ"
              value={coverDays === null ? "-" : num(coverDays)}
              unit="วัน"
              hint={here?.nextExpiry ? `ล็อตใกล้หมดอายุ ${dateShort(here.nextExpiry)}` : lots.length ? "ไม่มีข้อมูลวันหมดอายุ" : "ไม่มีล็อตคงเหลือ"}
            />
          </div>

          {/* chart and calendar share what is left of the row; side by side once there is room */}
          <div className="grid flex-1 gap-5 2xl:grid-cols-[minmax(0,1fr)_340px]">
          <Panel
            title="การเคลื่อนไหว"
            description={`คงเหลือ · รับเข้า / จ่ายออก ที่${branch?.shortName ?? ""} (${MOVEMENT_PERIODS[period].span})`}
            icon={History}
            action={<MovementPeriodToggle value={period} onChange={setPeriod} />}
            bodyClassName="flex min-h-[260px] flex-col xl:min-h-[220px]"
          >
            {/* the chart takes whatever height the row gives it */}
            <div className="relative min-h-0 flex-1">
              <StockMovementLine
                data={movement}
                period={period}
                unit={drug.unit}
                fill
                className="absolute inset-0"
                stockLabel="คงเหลือ"
                inLabel="รับเข้า"
                outLabel="จ่ายออก"
              />
            </div>
          </Panel>
          <DashboardCalendar events={calendar} drugId={drug.id} />
          </div>
        </div>
      </div>

      {/* row 2: full width, so any number of branches never unbalances a column */}
      <Panel
        title="สต็อกแยกตามสาขา"
        description={seeAll ? "ระดับคงเหลือเทียบกับจุดสั่งซื้อและสต็อกสูงสุด" : "สาขานี้และคลังกลาง เทียบกับจุดสั่งซื้อและสต็อกสูงสุด"}
        icon={Layers} bodyClassName="px-0 pb-1">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/40 text-xs">
              <SortableHead sort={branchSort} k="branch" className="pl-5">สาขา</SortableHead>
              <SortableHead sort={branchSort} k="level" className="w-[30%]">ระดับสต็อก</SortableHead>
              <SortableHead sort={branchSort} k="qty" className="text-right">คงเหลือ</SortableHead>
              <SortableHead sort={branchSort} k="minmax" className="text-right">ขั้นต่ำ/สูงสุด</SortableHead>
              <SortableHead sort={branchSort} k="expiry">หมดอายุใกล้สุด</SortableHead>
              <SortableHead sort={branchSort} k="status" className="pr-5">สถานะ</SortableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {branchPg.rows.map(({ branch: b, row }) => {
              const d = row?.daysToExpiry ?? null
              return (
                <TableRow key={b.id} className={cn(b.id === branch?.id && "bg-primary/[0.04]")}>
                  <TableCell className="pl-5">
                    <div className="flex items-center gap-2">
                      <span className="font-medium">{b.shortName}</span>
                      {b.type === "main" && <BranchTypeBadge type="main" className="h-5 px-2 text-[10px]" />}
                    </div>
                  </TableCell>
                  <TableCell>
                    {row ? <MeterBar value={row.qty} max={Math.max(row.max, row.qty)} marker={row.min} barClassName={STOCK_STATUS[row.status].bar} /> : <span className="text-xs text-muted-foreground">ยังไม่ได้ตั้งค่า</span>}
                  </TableCell>
                  <TableCell className="num text-right font-medium">
                    {num(row?.qty ?? 0)}
                    <QtyHint qty={row?.qty ?? 0} drug={drug} />
                  </TableCell>
                  <TableCell className="num text-right text-xs text-muted-foreground">{row ? `${num(row.min)} / ${num(row.max)}` : "-"}</TableCell>
                  <TableCell className="text-xs">
                    {row?.nextExpiry ? (
                      <span className={cn(d !== null && d < 0 ? "text-rose-600" : d !== null && d <= db.settings.expiryWarnDays ? "text-amber-600" : "text-muted-foreground")}>
                        {dateShort(row.nextExpiry)}
                        {d !== null && d <= db.settings.expiryWarnDays && ` (${d < 0 ? "หมดอายุ" : `${d} วัน`})`}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">-</span>
                    )}
                  </TableCell>
                  <TableCell className="pr-5">{row ? <StockStatusPill status={row.status} /> : <span className="text-xs text-muted-foreground">-</span>}</TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
        {seeAll && <TablePagination pagination={branchPg} unit="สาขา" className="px-5" />}
      </Panel>

      {prices && (
        <Panel
          title="ราคาขาย"
          description="ราคาคลังกลางที่ใช้อยู่ตอนนี้ กราฟและประวัติราคาจากไฟล์ราคายา"
          icon={Tag}
          bodyClassName="px-0 pb-1"
        >
          {prices.history.length === 0 ? (
            <EmptyState icon={Tag} title="ยังไม่มีราคาจากไฟล์ราคายา" description={drug.price !== null ? `ราคาจากรายการยา ${baht2(drug.price)}/${drug.unit}` : undefined} className="py-6" />
          ) : (
            <div className="grid gap-5 px-5 lg:grid-cols-[minmax(0,320px)_1fr]">
              <div className="space-y-2 self-start">
                {prices.units.map((u) => {
                  const cur = prices.current.get(u)
                  const mine = prices.mine.find((p) => p.uom === u)
                  return (
                    <div key={u || "base"} className="rounded-xl px-3 py-2.5 ring-1 ring-slate-900/[0.07]">
                      <div className="text-xs text-muted-foreground">ต่อ {uomLabel(drug, u)}</div>
                      <div className="num text-lg font-semibold">{cur ? baht2(cur.price) : "-"}</div>
                      {prices.mine.length > 0 || (branch?.type === "sub" && here) ? (
                        <div className={cn("text-xs", mine && cur && mine.price !== cur.price ? "text-amber-700" : "text-muted-foreground")}>
                          ราคา{branch?.shortName}: {mine ? baht2(mine.price) : "ยังไม่มี"}
                          {mine && cur && mine.price !== cur.price && (
                            <Link href="/prices" className="ml-1 underline">
                              รอตรวจสอบ
                            </Link>
                          )}
                        </div>
                      ) : null}
                    </div>
                  )
                })}
              </div>
              <PriceHistoryChart rows={prices.history} units={prices.units} unitLabel={(u) => uomLabel(drug, u)} today={prices.today} />
              <div className="max-h-72 overflow-y-auto lg:col-span-2">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/40 text-xs">
                      <SortableHead sort={historySort} k="uom">หน่วย</SortableHead>
                      <SortableHead sort={historySort} k="price" className="text-right">ราคา</SortableHead>
                      <SortableHead sort={historySort} k="start">เริ่ม</SortableHead>
                      <SortableHead sort={historySort} k="end">สิ้นสุด</SortableHead>
                      <SortableHead sort={historySort} k="status">สถานะ</SortableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {historySort.rows.map((p) => {
                      const live = prices.current.get(p.uom) === p
                      const future = !!p.startDate && p.startDate > prices.today
                      return (
                        <TableRow key={p.id} className={cn("text-xs", live && "bg-emerald-50/50")}>
                          <TableCell>{uomLabel(drug, p.uom)}</TableCell>
                          <TableCell className="num text-right font-medium">{baht2(p.price)}</TableCell>
                          <TableCell>{p.startDate ? dateShort(p.startDate) : "-"}</TableCell>
                          <TableCell>{p.endDate ? dateShort(p.endDate) : "-"}</TableCell>
                          <TableCell>
                            {live ? (
                              <Pill className="bg-emerald-50 text-emerald-700 ring-emerald-200">ใช้อยู่</Pill>
                            ) : future ? (
                              <Pill className="bg-sky-50 text-sky-700 ring-sky-200">มีผลในอนาคต</Pill>
                            ) : (
                              <span className="text-muted-foreground">ประวัติ</span>
                            )}
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              </div>
            </div>
          )}
        </Panel>
      )}

      {/* row 3: the drug facts set the height; lots and movements share it and scroll inside when long */}
      <div className="grid gap-5 xl:grid-cols-[380px_1fr]">
        <Panel title="ข้อมูลยา" icon={Barcode}>
          <dl className="divide-y text-sm">
            {info.map((i) => (
              <div key={i.label} className="flex items-center justify-between gap-4 py-2">
                <dt className="text-muted-foreground">{i.label}</dt>
                <dd className="num text-right font-medium">{i.value}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-3 flex items-center gap-2 rounded-xl bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
            <Factory className="size-3.5" /> แก้ไขล่าสุด {dateTime(drug.updatedAt)}
          </div>
        </Panel>

        <ColumnFill className="xl:min-h-[26rem]">
          <Panel
            title={`ล็อตคงเหลือที่${branch?.shortName ?? ""}`}
            description="เรียงตามวันหมดอายุ (FEFO)"
            icon={CalendarClock}
            className="min-h-0 shrink-0 xl:max-h-[60%]"
            bodyClassName="min-h-0 overflow-y-auto pt-px"
            footer={
              lots.length ? (
                <>
                  <span>
                    รวม {num(lots.length)} ล็อต · {num(lotQty)} {drug.unit}
                  </span>
                  {here?.nextExpiry && <span>ล็อตถัดไปหมดอายุ {dateShort(here.nextExpiry)}</span>}
                </>
              ) : undefined
            }
          >
            {lots.length ? (
              <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
                {lots.map((l, i) => {
                  const d = l.expiryDate ? daysUntil(l.expiryDate) : null
                  return (
                    <div key={l.id} className="flex items-center gap-3 rounded-xl px-3 py-2.5 ring-1 ring-slate-900/[0.07]">
                      <div className={cn("grid size-8 shrink-0 place-items-center rounded-lg text-xs font-semibold", i === 0 ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}>{i + 1}</div>
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-mono text-sm font-medium">{l.lotNo}</div>
                        <div className="truncate text-xs text-muted-foreground">
                          รับเข้า {dateShort(l.receivedAt)} · {LOT_SOURCE[l.source]}
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <div className="num text-sm font-semibold">
                          {num(l.qty)} <span className="text-xs font-normal text-muted-foreground">{drug.unit}</span>
                        </div>
                        <div className={cn("text-xs", d === null ? "text-muted-foreground" : d < 0 ? "text-rose-600" : d <= db.settings.expiryWarnDays ? "text-amber-600" : "text-muted-foreground")}>
                          {l.expiryDate ? `หมดอายุ ${dateShort(l.expiryDate)}` : "ไม่มีข้อมูลวันหมดอายุ"}
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            ) : (
              <EmptyState icon={PackageOpen} title="ไม่มีล็อตคงเหลือ" className="py-6" />
            )}
          </Panel>

          <Panel
            title="รายการเคลื่อนไหวล่าสุด"
            description={seeAll ? "ทุกสาขาในเครือข่าย" : `เฉพาะ${branch?.shortName ?? "สาขานี้"}`}
            icon={History}
            className="min-h-0 flex-1 xl:min-h-48"
            bodyClassName="min-h-0 overflow-y-auto"
          >
            {recent.length ? (
              // newest first, read down the first column then the second
              <ol className="grid gap-x-8 lg:auto-cols-[minmax(0,1fr)] lg:grid-flow-col" style={{ gridTemplateRows: `repeat(${Math.ceil(recent.length / 2)}, auto)` }}>
                {recent.map((t) => (
                  <li key={t.id} className="flex min-w-0 items-center gap-3 rounded-lg px-1 py-1.5">
                    <span className="size-2 shrink-0 rounded-full" style={{ background: TX_TYPES[t.type].color }} />
                    <div className="min-w-0 flex-1 text-sm leading-tight">
                      <div className="truncate">
                        {TX_TYPES[t.type].label} <span className="text-muted-foreground">· {bm.get(t.branchId)?.shortName}</span>
                      </div>
                      <div className="truncate text-xs text-muted-foreground">
                        {dateTime(t.at)} · {userName(db, t.by)}
                        {t.lotNo && ` · ${t.lotNo}`}
                      </div>
                    </div>
                    <span className={cn("num text-sm font-semibold", t.qty > 0 ? "text-emerald-600" : "text-foreground")}>
                      {t.qty > 0 ? "+" : ""}
                      {num(t.qty)}
                    </span>
                  </li>
                ))}
              </ol>
            ) : (
              <EmptyState icon={History} title="ยังไม่มีการเคลื่อนไหว" className="h-full py-6" />
            )}
          </Panel>
        </ColumnFill>
      </div>

      {editing && <DrugFormDialog open onOpenChange={setEditing} drug={drug} />}

      <AlertDialog open={deleting} onOpenChange={setDeleting}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>ลบรายการยา {drugName(drug)}?</AlertDialogTitle>
            <AlertDialogDescription>
              รายการยาจะถูกซ่อนจากทุกสาขา ประวัติการเคลื่อนไหวและรายงานย้อนหลังยังคงอยู่
              {network > 0 && <span className="mt-2 block font-medium text-amber-700">ยังมียาคงเหลือในเครือข่าย {num(network)} {drug.unit}</span>}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>ยกเลิก</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                commit((d) => deleteDrug(d, drug.id))
                toast.success(`ลบ ${drugName(drug)} แล้ว`)
                router.push("/inventory?view=catalog")
              }}
            >
              ลบรายการยา
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

