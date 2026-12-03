"use client"

import Link from "next/link"
import { useMemo, useState } from "react"
import { FilterX, LayoutGrid, MoreHorizontal, Pencil, Pill as PillIcon, Plus, Search, ShieldAlert, Snowflake, Table2, Trash2, Upload } from "lucide-react"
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
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { TablePagination } from "@/components/app/table-pagination"
import { usePagination } from "@/hooks/use-pagination"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { EmptyState, Forbidden, PageHeader, Pill, StockStatusPill } from "@/components/app/bits"
import { AddToCartButton } from "@/components/cart/add-to-cart-button"
import { DrugFormDialog } from "@/components/drug/drug-form-dialog"
import { DrugImage } from "@/components/drug/drug-image"
import { DrugImportDialog } from "@/components/import/drug-import-dialog"
import { useCurrent } from "@/hooks/use-current"
import { deleteDrug } from "@/lib/actions"
import { CATEGORIES, FORMS, STORAGE, type StockStatus } from "@/lib/constants"
import { baht2, num } from "@/lib/format"
import { branchStock, mainBranchOf, pharmacyBranches } from "@/lib/selectors"
import { useDatabase, useDB } from "@/lib/store"
import type { Drug } from "@/lib/types"

export default function DrugsPage() {
  const { can } = useCurrent()
  if (!can("drug.view")) return <Forbidden />
  return <Drugs />
}

function Drugs() {
  const db = useDatabase()
  const commit = useDB((s) => s.commit)
  const { pharmacy, branch, can, isMain, multiBranch } = useCurrent()
  // a sub branch sees its own stock and the main warehouse's, not its sibling branches'
  const seeAll = isMain || multiBranch
  const [q, setQ] = useState("")
  const [cat, setCat] = useState("all")
  const [form, setForm] = useState("all")
  const [status, setStatus] = useState("all")
  const [storage, setStorage] = useState("all")
  const [flag, setFlag] = useState("all")
  const [sort, setSort] = useState("code")
  const [view, setView] = useState<"grid" | "table">("grid")
  const [editing, setEditing] = useState<Drug | null | undefined>(undefined)
  const [deleting, setDeleting] = useState<Drug | null>(null)
  const [importing, setImporting] = useState(false)

  const stock = useMemo(() => new Map(branch ? branchStock(db, branch.id).map((r) => [r.drug.id, r]) : []), [db, branch])
  const network = useMemo(() => {
    const ids = new Set(pharmacyBranches(db, pharmacy?.id).map((b) => b.id))
    const m = new Map<string, number>()
    for (const l of db.lots) if (ids.has(l.branchId)) m.set(l.drugId, (m.get(l.drugId) ?? 0) + l.qty)
    return m
  }, [db, pharmacy?.id])
  const mainStock = useMemo(() => {
    const main = mainBranchOf(db, pharmacy?.id)
    const m = new Map<string, number>()
    if (main) for (const l of db.lots) if (l.branchId === main.id) m.set(l.drugId, (m.get(l.drugId) ?? 0) + l.qty)
    return m
  }, [db, pharmacy?.id])
  const wide = seeAll ? network : mainStock
  const wideLabel = seeAll ? "ทั้งเครือข่าย" : "คลังกลาง"

  const drugs = db.drugs
    .filter((d) => d.pharmacyId === pharmacy?.id && d.active)
    .filter((d) => {
      const s = q.trim().toLowerCase()
      if (s && !`${d.code} ${d.genericName} ${d.thaiName} ${d.strength} ${d.barcode}`.toLowerCase().includes(s)) return false
      if (cat !== "all" && d.category !== cat) return false
      if (form !== "all" && d.form !== form) return false
      if (storage !== "all" && d.storage !== storage) return false
      if (flag === "highAlert" && !d.highAlert) return false
      if (flag === "controlled" && !d.controlled) return false
      if (flag === "normal" && (d.highAlert || d.controlled)) return false
      if (status !== "all") {
        const st: StockStatus | "none" = stock.get(d.id)?.status ?? "none"
        if (status === "low" ? !(st === "low" || st === "critical") : st !== status) return false
      }
      return true
    })
    .sort((a, b) => {
      switch (sort) {
        case "name":
          return a.genericName.localeCompare(b.genericName)
        case "qtyAsc":
          return (stock.get(a.id)?.qty ?? 0) - (stock.get(b.id)?.qty ?? 0) || a.code.localeCompare(b.code)
        case "qtyDesc":
          return (stock.get(b.id)?.qty ?? 0) - (stock.get(a.id)?.qty ?? 0) || a.code.localeCompare(b.code)
        case "costDesc":
          return b.cost - a.cost || a.code.localeCompare(b.code)
        case "costAsc":
          return a.cost - b.cost || a.code.localeCompare(b.code)
        default:
          return a.code.localeCompare(b.code)
      }
    })
  const activeFilters = [cat, form, status, storage, flag].filter((v) => v !== "all").length + (q.trim() ? 1 : 0)
  const clearFilters = () => {
    setQ("")
    setCat("all")
    setForm("all")
    setStatus("all")
    setStorage("all")
    setFlag("all")
  }
  const resetKey = `${q}|${cat}|${form}|${status}|${storage}|${flag}|${sort}`
  const gridPg = usePagination(drugs, { pageSize: 12, resetKey })
  const tablePg = usePagination(drugs, { resetKey })

  const totalValue = drugs.reduce((s, d) => s + (stock.get(d.id)?.value ?? 0), 0)

  return (
    <div className="space-y-5">
      <PageHeader
        title="รายการยาทั้งหมด"
        description={`จัดการข้อมูลยาที่ใช้ร่วมกันทุกสาขา · แสดงสต็อกของ${branch?.shortName ?? ""}`}
        actions={
          <>
            {(can("drug.create") || can("drug.edit")) && (
              <Button variant="outline" className="h-9" onClick={() => setImporting(true)}>
                <Upload /> นำเข้า CSV / Excel
              </Button>
            )}
            {can("drug.create") && (
              <Button className="h-9" onClick={() => setEditing(null)}>
                <Plus /> เพิ่มรายการยา
              </Button>
            )}
          </>
        }
      />

      <div className="panel flex flex-wrap items-center gap-2 p-2.5">
        <div className="relative min-w-[220px] flex-1">
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหาชื่อยา รหัส หรือบาร์โค้ด…" className="h-9 border-none bg-muted/60 pl-9 shadow-none" />
        </div>
        <Select value={cat} onValueChange={setCat}>
          <SelectTrigger className="h-9 w-[250px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">ทุกหมวดยา</SelectItem>
            {Object.entries(CATEGORIES).map(([k, c]) => (
              <SelectItem key={k} value={k}>
                {c.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={form} onValueChange={setForm}>
          <SelectTrigger className="h-9 w-[150px]">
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
        <Select value={status} onValueChange={setStatus}>
          <SelectTrigger className="h-9 w-[150px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">ทุกสถานะ</SelectItem>
            <SelectItem value="healthy">ปกติ</SelectItem>
            <SelectItem value="low">ใกล้หมด</SelectItem>
            <SelectItem value="out">หมดสต็อก</SelectItem>
            <SelectItem value="over">เกินสต็อก</SelectItem>
            <SelectItem value="none">ไม่มีในสาขานี้</SelectItem>
          </SelectContent>
        </Select>
        <Select value={storage} onValueChange={setStorage}>
          <SelectTrigger className="h-9 w-[170px]">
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
          <SelectTrigger className="h-9 w-[170px]">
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
          <SelectTrigger className="h-9 w-[200px]" aria-label="เรียงลำดับ">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="code">เรียงตามรหัสยา</SelectItem>
            <SelectItem value="name">เรียงตามชื่อยา (A–Z)</SelectItem>
            <SelectItem value="qtyAsc">คงเหลือ น้อย → มาก</SelectItem>
            <SelectItem value="qtyDesc">คงเหลือ มาก → น้อย</SelectItem>
            <SelectItem value="costDesc">ต้นทุน สูง → ต่ำ</SelectItem>
            <SelectItem value="costAsc">ต้นทุน ต่ำ → สูง</SelectItem>
          </SelectContent>
        </Select>
        {activeFilters > 0 && (
          <Button variant="ghost" className="h-9 text-muted-foreground" onClick={clearFilters}>
            <FilterX /> ล้างตัวกรอง ({activeFilters})
          </Button>
        )}
        <ToggleGroup type="single" value={view} onValueChange={(v) => v && setView(v as "grid" | "table")} variant="outline" size="sm">
          <ToggleGroupItem value="grid" aria-label="การ์ด">
            <LayoutGrid />
          </ToggleGroupItem>
          <ToggleGroupItem value="table" aria-label="ตาราง">
            <Table2 />
          </ToggleGroupItem>
        </ToggleGroup>
      </div>

      <div className="flex flex-wrap gap-x-5 gap-y-1 px-1 text-sm text-muted-foreground">
        <span>
          รายการ: <b className="num text-foreground">{drugs.length}</b>
        </span>
        <span>
          คงเหลือที่สาขานี้: <b className="num text-foreground">{num(drugs.reduce((s, d) => s + (stock.get(d.id)?.qty ?? 0), 0))}</b> หน่วย
        </span>
        <span>
          มูลค่า: <b className="num text-foreground">{baht2(totalValue)}</b>
        </span>
      </div>

      {drugs.length === 0 && (
        <div className="panel">
          <EmptyState icon={PillIcon} title="ไม่พบรายการยา" description="ลองเปลี่ยนคำค้นหาหรือตัวกรอง" />
        </div>
      )}

      {view === "grid" ? (
        <div className="space-y-3">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {gridPg.rows.map((d) => {
            const s = stock.get(d.id)
            return (
              <div key={d.id} className="panel group flex flex-col p-2.5 transition hover:-translate-y-0.5 hover:shadow-xl">
                <Link href={`/drugs/${d.id}`} className="relative block">
                  <DrugImage drug={d} className="aspect-[4/3] w-full" />
                  <div className="absolute top-2 left-2">
                    {s ? (
                      <StockStatusPill status={s.status} />
                    ) : (
                      <Pill className="bg-white/90 text-slate-500 ring-slate-200">ไม่มีในสาขานี้</Pill>
                    )}
                  </div>
                  <div className="absolute top-2 right-2 flex gap-1">
                    {d.highAlert && (
                      <span title="High Alert Drug" className="grid size-6 place-items-center rounded-full bg-rose-500 text-white shadow">
                        <ShieldAlert className="size-3.5" />
                      </span>
                    )}
                    {d.storage === "cold" && (
                      <span title="เก็บในตู้เย็น" className="grid size-6 place-items-center rounded-full bg-sky-500 text-white shadow">
                        <Snowflake className="size-3.5" />
                      </span>
                    )}
                  </div>
                </Link>
                <div className="flex flex-1 flex-col px-1.5 pt-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-mono text-[11px] text-muted-foreground">{d.code}</div>
                    <div className="text-[11px] text-muted-foreground">{FORMS[d.form].label}</div>
                  </div>
                  <Link href={`/drugs/${d.id}`} className="mt-0.5 line-clamp-1 text-[15px] font-semibold tracking-tight hover:text-primary">
                    {d.genericName} <span className="font-normal text-muted-foreground">{d.strength}</span>
                  </Link>
                  <div className="line-clamp-1 text-xs text-muted-foreground">{d.thaiName}</div>
                  <div className="mt-3 divide-y rounded-xl ring-1 ring-slate-900/[0.07]">
                    <div className="flex items-center justify-between px-3 py-2 text-xs">
                      <span className="text-muted-foreground">คงเหลือ (สาขานี้)</span>
                      <span className="num font-semibold">
                        {num(s?.qty ?? 0)} {d.unit}
                      </span>
                    </div>
                    <div className="flex items-center justify-between px-3 py-2 text-xs">
                      <span className="text-muted-foreground">{wideLabel}</span>
                      <span className="num font-semibold">
                        {num(wide.get(d.id) ?? 0)} {d.unit}
                      </span>
                    </div>
                  </div>
                  <div className="mt-2.5 flex gap-1.5">
                    <Button variant="secondary" className="h-9 flex-1" asChild>
                      <Link href={`/drugs/${d.id}`}>ดูรายละเอียด</Link>
                    </Button>
                    <AddToCartButton drug={d} iconOnly className="size-9" />
                    {(can("drug.edit") || can("drug.delete")) && (
                      <RowMenu d={d} onEdit={() => setEditing(d)} onDelete={() => setDeleting(d)} />
                    )}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
        <TablePagination pagination={gridPg} sizeOptions={[12, 24, 48, 96]} className="panel border-t-0" />
        </div>
      ) : (
        drugs.length > 0 && (
          <div className="panel overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/40 text-xs">
                  <TableHead className="pl-4">ยา</TableHead>
                  <TableHead>หมวด</TableHead>
                  <TableHead>รูปแบบ</TableHead>
                  <TableHead className="text-right">ต้นทุน/หน่วย</TableHead>
                  <TableHead className="text-right">คงเหลือ (สาขานี้)</TableHead>
                  <TableHead className="text-right">{wideLabel}</TableHead>
                  <TableHead>สถานะ</TableHead>
                  <TableHead className="w-24" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {tablePg.rows.map((d) => {
                  const s = stock.get(d.id)
                  return (
                    <TableRow key={d.id}>
                      <TableCell className="pl-4">
                        <Link href={`/drugs/${d.id}`} className="flex items-center gap-3">
                          <DrugImage drug={d} variant="thumb" className="size-10" />
                          <div className="leading-tight">
                            <div className="font-medium hover:text-primary">
                              {d.genericName} <span className="text-muted-foreground">{d.strength}</span>
                            </div>
                            <div className="font-mono text-[11px] text-muted-foreground">{d.code}</div>
                          </div>
                        </Link>
                      </TableCell>
                      <TableCell className="text-xs">
                        <span className="inline-flex items-center gap-1.5">
                          <span className="size-2 rounded-full" style={{ background: CATEGORIES[d.category].color }} />
                          {CATEGORIES[d.category].label}
                        </span>
                      </TableCell>
                      <TableCell className="text-xs">{FORMS[d.form].label}</TableCell>
                      <TableCell className="num text-right text-xs">{baht2(d.cost)}</TableCell>
                      <TableCell className="num text-right font-medium">
                        {num(s?.qty ?? 0)} <span className="text-xs font-normal text-muted-foreground">{d.unit}</span>
                      </TableCell>
                      <TableCell className="num text-right">{num(wide.get(d.id) ?? 0)}</TableCell>
                      <TableCell>{s ? <StockStatusPill status={s.status} /> : <span className="text-xs text-muted-foreground">-</span>}</TableCell>
                      <TableCell>
                        <div className="flex items-center justify-end gap-1">
                          <AddToCartButton drug={d} iconOnly className="size-9" />
                          {(can("drug.edit") || can("drug.delete")) && <RowMenu d={d} onEdit={() => setEditing(d)} onDelete={() => setDeleting(d)} />}
                        </div>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
            <TablePagination pagination={tablePg} />
          </div>
        )
      )}

      {editing !== undefined && (
        <DrugFormDialog key={editing?.id ?? "new"} open onOpenChange={(o) => !o && setEditing(undefined)} drug={editing} />
      )}

      {importing && <DrugImportDialog open onOpenChange={setImporting} />}

      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>ลบรายการยา {deleting?.genericName}?</AlertDialogTitle>
            <AlertDialogDescription>
              รายการยาจะถูกซ่อนจากทุกสาขา ประวัติการเคลื่อนไหวและรายงานย้อนหลังยังคงอยู่
              {deleting && (network.get(deleting.id) ?? 0) > 0 && (
                <span className="mt-2 block font-medium text-amber-700">ยังมียาคงเหลือในเครือข่าย {num(network.get(deleting.id) ?? 0)} {deleting.unit}</span>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>ยกเลิก</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                if (!deleting) return
                commit((d) => deleteDrug(d, deleting.id))
                toast.success(`ลบ ${deleting.genericName} แล้ว`)
                setDeleting(null)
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

function RowMenu({ d, onEdit, onDelete }: { d: Drug; onEdit: () => void; onDelete: () => void }) {
  const { can } = useCurrent()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="icon" className="size-9" aria-label={`ตัวเลือก ${d.genericName}`}>
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuItem asChild>
          <Link href={`/drugs/${d.id}`}>ดูรายละเอียด</Link>
        </DropdownMenuItem>
        {can("drug.edit") && (
          <DropdownMenuItem onSelect={onEdit}>
            <Pencil /> แก้ไข
          </DropdownMenuItem>
        )}
        {can("drug.delete") && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onSelect={onDelete}>
              <Trash2 /> ลบ
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

