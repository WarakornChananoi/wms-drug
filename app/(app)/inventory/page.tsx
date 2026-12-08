"use client"

import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { useMemo, useState } from "react"
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowRight,
  Boxes,
  CalendarClock,
  Check,
  CircleDollarSign,
  FilterX,
  MapPin,
  Minus,
  MoreHorizontal,
  PackageOpen,
  PackageSearch,
  Plus,
  Search,
  SlidersHorizontal,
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { TablePagination } from "@/components/app/table-pagination"
import { usePagination } from "@/hooks/use-pagination"
import { Tabs, TabsBadge, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { BranchTypeBadge, EmptyState, Forbidden, MeterBar, PageHeader, StatCard, StockStatusPill } from "@/components/app/bits"
import { DrugImage } from "@/components/drug/drug-image"
import { DrugPickerDialog } from "@/components/drug/drug-picker-dialog"
import { StockImportDialog } from "@/components/import/stock-import-dialog"
import { useBranchParam } from "@/hooks/use-branch-param"
import { useCurrent } from "@/hooks/use-current"
import { adjustLot, receiveStock, setBranchItem } from "@/lib/actions"
import { CATEGORIES, FORMS, STOCK_STATUS, STORAGE } from "@/lib/constants"
import { addDaysIso, baht, baht2, dateShort, num } from "@/lib/format"
import { branchStock, daysUntil, type StockRow } from "@/lib/selectors"
import { useDatabase, useDB } from "@/lib/store"
import { cn } from "@/lib/utils"
import { AddToCartButton } from "@/components/cart/add-to-cart-button"

type Filter = "all" | "low" | "out" | "expiring" | "over"
const SEVERITY = { out: 0, critical: 1, low: 2, over: 3, healthy: 4 } as const

export default function InventoryPage() {
  const { can, branch } = useCurrent()
  if (!can("inventory.view")) return <Forbidden />
  if (!branch) return <Forbidden message="ยังไม่ได้เลือกสาขา" />
  return <Inventory key={branch.id} />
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
  const [cat, setCat] = useState("all")
  const [form, setForm] = useState("all")
  const [storage, setStorage] = useState("all")
  const [flag, setFlag] = useState("all")
  const [sort, setSort] = useState("status")
  const [receiving, setReceiving] = useState<string | null | false>(params.get("action") === "receive" && isMain && can("inventory.receive") ? null : false)
  const [adjusting, setAdjusting] = useState<StockRow | null>(null)
  const [setting, setSetting] = useState<StockRow | null>(null)
  const [importing, setImporting] = useState(false)

  const rows = useMemo(() => branchStock(db, b.id), [db, b.id])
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
    (s, r) => s + r.lots.filter((l) => daysUntil(l.expiryDate) <= warn).reduce((a, l) => a + l.qty * l.cost, 0),
    0
  )

  const list = rows
    .filter((r) => {
      if (filter === "low" && !(r.status === "low" || r.status === "critical")) return false
      if (filter === "out" && r.status !== "out") return false
      if (filter === "over" && r.status !== "over") return false
      if (filter === "expiring" && !isExpiring(r)) return false
      if (cat !== "all" && r.drug.category !== cat) return false
      if (form !== "all" && r.drug.form !== form) return false
      if (storage !== "all" && r.drug.storage !== storage) return false
      if (flag === "highAlert" && !r.drug.highAlert) return false
      if (flag === "controlled" && !r.drug.controlled) return false
      if (flag === "normal" && (r.drug.highAlert || r.drug.controlled)) return false
      const s = q.trim().toLowerCase()
      if (s && !`${r.drug.code} ${r.drug.genericName} ${r.drug.thaiName} ${r.drug.barcode} ${r.item?.location ?? ""}`.toLowerCase().includes(s)) return false
      return true
    })
    .sort((a, b2) => {
      switch (sort) {
        case "name":
          return a.drug.genericName.localeCompare(b2.drug.genericName)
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
  const pg = usePagination(list, { resetKey: `${b.id}|${filter}|${cat}|${form}|${storage}|${flag}|${q}|${sort}` })
  const activeFilters = [cat, form, storage, flag].filter((v) => v !== "all").length + (q.trim() ? 1 : 0)
  const clearFilters = () => {
    setQ("")
    setCat("all")
    setForm("all")
    setStorage("all")
    setFlag("all")
  }

  const canReceive = isMain && can("inventory.receive")
  const canAdjust = can("inventory.adjust")
  const canReq = !isMain && can("requisition.create")
  const canImport = canReceive || canAdjust || (!isMain && can("inventory.update"))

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
        description={isMain ? "คลังกลาง: รับยาจากผู้จำหน่าย จัดสรรให้สาขา และควบคุมล็อต/วันหมดอายุ" : "สต็อกของสาขา: ตรวจระดับคงเหลือและเบิกยาจากคลังกลาง"}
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
            {canImport && (
              <Button variant="outline" className="h-9" onClick={() => setImporting(true)}>
                <Upload /> นำเข้า CSV / Excel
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
              <TabsTrigger value="all">ทั้งหมด <TabsBadge>{counts.all}</TabsBadge></TabsTrigger>
              <TabsTrigger value="low">ใกล้หมด <TabsBadge tone="amber" muted={counts.low === 0}>{counts.low}</TabsBadge></TabsTrigger>
              <TabsTrigger value="out">หมด <TabsBadge tone="rose" muted={counts.out === 0}>{counts.out}</TabsBadge></TabsTrigger>
              <TabsTrigger value="expiring">ใกล้หมดอายุ <TabsBadge tone="violet" muted={counts.expiring === 0}>{counts.expiring}</TabsBadge></TabsTrigger>
              <TabsTrigger value="over">เกินสต็อก <TabsBadge tone="sky" muted={counts.over === 0}>{counts.over}</TabsBadge></TabsTrigger>
            </TabsList>
          </Tabs>
          <Select value={cat} onValueChange={setCat}>
            <SelectTrigger className="h-9 w-[250px]" aria-label="หมวดยา">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">ทุกหมวดยา</SelectItem>
              {Object.entries(CATEGORIES).map(([k, c]) => (
                <SelectItem key={k} value={k}>
                  <span className="size-2 rounded-full" style={{ background: c.color }} />
                  {c.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={form} onValueChange={setForm}>
            <SelectTrigger className="h-9 w-[150px]" aria-label="รูปแบบยา">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">ทุกรูปแบบ</SelectItem>
              {Object.entries(FORMS).map(([k, c]) => (
                <SelectItem key={k} value={k}>
                  {c.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={storage} onValueChange={setStorage}>
            <SelectTrigger className="h-9 w-[170px]" aria-label="การจัดเก็บ">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">ทุกการจัดเก็บ</SelectItem>
              {Object.entries(STORAGE).map(([k, c]) => (
                <SelectItem key={k} value={k}>
                  {c.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={flag} onValueChange={setFlag}>
            <SelectTrigger className="h-9 w-[170px]" aria-label="ประเภทยา">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">ทุกประเภทยา</SelectItem>
              <SelectItem value="highAlert">High Alert Drug</SelectItem>
              <SelectItem value="controlled">ยาควบคุม</SelectItem>
              <SelectItem value="normal">ยาทั่วไป</SelectItem>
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
          <div className="w-full">
            <div className="relative w-full sm:w-120">
              <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหายา รหัส บาร์โค้ด ตำแหน่ง…" className="h-9 border-none bg-muted/60 pl-9 shadow-none" />
            </div>
          </div>
        </div>

        {list.length === 0 ? (
          <EmptyState icon={PackageSearch} title="ไม่พบรายการ" description="ไม่มีรายการยาที่ตรงกับตัวกรองนี้" />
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
                        <div className="min-w-0 leading-tight">
                          <div className="truncate font-medium group-hover:text-primary">
                            {r.drug.genericName} <span className="text-muted-foreground">{r.drug.strength}</span>
                          </div>
                          <div className="truncate text-[11px] text-muted-foreground">
                            <span className="font-mono">{r.drug.code}</span> · {CATEGORIES[r.drug.category].label}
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
                          <div className={cn("text-[11px]", d! < 0 ? "font-medium text-rose-600" : d! <= db.settings.expiryCriticalDays ? "text-rose-600" : d! <= warn ? "text-amber-600" : "text-muted-foreground")}>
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
                        <AddToCartButton drug={r.drug} iconOnly variant="ghost" className="size-8" />
                        {canReq && (r.status === "low" || r.status === "critical" || r.status === "out") && (
                          <Button size="sm" variant="secondary" className="h-8" asChild>
                            <Link href={`/requisitions/new?add=${r.drug.id}`}>เบิก</Link>
                          </Button>
                        )}
                        {(canReceive || canAdjust) && (
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon" className="size-8" aria-label={`จัดการ ${r.drug.genericName}`}>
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
                            </DropdownMenuContent>
                          </DropdownMenu>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        )}
        <TablePagination pagination={pg} />
        <div className="flex items-center justify-between border-t px-4 py-2.5 text-xs text-muted-foreground">
          <span>
            ตรงตัวกรอง {num(list.length)} จาก {num(rows.length)} รายการ
          </span>
          <span className="flex items-center gap-1">
            <CircleDollarSign className="size-3.5" /> มูลค่ารวมตามตัวกรอง {baht2(list.reduce((s, r) => s + r.value, 0))}
          </span>
        </div>
      </div>

      {importing && <StockImportDialog open onOpenChange={setImporting} />}
      {receiving !== false && <ReceiveDialog key={receiving ?? "new"} branchId={b.id} initialDrugId={receiving} onClose={() => setReceiving(false)} />}
      {adjusting && <AdjustDialog key={adjusting.drug.id} row={adjusting} onClose={() => setAdjusting(null)} />}
      {setting && <SettingDialog key={setting.drug.id} row={setting} branchId={b.id} onClose={() => setSetting(null)} />}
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
  const drugs = db.drugs.filter((d) => d.pharmacyId === pharmacy?.id && d.active).sort((a, b) => a.genericName.localeCompare(b.genericName))
  const [drugId, setDrugId] = useState<string | null>(initialDrugId)
  const drug = drugs.find((d) => d.id === drugId)
  const [lotNo, setLotNo] = useState(genLot)
  const [expiry, setExpiry] = useState(addDaysIso(540))
  const [qty, setQty] = useState("")
  const [cost, setCost] = useState(drug ? String(drug.cost) : "")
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
                if (d) setCost(String(d.cost))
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
              {drug && n > 0 && drug.packSize > 1 && (
                <span className="text-xs text-muted-foreground">
                  ≈ {(n / drug.packSize).toFixed(1)} {drug.packUnit}
                </span>
              )}
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="cost">ต้นทุน/หน่วย (บาท)</Label>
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
              toast.success(`รับ ${drug.genericName} ${num(n)} ${drug.unit} เข้าคลังแล้ว`)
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
  const [mode, setMode] = useState<AdjustMode>(row.lots[0] && daysUntil(row.lots[0].expiryDate) < 0 ? "dispose" : "minus")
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
              {row.drug.genericName} {row.drug.strength}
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
              const d = daysUntil(l.expiryDate)
              const tone = expiryTone(d)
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
                      หมดอายุ {dateShort(l.expiryDate)}
                      <span className={cn("rounded-full px-1.5 py-px text-[10px] font-medium ring-1", tone.cls)}>{tone.text}</span>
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
            {row.drug.genericName} {row.drug.strength} · ใช้คำนวณสถานะและแจ้งเตือนยาใกล้หมด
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
