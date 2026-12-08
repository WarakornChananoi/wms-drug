"use client"

import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { useMemo, useState } from "react"
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowRight,
  Boxes,
  Building2,
  CalendarClock,
  Check,
  CircleDollarSign,
  FilterX,
  LayoutGrid,
  MapPin,
  Minus,
  MoreHorizontal,
  PackageOpen,
  PackageSearch,
  Pencil,
  Plus,
  Search,
  Send,
  SlidersHorizontal,
  Table2,
  Trash,
  Upload,
  XCircle,
} from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectSeparator, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { TablePagination } from "@/components/app/table-pagination"
import { usePagination } from "@/hooks/use-pagination"
import { Tabs, TabsBadge, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { BranchTypeBadge, EmptyState, Forbidden, MeterBar, PageHeader, StatCard, StockStatusPill } from "@/components/app/bits"
import { DrugCatalog } from "@/components/drug/drug-catalog"
import { DrugImage } from "@/components/drug/drug-image"
import { QtyHint } from "@/components/drug/qty"
import { DrugPickerDialog } from "@/components/drug/drug-picker-dialog"
import { DrugFormDialog } from "@/components/drug/drug-form-dialog"
import type { Drug } from "@/lib/types"
import { useBranchParam } from "@/hooks/use-branch-param"
import { useCurrent } from "@/hooks/use-current"
import { adjustLot, receiveStock, setBranchItem } from "@/lib/actions"
import { STOCK_STATUS } from "@/lib/constants"
import { addDaysIso, baht, baht2, dateShort, num } from "@/lib/format"
import { branchStock, daysUntil, hasExpiry, type StockRow } from "@/lib/selectors"
import { useDatabase, useDB, useSession } from "@/lib/store"
import { cn } from "@/lib/utils"
import { AddToCartButton } from "@/components/cart/add-to-cart-button"
import { drugName, drugSearchText, drugSub } from "@/lib/drug-meta"

type Filter = "all" | "low" | "out" | "expiring" | "over"
const SEVERITY = { out: 0, critical: 1, low: 2, over: 3, healthy: 4 } as const

export default function InventoryPage() {
  const { can, branch, multiBranch } = useCurrent()
  const params = useSearchParams()
  if (!can("inventory.view")) return <Forbidden />
  if (!branch) return <Forbidden message="ยังไม่ได้เลือกสาขา" />
  // the whole drug catalog is for admins and drug-data editors; a branch pharmacist works from the branch's stock
  const catalogOk = can("drug.view") && (multiBranch || can("drug.create") || can("drug.edit") || can("drug.delete"))
  if (!catalogOk) return <Inventory key={branch.id} />
  const catalog = params.get("view") === "catalog"
  return catalog ? <DrugCatalog scope={<ScopeSelect catalog={catalog} catalogOk={catalogOk} />} /> : <Inventory key={branch.id} />
}

/**
 * Which drugs the page lists: one branch's stock (the same setting as the header's branch switcher)
 * or the whole drug catalog.
 */
function ScopeSelect({ catalog, catalogOk }: { catalog: boolean; catalogOk: boolean }) {
  const db = useDatabase()
  const router = useRouter()
  const { pharmacy, branch, branches } = useCurrent()
  const setBranch = useSession((s) => s.setBranch)
  const active = useMemo(() => db.drugs.filter((d) => d.pharmacyId === pharmacy?.id && d.active), [db.drugs, pharmacy?.id])
  // drugs each branch carries (stocking row or stock on hand: the rows branchStock() gives)
  const carried = useMemo(() => {
    const m = new Map<string, Set<string>>()
    const ids = new Set(branches.map((x) => x.id))
    const live = new Set(active.map((d) => d.id))
    const add = (br: string, d: string) => {
      if (!ids.has(br) || !live.has(d)) return
      let set = m.get(br)
      if (!set) m.set(br, (set = new Set()))
      set.add(d)
    }
    for (const i of db.branchItems) add(i.branchId, i.drugId)
    for (const l of db.lots) if (l.qty > 0) add(l.branchId, l.drugId)
    return m
  }, [db.branchItems, db.lots, active, branches])
  const pick = (v: string) => {
    if (v === "all") return router.replace("/inventory?view=catalog")
    if (v !== branch?.id) setBranch(v)
    if (catalog) router.replace("/inventory")
  }
  return (
    <Select value={catalog ? "all" : branch?.id} onValueChange={pick}>
      <SelectTrigger className="h-9 w-[240px]" aria-label="แสดงยาของ">
        <Building2 className="text-muted-foreground" />
        <SelectValue />
      </SelectTrigger>
      <SelectContent className="max-h-80">
        {branches.map((x) => (
          <SelectItem key={x.id} value={x.id}>
            {x.type === "main" ? (x.shortName.includes("คลังกลาง") ? x.shortName : `${x.shortName} (คลังกลาง)`) : x.shortName}{" "}
            <span className="num text-xs text-muted-foreground">({num(carried.get(x.id)?.size ?? 0)})</span>
          </SelectItem>
        ))}
        {catalogOk && (
          <>
            <SelectSeparator />
            <SelectItem value="all">
              ยาทั้งหมด <span className="num text-xs text-muted-foreground">({num(active.length)})</span>
            </SelectItem>
          </>
        )}
      </SelectContent>
    </Select>
  )
}

function Inventory() {
  useBranchParam()
  const db = useDatabase()
  const params = useSearchParams()
  const { branch, isMain, can } = useCurrent()
  const b = branch!
  const initialFilter = (["low", "out", "expiring", "over"] as const).find((f) => f === params.get("status")) ?? "all"
  const [filter, setFilter] = useState<Filter>(initialFilter)
  const [q, setQ] = useState("")
  const [form, setForm] = useState("all")
  const [sort, setSort] = useState("status")
  const [receiving, setReceiving] = useState<string | null | false>(params.get("action") === "receive" && isMain && can("inventory.receive") ? null : false)
  const [adjusting, setAdjusting] = useState<StockRow | null>(null)
  const [setting, setSetting] = useState<StockRow | null>(null)
  const [editingDrug, setEditingDrug] = useState<Drug | null>(null)
  const [view, setView] = useState<"grid" | "table">("table")

  const rows = useMemo(() => branchStock(db, b.id), [db, b.id])
  const forms = useMemo(() => {
    const m = new Map<string, number>()
    for (const r of rows) if (r.drug.form) m.set(r.drug.form, (m.get(r.drug.form) ?? 0) + 1)
    return [...m.entries()].sort((x, y) => y[1] - x[1])
  }, [rows])
  const warn = db.settings.expiryWarnDays
  const isExpiring = (r: StockRow) => r.daysToExpiry !== null && r.daysToExpiry <= warn

  const counts = {
    all: rows.length,
    low: rows.filter((r) => r.status === "low" || r.status === "critical").length,
    out: rows.filter((r) => r.status === "out").length,
    expiring: rows.filter(isExpiring).length,
    over: rows.filter((r) => r.status === "over").length,
  }
  const totalValue = rows.reduce((s, r) => s + r.value, 0)
  const totalUnits = rows.reduce((s, r) => s + r.qty, 0)
  const expiringValue = rows.reduce(
    (s, r) => s + r.lots.filter(hasExpiry).filter((l) => daysUntil(l.expiryDate) <= warn).reduce((a, l) => a + l.qty * l.cost, 0),
    0
  )

  const list = rows
    .filter((r) => {
      if (filter === "low" && !(r.status === "low" || r.status === "critical")) return false
      if (filter === "out" && r.status !== "out") return false
      if (filter === "over" && r.status !== "over") return false
      if (filter === "expiring" && !isExpiring(r)) return false
      if (form !== "all" && r.drug.form !== form) return false
      const s = q.trim().toLowerCase()
      if (s && !`${drugSearchText(r.drug)} ${(r.item?.location ?? "").toLowerCase()}`.includes(s)) return false
      return true
    })
    .sort((a, b2) => {
      switch (sort) {
        case "name":
          return drugName(a.drug).localeCompare(drugName(b2.drug), "th")
        case "qty":
          return a.qty / Math.max(1, a.min) - b2.qty / Math.max(1, b2.min)
        case "value":
          return b2.value - a.value
        case "expiry":
          return (a.daysToExpiry ?? 9999) - (b2.daysToExpiry ?? 9999)
        default:
          return SEVERITY[a.status] - SEVERITY[b2.status] || a.qty / Math.max(1, a.min) - b2.qty / Math.max(1, b2.min)
      }
    })
  const resetKey = `${b.id}|${filter}|${form}|${q}|${sort}`
  const pg = usePagination(list, { resetKey })
  const gridPg = usePagination(list, { pageSize: 12, resetKey })
  const activeFilters = (form !== "all" ? 1 : 0) + (q.trim() ? 1 : 0)
  const clearFilters = () => {
    setQ("")
    setForm("all")
  }

  const canReceive = isMain && can("inventory.receive")
  const canAdjust = can("inventory.adjust")
  const canEditDrug = can("drug.edit")
  const canReq = !isMain && can("requisition.create")
  const expiryCls = (d: number) =>
    d < 0 ? "font-medium text-rose-600" : d <= db.settings.expiryCriticalDays ? "text-rose-600" : d <= warn ? "text-amber-600" : "text-muted-foreground"

  /** cart, requisition and manage buttons, shared by the table rows and the cards */
  const rowActions = (r: StockRow, size: string) => (
    <>
      <AddToCartButton drug={r.drug} iconOnly variant="ghost" className={size} />
      {canReq && (r.status === "low" || r.status === "critical" || r.status === "out") && (
        <Button size="sm" variant="secondary" className={size === "size-8" ? "h-8" : "h-9"} asChild>
          <Link href={`/requisitions/new?add=${r.drug.id}`}>เบิก</Link>
        </Button>
      )}
      {(canReceive || canAdjust || canEditDrug) && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className={size} aria-label={`จัดการ ${drugName(r.drug)}`}>
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            {canReceive && (
              <DropdownMenuItem onSelect={() => setReceiving(r.drug.id)}>
                <ArrowDownToLine /> รับยาเข้า
              </DropdownMenuItem>
            )}
            {canAdjust && (
              <>
                <DropdownMenuItem onSelect={() => setAdjusting(r)} disabled={!r.lots.length}>
                  <SlidersHorizontal /> ปรับยอด / ตัดจำหน่าย
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => setSetting(r)}>
                  <MapPin /> ตั้งค่า min/max และตำแหน่ง
                </DropdownMenuItem>
              </>
            )}
            {canEditDrug && (
              <>
                {(canReceive || canAdjust) && <DropdownMenuSeparator />}
                <DropdownMenuItem onSelect={() => setEditingDrug(r.drug)}>
                  <Pencil /> แก้ไขรายการยา
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </>
  )

  const tiles: { key: Filter; icon: typeof Boxes; label: string; value: string; unit?: string; hint: string; tone: "indigo" | "amber" | "rose" | "violet" | "sky" }[] = [
    { key: "all", icon: Boxes, label: "รายการยาในคลัง", value: num(rows.length), unit: "รายการ", hint: `${num(totalUnits)} หน่วย · ${baht(totalValue)}`, tone: "indigo" },
    { key: "low", icon: AlertTriangle, label: "ต่ำกว่าจุดสั่งซื้อ", value: num(counts.low), unit: "รายการ", hint: "ควรเติมสต็อก", tone: "amber" },
    { key: "out", icon: XCircle, label: "หมดสต็อก", value: num(counts.out), unit: "รายการ", hint: "ไม่มียาคงเหลือ", tone: "rose" },
    { key: "expiring", icon: CalendarClock, label: `หมดอายุใน ${warn} วัน`, value: num(counts.expiring), unit: "รายการ", hint: `มูลค่า ${baht(expiringValue)}`, tone: "violet" },
  ]

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={
          <span className="flex items-center gap-2">
            <BranchTypeBadge type={b.type} className="h-5 text-[10px]" /> {b.name}
          </span>
        }
        title="สต็อกยา"
        description={isMain ? "คลังกลาง: นำเข้ายอดจากไฟล์ stock รับยาจากผู้จำหน่าย และเพิ่มยาเข้าสาขา" : "สต็อกของสาขา: ตรวจระดับคงเหลือและเบิกยาจากคลังกลาง"}
        actions={
          <>
            {canReq && (
              <Button variant="outline" className="h-9" asChild>
                <Link href="/requisitions/new">
                  <PackageOpen /> สร้างใบเบิก
                </Link>
              </Button>
            )}
            {!isMain && can("inventory.update") && (
              <Button variant="outline" className="h-9" asChild>
                <Link href="/stock-update">อัปเดตสต็อก</Link>
              </Button>
            )}
            {isMain && can("central.import") && (
              <Button variant="outline" className="h-9" asChild>
                <Link href="/central/import?kind=stock">
                  <Upload /> นำเข้าไฟล์ stock
                </Link>
              </Button>
            )}
            {isMain && can("central.assign") && (
              <Button variant="outline" className="h-9" asChild>
                <Link href="/central/assign">
                  <Send /> เพิ่มยาเข้าสาขา
                </Link>
              </Button>
            )}
            {canReceive && (
              <Button className="h-9" onClick={() => setReceiving(null)}>
                <ArrowDownToLine /> รับยาเข้าคลัง
              </Button>
            )}
          </>
        }
      />

      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        {tiles.map((t) => (
          <button key={t.key} type="button" onClick={() => setFilter(t.key)} className="text-left">
            <StatCard
              icon={t.icon}
              tone={t.tone}
              label={t.label}
              value={t.value}
              unit={t.unit}
              hint={t.hint}
              className={cn("cursor-pointer transition hover:-translate-y-0.5 hover:shadow-lg", filter === t.key && "ring-2 ring-primary/60")}
            />
          </button>
        ))}
      </div>

      <div className="panel overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b p-2.5">
          <Tabs value={filter} onValueChange={(v) => setFilter(v as Filter)}>
            <TabsList>
              <TabsTrigger value="all">ทั้งหมด <TabsBadge>{num(counts.all)}</TabsBadge></TabsTrigger>
              <TabsTrigger value="low">ใกล้หมด <TabsBadge tone="amber" muted={counts.low === 0}>{counts.low}</TabsBadge></TabsTrigger>
              <TabsTrigger value="out">หมด <TabsBadge tone="rose" muted={counts.out === 0}>{counts.out}</TabsBadge></TabsTrigger>
              <TabsTrigger value="expiring">ใกล้หมดอายุ <TabsBadge tone="violet" muted={counts.expiring === 0}>{counts.expiring}</TabsBadge></TabsTrigger>
              <TabsTrigger value="over">เกินสต็อก <TabsBadge tone="sky" muted={counts.over === 0}>{counts.over}</TabsBadge></TabsTrigger>
            </TabsList>
          </Tabs>
          <Select value={form} onValueChange={setForm}>
            <SelectTrigger className="h-9 w-[180px]" aria-label="รูปแบบยา">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="max-h-80">
              <SelectItem value="all">ทุกรูปแบบ</SelectItem>
              {forms.map(([k, n]) => (
                <SelectItem key={k} value={k}>
                  {k} <span className="num text-xs text-muted-foreground">({num(n)})</span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={sort} onValueChange={setSort}>
            <SelectTrigger className="h-9 w-[210px]" aria-label="เรียงลำดับ">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="status">เรียง: ความเร่งด่วน</SelectItem>
              <SelectItem value="name">เรียง: ชื่อยา</SelectItem>
              <SelectItem value="qty">เรียง: คงเหลือน้อย</SelectItem>
              <SelectItem value="value">เรียง: มูลค่าสูง</SelectItem>
              <SelectItem value="expiry">เรียง: หมดอายุก่อน</SelectItem>
            </SelectContent>
          </Select>
          {activeFilters > 0 && (
            <Button variant="ghost" className="h-9 text-muted-foreground" onClick={clearFilters}>
              <FilterX /> ล้างตัวกรอง ({activeFilters})
            </Button>
          )}
          <ToggleGroup type="single" value={view} onValueChange={(v) => v && setView(v as "grid" | "table")} variant="outline" size="sm" className="ml-auto">
            <ToggleGroupItem value="grid" aria-label="การ์ด">
              <LayoutGrid />
            </ToggleGroupItem>
            <ToggleGroupItem value="table" aria-label="ตาราง">
              <Table2 />
            </ToggleGroupItem>
          </ToggleGroup>
          <div className="w-full">
            <div className="relative w-full sm:w-120">
              <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหายา รหัส บาร์โค้ด ตำแหน่ง…" className="h-9 border-none bg-muted/60 pl-9 shadow-none" />
            </div>
          </div>
        </div>

        {list.length === 0 ? (
          <EmptyState icon={PackageSearch} title="ไม่พบรายการ" description="ไม่มีรายการยาที่ตรงกับตัวกรองนี้" />
        ) : view === "grid" ? (
          <div className="grid grid-cols-1 gap-4 bg-muted/30 p-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
            {gridPg.rows.map((r) => {
              const d = r.daysToExpiry
              return (
                <div key={r.drug.id} className="group flex flex-col rounded-2xl bg-card p-2.5 shadow-sm ring-1 ring-slate-900/[0.07] transition hover:-translate-y-0.5 hover:shadow-lg">
                  <Link href={`/drugs/${r.drug.id}`} className="relative block">
                    <DrugImage drug={r.drug} className="aspect-[4/3] w-full" />
                    <div className="absolute top-2 left-2">
                      <StockStatusPill status={r.status} />
                    </div>
                    {r.item?.location && (
                      <span className="absolute right-2 bottom-2 inline-flex items-center gap-1 rounded-md bg-white/90 px-1.5 py-0.5 font-mono text-[11px] text-slate-700 ring-1 ring-slate-200">
                        <MapPin className="size-3" />
                        {r.item.location}
                      </span>
                    )}
                  </Link>
                  <div className="flex flex-1 flex-col px-1.5 pt-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-mono text-[11px] text-muted-foreground">{r.drug.code}</div>
                      <div className="text-[11px] text-muted-foreground">{r.drug.form}</div>
                    </div>
                    <Link href={`/drugs/${r.drug.id}`} className="mt-0.5 line-clamp-1 text-[15px] font-semibold tracking-tight hover:text-primary">
                      {drugName(r.drug)}
                    </Link>
                    <div className="line-clamp-1 text-xs text-muted-foreground">{drugSub(r.drug) || "\u00a0"}</div>
                    <div className="mt-3 divide-y rounded-xl text-xs ring-1 ring-slate-900/[0.07]">
                      <div className="px-3 py-2">
                        <div className="mb-1.5 flex items-baseline justify-between gap-2">
                          <span className="text-muted-foreground">คงเหลือ</span>
                          <span className="num text-right font-semibold">
                            {num(r.qty)} <span className="font-normal text-muted-foreground">{r.drug.unit}</span>
                            <QtyHint qty={r.qty} drug={r.drug} />
                          </span>
                        </div>
                        <MeterBar value={r.qty} max={Math.max(r.max, r.qty)} marker={r.min} barClassName={STOCK_STATUS[r.status].bar} />
                        <div className="num mt-1 text-[11px] text-muted-foreground">
                          min {num(r.min)} · max {num(r.max)}
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-2 px-3 py-2">
                        <span className="text-muted-foreground">หมดอายุใกล้สุด</span>
                        {r.nextExpiry ? (
                          <span className="text-right">
                            {dateShort(r.nextExpiry)} <span className={cn("text-[11px]", expiryCls(d!))}>({d! < 0 ? "หมดอายุแล้ว" : `อีก ${num(d!)} วัน`})</span>
                          </span>
                        ) : (
                          <span className="text-muted-foreground">-</span>
                        )}
                      </div>
                      <div className="flex items-center justify-between gap-2 px-3 py-2">
                        <span className="text-muted-foreground">มูลค่า · {num(r.lots.length)} ล็อต</span>
                        <span className="num font-semibold">{baht(r.value)}</span>
                      </div>
                    </div>
                    <div className="mt-2.5 flex items-center gap-1.5">
                      <Button variant="secondary" className="h-9 flex-1" asChild>
                        <Link href={`/drugs/${r.drug.id}`}>ดูรายละเอียด</Link>
                      </Button>
                      {rowActions(r, "size-9")}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40 text-xs">
                <TableHead className="pl-4">รายการยา</TableHead>
                <TableHead>ตำแหน่ง</TableHead>
                <TableHead className="w-[200px]">คงเหลือ / จุดสั่งซื้อ</TableHead>
                <TableHead className="text-right">ล็อต</TableHead>
                <TableHead>หมดอายุใกล้สุด</TableHead>
                <TableHead className="text-right">มูลค่า</TableHead>
                <TableHead>สถานะ</TableHead>
                <TableHead className="w-12 pr-4" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {pg.rows.map((r) => {
                const d = r.daysToExpiry
                return (
                  <TableRow key={r.drug.id} className="group">
                    <TableCell className="pl-4">
                      <Link href={`/drugs/${r.drug.id}`} className="flex items-center gap-3">
                        <DrugImage drug={r.drug} variant="thumb" className="size-10" />
                        <div className="min-w-0 max-w-[22rem] leading-tight">
                          <div className="truncate font-medium group-hover:text-primary" title={drugName(r.drug)}>
                            {drugName(r.drug)}
                          </div>
                          <div
                            className="truncate text-[11px] text-muted-foreground"
                            title={[r.drug.code, drugSub(r.drug)].filter(Boolean).join(" · ")}
                          >
                            <span className="font-mono">{r.drug.code}</span>
                            {drugSub(r.drug) && <> · {drugSub(r.drug)}</>}
                          </div>
                        </div>
                      </Link>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {r.item?.location ? (
                        <span className="inline-flex items-center gap-1 rounded-md bg-muted px-1.5 py-0.5 font-mono text-[11px] text-foreground">
                          <MapPin className="size-3" />
                          {r.item.location}
                        </span>
                      ) : (
                        "-"
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="mb-1.5 flex items-baseline justify-between gap-2 text-xs">
                        <span className="num text-sm font-semibold">
                          {num(r.qty)} <span className="text-[11px] font-normal text-muted-foreground">{r.drug.unit}</span>
                          <QtyHint qty={r.qty} drug={r.drug} />
                        </span>
                        <span className="num text-[11px] text-muted-foreground">
                          min {num(r.min)} · max {num(r.max)}
                        </span>
                      </div>
                      <MeterBar value={r.qty} max={Math.max(r.max, r.qty)} marker={r.min} barClassName={STOCK_STATUS[r.status].bar} />
                    </TableCell>
                    <TableCell className="num text-right text-xs">{r.lots.length}</TableCell>
                    <TableCell className="text-xs">
                      {r.nextExpiry ? (
                        <div className="leading-tight">
                          <div>{dateShort(r.nextExpiry)}</div>
                          <div className={cn("text-[11px]", expiryCls(d!))}>
                            {d! < 0 ? "หมดอายุแล้ว" : `อีก ${num(d!)} วัน`}
                          </div>
                        </div>
                      ) : (
                        <span className="text-muted-foreground">-</span>
                      )}
                    </TableCell>
                    <TableCell className="num text-right text-xs">{baht(r.value)}</TableCell>
                    <TableCell>
                      <StockStatusPill status={r.status} />
                    </TableCell>
                    <TableCell className="pr-4 text-right">
                      <div className="flex items-center justify-end gap-1">
                        {rowActions(r, "size-8")}
                      </div>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        )}
        {view === "grid" ? <TablePagination pagination={gridPg} sizeOptions={[12, 24, 48, 96]} /> : <TablePagination pagination={pg} />}
        <div className="flex items-center justify-between border-t px-4 py-2.5 text-xs text-muted-foreground">
          <span>
            ตรงตัวกรอง {num(list.length)} จาก {num(rows.length)} รายการ
          </span>
          <span className="flex items-center gap-1">
            <CircleDollarSign className="size-3.5" /> มูลค่ารวมตามตัวกรอง {baht2(list.reduce((s, r) => s + r.value, 0))}
          </span>
        </div>
      </div>

      {receiving !== false && <ReceiveDialog key={receiving ?? "new"} branchId={b.id} initialDrugId={receiving} onClose={() => setReceiving(false)} />}
      {adjusting && <AdjustDialog key={adjusting.drug.id} row={adjusting} onClose={() => setAdjusting(null)} />}
      {setting && <SettingDialog key={setting.drug.id} row={setting} branchId={b.id} onClose={() => setSetting(null)} />}
      {editingDrug && <DrugFormDialog key={editingDrug.id} open onOpenChange={(o) => !o && setEditingDrug(null)} drug={editingDrug} />}
    </div>
  )
}

// ---------------------------------------------------------------------------

function genLot() {
  const d = new Date()
  return `L${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, "0")}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`
}

function ReceiveDialog({ branchId, initialDrugId, onClose }: { branchId: string; initialDrugId: string | null; onClose: () => void }) {
  const db = useDatabase()
  const commit = useDB((s) => s.commit)
  const { pharmacy, user } = useCurrent()
  const drugs = db.drugs.filter((d) => d.pharmacyId === pharmacy?.id && d.active).sort((a, b) => drugName(a).localeCompare(drugName(b), "th"))
  const [drugId, setDrugId] = useState<string | null>(initialDrugId)
  const drug = drugs.find((d) => d.id === drugId)
  const [lotNo, setLotNo] = useState(genLot)
  const [expiry, setExpiry] = useState(addDaysIso(540))
  const [qty, setQty] = useState("")
  const [cost, setCost] = useState(drug?.price != null ? String(drug.price) : "")
  const [note, setNote] = useState("")
  const n = Number(qty)
  const c = Number(cost)
  const expDays = daysUntil(expiry)
  const valid = !!drug && n > 0 && Number.isFinite(n) && c >= 0 && lotNo.trim() && expiry && expDays > 0

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>รับยาเข้าคลัง</DialogTitle>
          <DialogDescription>บันทึกการรับยาจากผู้จำหน่ายเข้าคลังกลาง แยกตามเลขล็อตและวันหมดอายุ</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <div className="grid gap-1.5">
            <Label>รายการยา</Label>
            <DrugPickerDialog
              single
              drugs={drugs}
              value={drugId}
              onAdd={(id) => {
                setDrugId(id)
                const d = drugs.find((x) => x.id === id)
                if (d) setCost(d.price != null ? String(d.price) : "")
              }}
            />
          </div>
          <div className="grid grid-cols-2 items-start gap-3 md:grid-cols-4">
            <div className="grid gap-1.5">
              <Label htmlFor="lot">เลขล็อต (Lot No.)</Label>
              <Input id="lot" value={lotNo} onChange={(e) => setLotNo(e.target.value.toUpperCase())} className="font-mono" />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="exp">วันหมดอายุ</Label>
              <Input id="exp" type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} />
              {expiry && expDays <= 0 && <span className="text-xs text-rose-600">วันหมดอายุต้องเป็นวันในอนาคต</span>}
              {expiry && expDays > 0 && expDays <= 180 && <span className="text-xs text-amber-600">อายุคงเหลือสั้น ({expDays} วัน)</span>}
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="qty">จำนวนที่รับ {drug && <span className="text-muted-foreground">({drug.unit})</span>}</Label>
              <Input id="qty" type="number" min={1} inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} />
              {drug?.packSize && <span className="text-xs text-muted-foreground">ขนาดบรรจุ {drug.packSize}</span>}
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="cost">มูลค่า/หน่วย (บาท)</Label>
              <Input id="cost" type="number" min={0} step="0.01" value={cost} onChange={(e) => setCost(e.target.value)} />
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="note">หมายเหตุ / เลขที่ใบส่งของ</Label>
            <Input id="note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="เช่น PO-2569-0123" />
          </div>
          {drug && n > 0 && (
            <div className="flex items-center justify-between rounded-xl bg-primary/5 px-4 py-3 text-sm ring-1 ring-primary/10">
              <span className="text-muted-foreground">มูลค่ารับเข้า</span>
              <span className="num text-base font-semibold">{baht2(n * c)}</span>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            ยกเลิก
          </Button>
          <Button
            disabled={!valid}
            onClick={() => {
              if (!drug) return
              commit((d) => receiveStock(d, { branchId, drugId: drug.id, lotNo: lotNo.trim(), expiryDate: expiry, qty: Math.round(n), cost: c, note: note || "รับจากผู้จำหน่าย" }, user.id))
              toast.success(`รับ ${drugName(drug)} ${num(n)} ${drug.unit} เข้าคลังแล้ว`)
              onClose()
            }}
          >
            <ArrowDownToLine /> บันทึกรับยา
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

const ADJUST_MODES = [
  { v: "minus", label: "ปรับลด", hint: "นับได้น้อยกว่า", icon: Minus, reasons: ["นับสต็อกประจำเดือน", "ยาสูญหาย", "บันทึกผิดพลาด"] },
  { v: "plus", label: "ปรับเพิ่ม", hint: "นับได้มากกว่า", icon: Plus, reasons: ["นับสต็อกประจำเดือน", "พบยาเพิ่ม", "บันทึกผิดพลาด"] },
  { v: "dispose", label: "ตัดจำหน่าย", hint: "หมดอายุ / ชำรุด", icon: Trash, reasons: ["ยาหมดอายุ ส่งทำลาย", "ยาชำรุด / เสื่อมสภาพ", "บรรจุภัณฑ์เสียหาย"] },
] as const
type AdjustMode = (typeof ADJUST_MODES)[number]["v"]

function expiryTone(d: number) {
  if (d < 0) return { text: "หมดอายุแล้ว", cls: "bg-rose-50 text-rose-700 ring-rose-200" }
  if (d <= 90) return { text: `อีก ${num(d)} วัน`, cls: "bg-amber-50 text-amber-700 ring-amber-200" }
  return { text: `อีก ${num(d)} วัน`, cls: "bg-muted text-muted-foreground ring-border" }
}

function AdjustDialog({ row, onClose }: { row: StockRow; onClose: () => void }) {
  const commit = useDB((s) => s.commit)
  const { user } = useCurrent()
  const unit = row.drug.unit
  const [lotId, setLotId] = useState(row.lots[0]?.id ?? "")
  const first = row.lots[0]
  const [mode, setMode] = useState<AdjustMode>(first?.expiryDate && daysUntil(first.expiryDate) < 0 ? "dispose" : "minus")
  const [qty, setQty] = useState("")
  const [note, setNote] = useState("")
  const lot = row.lots.find((l) => l.id === lotId)
  const n = Math.round(Number(qty))
  const hasQty = Number.isFinite(n) && n > 0
  const tooMuch = mode !== "plus" && !!lot && n > lot.qty
  const valid = !!lot && hasQty && !tooMuch && note.trim().length > 0
  const after = lot ? lot.qty + (mode === "plus" ? n : -n) : 0
  const isDispose = mode === "dispose"
  const current = ADJUST_MODES.find((m) => m.v === mode)!
  const single = row.lots.length === 1

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="gap-5 sm:max-w-xl">
        <DialogHeader className="flex-row items-center gap-3 pr-8">
          <DrugImage drug={row.drug} variant="thumb" className="size-11 shrink-0" />
          <div className="grid min-w-0 gap-1">
            <DialogTitle>ปรับยอด / ตัดจำหน่าย</DialogTitle>
            <DialogDescription className="truncate">
              {drugName(row.drug)}
            </DialogDescription>
          </div>
          <div className="ml-auto shrink-0 text-right">
            <div className="text-[11px] text-muted-foreground">คงเหลือรวม</div>
            <div className="num text-base font-semibold leading-tight">
              {num(row.qty)} <span className="text-xs font-normal text-muted-foreground">{unit}</span>
            </div>
          </div>
        </DialogHeader>

        {/* Lot */}
        <section className="grid gap-2">
          <div className="flex items-baseline justify-between">
            <Label>{single ? "ล็อต" : "เลือกล็อต"}</Label>
            <span className="text-xs text-muted-foreground">{num(row.lots.length)} ล็อต</span>
          </div>
          <div className={cn("grid gap-1.5", !single && "max-h-[11.25rem] overflow-y-auto p-0.5 -m-0.5")}>
            {row.lots.map((l) => {
              const tone = l.expiryDate ? expiryTone(daysUntil(l.expiryDate)) : null
              const active = lotId === l.id
              return (
                <button
                  key={l.id}
                  type="button"
                  disabled={single}
                  onClick={() => setLotId(l.id)}
                  className={cn(
                    "grid grid-cols-[auto_1fr_auto] items-center gap-3 rounded-xl px-3 py-2.5 text-left ring-1 transition disabled:cursor-default",
                    single ? "bg-muted/40 ring-border" : active ? "bg-primary/5 ring-primary" : "ring-border hover:bg-muted/50"
                  )}
                >
                  <span
                    className={cn(
                      "grid size-5 place-items-center rounded-full ring-1 transition",
                      single || active ? "bg-primary text-primary-foreground ring-primary" : "ring-border"
                    )}
                  >
                    {(single || active) && <Check className="size-3" strokeWidth={3} />}
                  </span>
                  <span className="grid min-w-0 gap-0.5">
                    <span className="truncate font-mono text-sm font-medium">{l.lotNo}</span>
                    <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                      <CalendarClock className="size-3" />
                      {l.expiryDate ? `หมดอายุ ${dateShort(l.expiryDate)}` : "ไม่มีข้อมูลวันหมดอายุ"}
                      {tone && <span className={cn("rounded-full px-1.5 py-px text-[10px] font-medium ring-1", tone.cls)}>{tone.text}</span>}
                    </span>
                  </span>
                  <span className="text-right">
                    <span className="num block text-base font-semibold leading-tight">{num(l.qty)}</span>
                    <span className="text-[11px] text-muted-foreground">{unit}</span>
                  </span>
                </button>
              )
            })}
          </div>
        </section>

        {/* Mode */}
        <section className="grid gap-2">
          <Label>ประเภทรายการ</Label>
          <div role="radiogroup" className="grid grid-cols-3 gap-2">
            {ADJUST_MODES.map((o) => {
              const active = mode === o.v
              const danger = o.v === "dispose"
              const Icon = o.icon
              return (
                <button
                  key={o.v}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => {
                    setMode(o.v)
                    if (ADJUST_MODES.some((m) => (m.reasons as readonly string[]).includes(note))) setNote("")
                  }}
                  className={cn(
                    "flex flex-col items-center gap-1.5 rounded-xl px-2 py-3 text-center ring-1 transition",
                    active ? (danger ? "bg-rose-50 ring-rose-400" : "bg-primary/5 ring-primary") : "ring-border hover:bg-muted/50"
                  )}
                >
                  <span
                    className={cn(
                      "grid size-8 place-items-center rounded-full transition",
                      active ? (danger ? "bg-rose-500 text-white" : "bg-primary text-primary-foreground") : danger ? "bg-rose-50 text-rose-500" : "bg-muted text-muted-foreground"
                    )}
                  >
                    <Icon className="size-4" />
                  </span>
                  <span className={cn("whitespace-nowrap text-sm font-medium", active && danger && "text-rose-700")}>{o.label}</span>
                  <span className="whitespace-nowrap text-[11px] text-muted-foreground">{o.hint}</span>
                </button>
              )
            })}
          </div>
        </section>

        {/* Quantity + preview */}
        <section className="grid gap-3 sm:grid-cols-2">
          <div className="grid content-start gap-2">
            <Label htmlFor="aq">จำนวน</Label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Input
                  id="aq"
                  type="number"
                  min={1}
                  inputMode="numeric"
                  value={qty}
                  onChange={(e) => setQty(e.target.value)}
                  placeholder="0"
                  aria-invalid={tooMuch || undefined}
                  className="num pr-12"
                />
                <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs text-muted-foreground">{unit}</span>
              </div>
              {mode !== "plus" && lot && (
                <Button type="button" variant="outline" onClick={() => setQty(String(lot.qty))}>
                  ทั้งล็อต
                </Button>
              )}
            </div>
            {tooMuch && <span className="text-xs text-rose-600">เกินจำนวนคงเหลือในล็อต ({num(lot.qty)} {unit})</span>}
          </div>
          <div className="grid content-start gap-2">
            <Label className="text-muted-foreground">คงเหลือในล็อตหลังบันทึก</Label>
            <div
              className={cn(
                "flex h-9 items-center justify-between rounded-lg px-3 ring-1",
                !hasQty || tooMuch ? "bg-muted/40 ring-border" : isDispose ? "bg-rose-50 ring-rose-200" : "bg-primary/5 ring-primary/20"
              )}
            >
              <span className="num text-muted-foreground">{num(lot?.qty ?? 0)}</span>
              <ArrowRight className="size-3.5 text-muted-foreground" />
              <span className={cn("num font-semibold", hasQty && !tooMuch ? (isDispose ? "text-rose-700" : "text-foreground") : "text-muted-foreground")}>
                {hasQty && !tooMuch ? num(after) : "—"}
                <span className="ml-1 text-xs font-normal text-muted-foreground">{unit}</span>
              </span>
            </div>
          </div>
        </section>

        {/* Reason */}
        <section className="grid gap-2">
          <Label htmlFor="an">
            เหตุผล <span className="text-rose-500">*</span>
          </Label>
          <div className="flex flex-wrap gap-1.5">
            {current.reasons.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setNote(r)}
                className={cn(
                  "rounded-full px-2.5 py-1 text-xs ring-1 transition",
                  note === r ? (isDispose ? "bg-rose-50 text-rose-700 ring-rose-300" : "bg-primary/10 text-primary ring-primary/40") : "text-muted-foreground ring-border hover:bg-muted/60"
                )}
              >
                {r}
              </button>
            ))}
          </div>
          <Textarea id="an" value={note} onChange={(e) => setNote(e.target.value)} rows={2} className="min-h-16 resize-none" placeholder="หรือระบุเหตุผลเพิ่มเติม" />
        </section>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            ยกเลิก
          </Button>
          <Button
            variant={isDispose ? "destructive" : "default"}
            disabled={!valid}
            onClick={() => {
              if (!lot) return
              commit((d) => adjustLot(d, { lotId: lot.id, delta: mode === "plus" ? n : -n, type: isDispose ? "dispose" : "adjust", note: note.trim() }, user.id))
              toast.success(isDispose ? `ตัดจำหน่าย ${num(n)} ${unit} แล้ว` : "ปรับยอดเรียบร้อย")
              onClose()
            }}
          >
            {isDispose ? <Trash /> : <Check />}
            {isDispose ? "ยืนยันตัดจำหน่าย" : "บันทึกปรับยอด"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function SettingDialog({ row, branchId, onClose }: { row: StockRow; branchId: string; onClose: () => void }) {
  const commit = useDB((s) => s.commit)
  const [min, setMin] = useState(String(row.min))
  const [max, setMax] = useState(String(row.max))
  const [loc, setLoc] = useState(row.item?.location ?? "")
  const mn = Math.round(Number(min))
  const mx = Math.round(Number(max))
  const valid = mn >= 0 && mx > 0 && mx >= mn
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>ตั้งค่าระดับสต็อก</DialogTitle>
          <DialogDescription>
            {drugName(row.drug)} · ใช้คำนวณสถานะและแจ้งเตือนยาใกล้หมด
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <div className="grid gap-1.5">
            <Label htmlFor="mn">จุดสั่งซื้อ (min)</Label>
            <Input id="mn" type="number" min={0} value={min} onChange={(e) => setMin(e.target.value)} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="mx">สต็อกสูงสุด (max)</Label>
            <Input id="mx" type="number" min={1} value={max} onChange={(e) => setMax(e.target.value)} />
          </div>
          <div className="col-span-2 grid gap-1.5 sm:col-span-1">
            <Label htmlFor="loc">ตำแหน่งจัดเก็บ</Label>
            <Input id="loc" value={loc} onChange={(e) => setLoc(e.target.value.toUpperCase())} placeholder="เช่น A-01-03" className="font-mono" />
          </div>
          {!valid && <p className="col-span-2 text-xs text-rose-600 sm:col-span-3">สต็อกสูงสุดต้องมากกว่าหรือเท่ากับจุดสั่งซื้อ</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            ยกเลิก
          </Button>
          <Button
            disabled={!valid}
            onClick={() => {
              commit((d) => setBranchItem(d, branchId, row.drug.id, { min: mn, max: mx, location: loc.trim() }))
              toast.success("บันทึกการตั้งค่าแล้ว")
              onClose()
            }}
          >
            บันทึก
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
