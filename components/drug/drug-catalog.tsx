"use client"

import Link from "next/link"
import { type ReactNode, useMemo, useState } from "react"
import { FilterX, LayoutGrid, MoreHorizontal, Pencil, Pill as PillIcon, Plus, Search, Table2, Trash2, Upload } from "lucide-react"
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
import { SortableHead } from "@/components/app/sortable-head"
import { usePagination } from "@/hooks/use-pagination"
import { useSort } from "@/hooks/use-sort"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { EmptyState, PageHeader, Pill, StockStatusPill } from "@/components/app/bits"
import { AddToCartButton } from "@/components/cart/add-to-cart-button"
import { DrugFormDialog } from "@/components/drug/drug-form-dialog"
import { DrugImage } from "@/components/drug/drug-image"
import { QtyHint, UnitPriceList } from "@/components/drug/qty"
import { packIndex } from "@/lib/units"
import { useCurrent } from "@/hooks/use-current"
import { deleteDrug } from "@/lib/actions"
import { STOCK_STATUS_RANK, type StockStatus } from "@/lib/constants"
import { baht2, num } from "@/lib/format"
import { branchStock, mainBranchOf, pharmacyBranches } from "@/lib/selectors"
import { useDatabase, useDB } from "@/lib/store"
import type { Drug } from "@/lib/types"
import { drugName, drugSearchText, drugSub } from "@/lib/drug-meta"

/**
 * The pharmacy's whole drug catalog (master data shared by every branch), the stock page's "ยาทั้งหมด" filter:
 * add, edit and delete drugs, with the stock of the branch picked in the header beside each one.
 */
export function DrugCatalog({ scope }: { scope?: ReactNode }) {
  const db = useDatabase()
  const commit = useDB((s) => s.commit)
  const { pharmacy, branch, can, isMain, multiBranch } = useCurrent()
  // a sub branch sees its own stock and the main warehouse's, not its sibling branches'
  const seeAll = isMain || multiBranch
  const [q, setQ] = useState("")
  const [cat, setCat] = useState("all")
  const [form, setForm] = useState("all")
  const [status, setStatus] = useState("all")
  const [flag, setFlag] = useState("all")
  const [sort, setSort] = useState("code")
  const [view, setView] = useState<"grid" | "table">("table")
  const [editing, setEditing] = useState<Drug | null | undefined>(undefined)
  const [deleting, setDeleting] = useState<Drug | null>(null)

  const all = useMemo(() => db.drugs.filter((d) => d.pharmacyId === pharmacy?.id && d.active), [db.drugs, pharmacy?.id])
  // filter choices: the values the drug list actually uses, most common first
  const options = useMemo(() => {
    const count = (key: "drugType" | "form") => {
      const m = new Map<string, number>()
      for (const d of all) if (d[key]) m.set(d[key], (m.get(d[key]) ?? 0) + 1)
      return [...m.entries()].sort((a, b) => b[1] - a[1])
    }
    return { types: count("drugType"), forms: count("form") }
  }, [all])

  // stock shown beside each drug: the branch the user is working in
  const stock = useMemo(() => new Map(branch ? branchStock(db, branch.id).map((r) => [r.drug.id, r]) : []), [db, branch])
  const here = branch?.shortName ?? "สาขานี้"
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
  const packs = packIndex(db.prices)
  const wide = seeAll ? network : mainStock
  const wideLabel = seeAll ? "ทั้งเครือข่าย" : "คลังกลาง"

  const drugs = all
    .filter((d) => {
      const s = q.trim().toLowerCase()
      if (s && !drugSearchText(d).includes(s)) return false
      if (cat !== "all" && (cat === "none" ? d.drugType !== "" : d.drugType !== cat)) return false
      if (form !== "all" && (form === "none" ? d.form !== "" : d.form !== form)) return false
      if (flag === "priced" && d.price === null) return false
      if (flag === "unpriced" && d.price !== null) return false
      if (flag === "central" && !(mainStock.get(d.id) ?? 0)) return false
      if (flag === "packs" && !packs.has(d.id)) return false
      if (status !== "all") {
        const st: StockStatus | "none" = stock.get(d.id)?.status ?? "none"
        if (status === "low" ? !(st === "low" || st === "critical") : st !== status) return false
      }
      return true
    })
    .sort((a, b) => {
      switch (sort) {
        case "name":
          return drugName(a).localeCompare(drugName(b), "th")
        case "qtyAsc":
          return (stock.get(a.id)?.qty ?? 0) - (stock.get(b.id)?.qty ?? 0) || a.code.localeCompare(b.code)
        case "qtyDesc":
          return (stock.get(b.id)?.qty ?? 0) - (stock.get(a.id)?.qty ?? 0) || a.code.localeCompare(b.code)
        case "priceDesc":
          return (b.price ?? -1) - (a.price ?? -1) || a.code.localeCompare(b.code)
        case "priceAsc":
          return (a.price ?? Infinity) - (b.price ?? Infinity) || a.code.localeCompare(b.code)
        default:
          return a.code.localeCompare(b.code)
      }
    })
  const activeFilters = [cat, form, status, flag].filter((v) => v !== "all").length + (q.trim() ? 1 : 0)
  const clearFilters = () => {
    setQ("")
    setCat("all")
    setForm("all")
    setStatus("all")
    setFlag("all")
  }
  const resetKey = `${q}|${cat}|${form}|${status}|${flag}|${sort}`
  const gridPg = usePagination(drugs, { pageSize: 12, resetKey })
  // a clicked table header overrides the "sort by" menu for the table view
  const colSort = useSort(drugs, {
    name: (d) => drugName(d),
    type: (d) => d.drugType,
    form: (d) => [d.form, d.packSize].filter(Boolean).join(" · "),
    price: (d) => d.price,
    qty: (d) => stock.get(d.id)?.qty ?? 0,
    wide: (d) => wide.get(d.id) ?? 0,
    status: (d) => {
      const s = stock.get(d.id)
      return s ? STOCK_STATUS_RANK[s.status] : undefined
    },
  })
  const tablePg = usePagination(colSort.rows, { resetKey: `${resetKey}|${colSort.id}` })

  const totalValue = drugs.reduce((s, d) => s + (stock.get(d.id)?.value ?? 0), 0)

  return (
    <div className="space-y-5">
      <PageHeader
        title="สต็อกยา"
        description={`แคตตาล็อกยาที่ใช้ร่วมกันทุกสาขา · แสดงสต็อกของ${here}`}
        actions={
          <>
            {can("central.import") && (
              <Button variant="outline" className="h-9" asChild>
                <Link href="/central/import">
                  <Upload /> นำเข้าข้อมูลคลังกลาง
                </Link>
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
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหาชื่อยา รหัส ประเภทยา หรือบาร์โค้ด…" className="h-9 border-none bg-muted/60 pl-9 shadow-none" />
        </div>
        {scope}
        <Select value={cat} onValueChange={setCat}>
          <SelectTrigger className="h-9 w-[250px]" aria-label="ประเภทยา">
            <SelectValue />
          </SelectTrigger>
          <SelectContent className="max-h-80">
            <SelectItem value="all">ทุกประเภทยา</SelectItem>
            <SelectItem value="none">ไม่ระบุประเภท</SelectItem>
            {options.types.map(([k, n]) => (
              <SelectItem key={k} value={k}>
                {k} <span className="num text-xs text-muted-foreground">({num(n)})</span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={form} onValueChange={setForm}>
          <SelectTrigger className="h-9 w-[170px]" aria-label="รูปแบบยา">
            <SelectValue />
          </SelectTrigger>
          <SelectContent className="max-h-80">
            <SelectItem value="all">ทุกรูปแบบ</SelectItem>
            <SelectItem value="none">ไม่ระบุรูปแบบ</SelectItem>
            {options.forms.map(([k, n]) => (
              <SelectItem key={k} value={k}>
                {k} <span className="num text-xs text-muted-foreground">({num(n)})</span>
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
            <SelectItem value="none">ไม่มีใน{here}</SelectItem>
          </SelectContent>
        </Select>
        <Select value={flag} onValueChange={setFlag}>
          <SelectTrigger className="h-9 w-[190px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">ทุกรายการ</SelectItem>
            <SelectItem value="central">มีสต็อกที่คลังกลาง</SelectItem>
            <SelectItem value="priced">มีราคาขาย</SelectItem>
            <SelectItem value="unpriced">ยังไม่มีราคาขาย</SelectItem>
            <SelectItem value="packs">มีหน่วยขายแบบแพ็ก (กล่อง/แพค/โหล)</SelectItem>
          </SelectContent>
        </Select>
        <Select
          value={sort}
          onValueChange={(v) => {
            setSort(v)
            colSort.clear()
          }}
        >
          <SelectTrigger className="h-9 w-[200px]" aria-label="เรียงลำดับ">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="code">เรียงตามรหัสยา</SelectItem>
            <SelectItem value="name">เรียงตามชื่อยา (A–Z)</SelectItem>
            <SelectItem value="qtyAsc">คงเหลือ น้อย → มาก</SelectItem>
            <SelectItem value="qtyDesc">คงเหลือ มาก → น้อย</SelectItem>
            <SelectItem value="priceDesc">ราคาขาย สูง → ต่ำ</SelectItem>
            <SelectItem value="priceAsc">ราคาขาย ต่ำ → สูง</SelectItem>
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
          รายการ: <b className="num text-foreground">{num(drugs.length)}</b>
        </span>
        <span>
          คงเหลือที่{here}: <b className="num text-foreground">{num(drugs.reduce((s, d) => s + (stock.get(d.id)?.qty ?? 0), 0))}</b> หน่วย
        </span>
        <span>
          มูลค่า: <b className="num text-foreground">{baht2(totalValue)}</b>
        </span>
      </div>

      {drugs.length === 0 && (
        <div className="panel">
          <EmptyState
            icon={PillIcon}
            title="ไม่พบรายการยา"
            description="ลองเปลี่ยนคำค้นหาหรือตัวกรอง"
          />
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
                  <DrugImage drug={d} className="aspect-[4/3] w-full rounded-[calc(var(--radius-2xl)-10px)]" />
                  <div className="absolute top-2 left-2">
                    {s ? (
                      <StockStatusPill status={s.status} />
                    ) : (
                      <Pill className="bg-white/90 text-slate-500 ring-slate-200">ไม่มีใน{here}</Pill>
                    )}
                  </div>
                  {d.price !== null && (
                    <div className="absolute top-2 right-2">
                      <Pill className="bg-white/90 text-slate-700 ring-slate-200">
                        <span className="num">{baht2(d.price)}</span>/{d.unit || "หน่วย"}
                      </Pill>
                    </div>
                  )}
                </Link>
                <div className="flex flex-1 flex-col px-1.5 pt-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-mono text-[11px] text-muted-foreground">{d.code}</div>
                    <div className="text-[11px] text-muted-foreground">{d.form}</div>
                  </div>
                  <Link href={`/drugs/${d.id}`} className="mt-0.5 line-clamp-1 text-[15px] font-semibold tracking-tight hover:text-primary">
                    {drugName(d)}
                  </Link>
                  <div className="line-clamp-1 text-xs text-muted-foreground">{drugSub(d) || "\u00a0"}</div>
                  <div className="mt-3 divide-y rounded-xl ring-1 ring-slate-900/[0.07]">
                    <div className="flex items-center justify-between px-3 py-2 text-xs">
                      <span className="text-muted-foreground">คงเหลือ ({here})</span>
                      <span className="num text-right font-semibold">
                        {num(s?.qty ?? 0)} {d.unit}
                        <QtyHint qty={s?.qty ?? 0} drug={d} />
                      </span>
                    </div>
                    <div className="flex items-center justify-between px-3 py-2 text-xs">
                      <span className="text-muted-foreground">{wideLabel}</span>
                      <span className="num text-right font-semibold">
                        {num(wide.get(d.id) ?? 0)} {d.unit}
                        <QtyHint qty={wide.get(d.id) ?? 0} drug={d} />
                      </span>
                    </div>
                    {packs.has(d.id) && (
                      <div className="flex items-start justify-between gap-2 px-3 py-2 text-xs">
                        <span className="text-muted-foreground">ราคาขาย</span>
                        <UnitPriceList drug={d} stacked className="text-right" />
                      </div>
                    )}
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
                  <SortableHead sort={colSort} k="name" className="pl-4">ยา</SortableHead>
                  <SortableHead sort={colSort} k="type">ประเภทยา</SortableHead>
                  <SortableHead sort={colSort} k="form">รูปแบบ / บรรจุ</SortableHead>
                  <SortableHead sort={colSort} k="price" className="text-right">ราคาขาย</SortableHead>
                  <SortableHead sort={colSort} k="qty" className="text-right">คงเหลือ ({here})</SortableHead>
                  <SortableHead sort={colSort} k="wide" className="text-right">{wideLabel}</SortableHead>
                  <SortableHead sort={colSort} k="status">สถานะ</SortableHead>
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
                              {drugName(d)}
                            </div>
                            <div className="text-[11px] text-muted-foreground">
                              <span className="font-mono">{d.code}</span>
                              {d.genericName && <> · {d.genericName}</>}
                            </div>
                          </div>
                        </Link>
                      </TableCell>
                      <TableCell className="max-w-[220px] truncate text-xs" title={d.drugType}>
                        {d.drugType || <span className="text-muted-foreground">-</span>}
                      </TableCell>
                      <TableCell className="text-xs">{[d.form, d.packSize].filter(Boolean).join(" · ") || "-"}</TableCell>
                      <TableCell className="text-right text-xs">
                        <UnitPriceList drug={d} stacked />
                      </TableCell>
                      <TableCell className="num text-right font-medium">
                        {num(s?.qty ?? 0)} <span className="text-xs font-normal text-muted-foreground">{d.unit}</span>
                        <QtyHint qty={s?.qty ?? 0} drug={d} />
                      </TableCell>
                      <TableCell className="num text-right">
                        {num(wide.get(d.id) ?? 0)}
                        <QtyHint qty={wide.get(d.id) ?? 0} drug={d} />
                      </TableCell>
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

      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>ลบรายการยา {deleting ? drugName(deleting) : ""}?</AlertDialogTitle>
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
                toast.success(`ลบ ${drugName(deleting)} แล้ว`)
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
        <Button variant="outline" size="icon" className="size-9" aria-label={`ตัวเลือก ${drugName(d)}`}>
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

