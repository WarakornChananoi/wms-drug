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
  ShieldAlert,
  Snowflake,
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
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { TablePagination } from "@/components/app/table-pagination"
import { usePagination } from "@/hooks/use-pagination"
import { BranchTypeBadge, ColumnFill, EmptyState, Forbidden, MeterBar, Panel, Pill, StatCard, StockStatusPill } from "@/components/app/bits"
import { MOVEMENT_PERIODS, MovementPeriodToggle, StockMovementLine } from "@/components/dashboard/charts"
import { DashboardCalendar, requisitionEvents, stockUpdateEvents, type CalendarEvent } from "@/components/dashboard/dashboard-calendar"
import { AddToCartButton } from "@/components/cart/add-to-cart-button"
import { DrugFormDialog } from "@/components/drug/drug-form-dialog"
import { DrugImage } from "@/components/drug/drug-image"
import { useCurrent } from "@/hooks/use-current"
import { deleteDrug } from "@/lib/actions"
import { CATEGORIES, FORMS, STOCK_STATUS, STORAGE, TX_TYPES } from "@/lib/constants"
import { baht2, dateShort, dateTime, num, time } from "@/lib/format"
import { branchMap, branchStock, daysUntil, dayKey, pharmacyBranches, signFlow, stockMovement, userName, type MovementPeriod } from "@/lib/selectors"
import { useDatabase, useDB } from "@/lib/store"
import { cn } from "@/lib/utils"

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
  const branchPg = usePagination(perBranch, { resetKey: drug?.id ?? "" })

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

  if (!drug || !drug.active) {
    return (
      <div className="panel mx-auto mt-10 max-w-lg">
        <EmptyState
          icon={PillIcon}
          title="ไม่พบรายการยา"
          description="รายการยานี้อาจถูกลบไปแล้ว หรือไม่ได้อยู่ในร้านยาที่คุณเลือก"
          action={
            <Button asChild variant="outline">
              <Link href="/drugs">กลับรายการยา</Link>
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
  const cat = CATEGORIES[drug.category]
  const lots = here?.lots ?? []
  const lotQty = lots.reduce((s, l) => s + l.qty, 0)
  const margin = drug.price > 0 ? ((drug.price - drug.cost) / drug.price) * 100 : 0

  const info: { label: string; value: React.ReactNode }[] = [
    { label: "รหัสยา", value: <span className="font-mono">{drug.code}</span> },
    { label: "บาร์โค้ด", value: <span className="font-mono">{drug.barcode || "-"}</span> },
    { label: "ความแรง", value: drug.strength },
    { label: "หน่วยนับ", value: drug.unit },
    { label: "บรรจุภัณฑ์", value: `${num(drug.packSize)} ${drug.unit} / ${drug.packUnit}` },
    { label: "ผู้ผลิต", value: drug.manufacturer || "-" },
    { label: "ต้นทุน/หน่วย", value: baht2(drug.cost) },
    { label: "ราคาขาย/หน่วย", value: <>{baht2(drug.price)} <span className="text-xs text-emerald-600">({margin.toFixed(0)}%)</span></> },
    { label: "จุดสั่งซื้อ (สาขาย่อย)", value: `${num(drug.reorderPoint)} ${drug.unit}` },
    { label: "สต็อกสูงสุด (สาขาย่อย)", value: `${num(drug.maxStock)} ${drug.unit}` },
  ]

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="ghost" size="sm" className="-ml-2 text-muted-foreground" asChild>
          <Link href="/drugs">
            <ArrowLeft /> รายการยาทั้งหมด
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
            <DrugImage drug={drug} className="aspect-square w-full" />
            <div className="absolute top-3 left-3 flex flex-col items-start gap-1.5">
              {here ? <StockStatusPill status={here.status} /> : <Pill className="bg-white/90 text-slate-500 ring-slate-200">ไม่มีในสาขานี้</Pill>}
            </div>
          </div>
          <div className="flex-1 px-2 pt-4 pb-2">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <span className="size-2 rounded-full" style={{ background: cat.color }} />
              {cat.label}
              <span>·</span>
              {FORMS[drug.form].label}
            </div>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight">
              {drug.genericName} <span className="font-normal text-muted-foreground">{drug.strength}</span>
            </h1>
            <div className="text-sm text-muted-foreground">{drug.thaiName}</div>
            <div className="mt-3 flex flex-wrap gap-1.5">
              <Pill className={drug.storage === "cold" ? "bg-sky-50 text-sky-700 ring-sky-200" : drug.storage === "controlled" ? "bg-violet-50 text-violet-700 ring-violet-200" : "bg-slate-50 text-slate-600 ring-slate-200"}>
                {drug.storage === "cold" && <Snowflake className="size-3" />}
                {STORAGE[drug.storage].label} · {STORAGE[drug.storage].hint}
              </Pill>
              {drug.highAlert && (
                <Pill className="bg-rose-50 text-rose-700 ring-rose-200">
                  <ShieldAlert className="size-3" /> High Alert Drug
                </Pill>
              )}
              {drug.controlled && <Pill className="bg-violet-50 text-violet-700 ring-violet-200">ยาควบคุมพิเศษ</Pill>}
            </div>
            {drug.description && <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{drug.description}</p>}
          </div>
        </section>

        <div className="flex min-w-0 flex-col gap-5">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <StatCard icon={Warehouse} tone="indigo" label={`คงเหลือที่${branch?.shortName ?? "สาขานี้"}`} value={num(here?.qty ?? 0)} unit={drug.unit}>
              {here && <MeterBar value={here.qty} max={Math.max(here.max, here.qty)} marker={here.min} barClassName={STOCK_STATUS[here.status].bar} />}
            </StatCard>
            <StatCard icon={Boxes} tone="violet" label="คงเหลือทั้งเครือข่าย" value={num(network)} unit={drug.unit} hint={`มูลค่า ${baht2(networkValue)}`} />
            <StatCard icon={TrendingDown} tone="amber" label="ใช้/โอนออก 30 วัน" value={num(used30)} unit={drug.unit} hint={`เฉลี่ย ${perDay.toFixed(1)} ${drug.unit}/วัน`} />
            <StatCard
              icon={CalendarClock}
              tone={coverDays !== null && coverDays < 7 ? "rose" : "emerald"}
              label="ใช้ได้อีกประมาณ"
              value={coverDays === null ? "-" : num(coverDays)}
              unit="วัน"
              hint={here?.nextExpiry ? `ล็อตใกล้หมดอายุ ${dateShort(here.nextExpiry)}` : "ไม่มีล็อตคงเหลือ"}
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
              <TableHead className="pl-5">สาขา</TableHead>
              <TableHead className="w-[30%]">ระดับสต็อก</TableHead>
              <TableHead className="text-right">คงเหลือ</TableHead>
              <TableHead className="text-right">ขั้นต่ำ/สูงสุด</TableHead>
              <TableHead>หมดอายุใกล้สุด</TableHead>
              <TableHead className="pr-5">สถานะ</TableHead>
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
                  <TableCell className="num text-right font-medium">{num(row?.qty ?? 0)}</TableCell>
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
                  const d = daysUntil(l.expiryDate)
                  return (
                    <div key={l.id} className="flex items-center gap-3 rounded-xl px-3 py-2.5 ring-1 ring-slate-900/[0.07]">
                      <div className={cn("grid size-8 shrink-0 place-items-center rounded-lg text-xs font-semibold", i === 0 ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}>{i + 1}</div>
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-mono text-sm font-medium">{l.lotNo}</div>
                        <div className="truncate text-xs text-muted-foreground">
                          รับเข้า {dateShort(l.receivedAt)} · {l.source === "supplier" ? "ผู้จำหน่าย" : l.source === "transfer" ? "โอนจากคลัง" : "ปรับยอด"}
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <div className="num text-sm font-semibold">
                          {num(l.qty)} <span className="text-xs font-normal text-muted-foreground">{drug.unit}</span>
                        </div>
                        <div className={cn("text-xs", d < 0 ? "text-rose-600" : d <= db.settings.expiryWarnDays ? "text-amber-600" : "text-muted-foreground")}>
                          หมดอายุ {dateShort(l.expiryDate)}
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
            <AlertDialogTitle>ลบรายการยา {drug.genericName}?</AlertDialogTitle>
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
                toast.success(`ลบ ${drug.genericName} แล้ว`)
                router.push("/drugs")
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

