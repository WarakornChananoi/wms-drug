"use client"

import Link from "next/link"
import { useMemo, useState } from "react"
import { ClipboardCheck, History, PackageMinus, Plus, RefreshCcw, Search, Send, ShoppingBasket, Trash2, Warehouse } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { TablePagination } from "@/components/app/table-pagination"
import { SortableHead } from "@/components/app/sortable-head"
import { usePagination } from "@/hooks/use-pagination"
import { useSort } from "@/hooks/use-sort"
import { STOCK_STATUS_RANK } from "@/lib/constants"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { BranchTypeBadge, ColumnFill, EmptyState, Forbidden, PageHeader, Panel, StockStatusPill } from "@/components/app/bits"
import { DrugImage } from "@/components/drug/drug-image"
import { QtyHint, QtyInput } from "@/components/drug/qty"
import { DrugPickerDialog } from "@/components/drug/drug-picker-dialog"
import { useCart, useCartImport, type CartItem } from "@/hooks/use-cart"
import { useCurrent } from "@/hooks/use-current"
import { recordCount, recordDispense } from "@/lib/actions"
import { dateTime, num, timeAgo } from "@/lib/format"
import { branchStock, daysUntil, drugMap, userName } from "@/lib/selectors"
import { useDatabase, useDB } from "@/lib/store"
import { cn } from "@/lib/utils"
import { drugName, drugSearchText } from "@/lib/drug-meta"

export default function StockUpdatePage() {
  const { can, isSub, branch } = useCurrent()
  if (!can("inventory.update")) return <Forbidden />
  if (!isSub || !branch)
    return (
      <div className="panel mx-auto mt-10 max-w-lg">
        <EmptyState
          icon={RefreshCcw}
          title="ใช้สำหรับสาขาย่อยเท่านั้น"
          description="หน้าอัปเดตสต็อกใช้ให้สาขาย่อยแจ้งยอดการใช้ยาและยอดนับสต็อกให้คลังกลางทราบ กรุณาเลือกสาขาย่อยจากตัวเลือกสาขาด้านบน"
          action={
            <Button asChild variant="outline">
              <Link href="/inventory">ไปหน้าสต็อกยา</Link>
            </Button>
          }
        />
      </div>
    )
  return <StockUpdate key={branch.id} />
}

function StockUpdate() {
  const db = useDatabase()
  const { branch } = useCurrent()
  const b = branch!
  const [tab, setTab] = useState("dispense")
  // sent from the cart → show the dispense form (which imports the lines itself)
  useCartImport(() => setTab("dispense"), { consume: false })
  const rows = useMemo(() => branchStock(db, b.id), [db, b.id])
  const history = useMemo(
    () => db.stockUpdates.filter((u) => u.branchId === b.id).sort((x, y) => y.at.localeCompare(x.at)).slice(0, 10),
    [db.stockUpdates, b.id]
  )
  const last = b.lastStockUpdateAt
  const staleDays = last ? -daysUntil(last) : null
  const stale = staleDays === null || staleDays >= db.settings.staleUpdateDays

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={
          <span className="flex items-center gap-2">
            <BranchTypeBadge type="sub" className="h-5 text-[10px]" /> {b.name}
          </span>
        }
        title="อัปเดตสต็อกสาขา"
        description="บันทึกยอดจ่ายยาหรือยอดนับสต็อกจริง ระบบจะตัดสต็อกแบบ FEFO และแจ้งคลังกลางอัตโนมัติ"
      />

      <div className={cn("panel flex flex-wrap items-center gap-4 px-5 py-4", stale && "bg-amber-50/70 ring-amber-200")}>
        <div className={cn("grid size-10 place-items-center rounded-xl", stale ? "bg-amber-100 text-amber-700" : "bg-emerald-50 text-emerald-600")}>
          <RefreshCcw className="size-5" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="font-medium">{last ? `อัปเดตล่าสุด ${timeAgo(last)}` : "ยังไม่เคยอัปเดตสต็อก"}</div>
          <div className="text-sm text-muted-foreground">
            {stale ? `เกินกำหนด ${db.settings.staleUpdateDays} วัน — คลังกลางจะเห็นสาขานี้เป็นสถานะ "ไม่อัปเดต" บนแผนที่` : "คลังกลางเห็นยอดคงเหลือล่าสุดของสาขาแล้ว"}
          </div>
        </div>
        {last && <div className="text-xs text-muted-foreground">{dateTime(last)}</div>}
      </div>

      <div className="grid gap-5 xl:grid-cols-[1fr_340px]">
        <Tabs value={tab} onValueChange={setTab} className="min-w-0 gap-4">
          <TabsList className="group-data-horizontal/tabs:h-11">
            <TabsTrigger value="dispense" className="px-4">
              <PackageMinus /> บันทึกการจ่ายยา
            </TabsTrigger>
            <TabsTrigger value="count" className="px-4">
              <ClipboardCheck /> นับสต็อกจริง
            </TabsTrigger>
          </TabsList>
          <TabsContent value="dispense">
            <DispenseForm branchId={b.id} />
          </TabsContent>
          <TabsContent value="count">
            <CountForm branchId={b.id} rows={rows} />
          </TabsContent>
        </Tabs>

        <ColumnFill>
          <Panel
            title="ประวัติการอัปเดต"
            icon={History}
            action={history.length ? <span className="num text-xs text-muted-foreground">{num(history.length)} ครั้ง</span> : undefined}
            className="min-h-0 flex-1"
            bodyClassName="min-h-0 overflow-y-auto"
          >
            {history.length ? (
              <ol className="relative space-y-4 before:absolute before:top-2 before:bottom-2 before:left-[15px] before:w-px before:bg-border">
                {history.map((u) => (
                  <li key={u.id} className="relative flex gap-3">
                    <div className={cn("relative z-10 grid size-8 shrink-0 place-items-center rounded-full ring-4 ring-card", u.type === "dispense" ? "bg-orange-50 text-orange-600" : "bg-indigo-50 text-indigo-600")}>
                      {u.type === "dispense" ? <PackageMinus className="size-4" /> : <ClipboardCheck className="size-4" />}
                    </div>
                    <div className="min-w-0 flex-1 text-sm leading-tight">
                      <div className="font-medium">{u.type === "dispense" ? "บันทึกจ่ายยา" : "นับสต็อก"}</div>
                      <div className="mt-0.5 text-xs text-muted-foreground">
                        {num(u.itemCount)} รายการ · {num(u.totalQty)} หน่วย
                      </div>
                      <div className="mt-0.5 text-xs text-muted-foreground">
                        {dateTime(u.at)} · {userName(db, u.by)}
                      </div>
                      {u.note && <div className="mt-1 rounded-md bg-muted/60 px-2 py-1 text-xs">{u.note}</div>}
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <EmptyState icon={History} title="ยังไม่มีประวัติ" className="py-8" />
            )}
          </Panel>
        </ColumnFill>
      </div>
    </div>
  )
}

function DispenseForm({ branchId }: { branchId: string }) {
  const db = useDatabase()
  const commit = useDB((s) => s.commit)
  const { user } = useCurrent()
  const rows = useMemo(() => branchStock(db, branchId).filter((r) => r.qty > 0), [db, branchId])
  const byId = new Map(rows.map((r) => [r.drug.id, r]))
  const [lines, setLines] = useState<{ drugId: string; qty: string }[]>([])
  const [note, setNote] = useState("")
  const used = new Set(lines.map((l) => l.drugId))
  const sort = useSort(
    lines,
    {
      name: (l) => {
        const r = byId.get(l.drugId)
        return r ? drugName(r.drug) : undefined
      },
      stock: (l) => byId.get(l.drugId)?.qty,
      qty: (l) => Number(l.qty) || 0,
      after: (l) => (byId.get(l.drugId)?.qty ?? 0) - (Number(l.qty) || 0),
    },
    { freezeKey: (l) => l.drugId }
  )
  // no resetKey on the sort: adding a line clears the sort and must still land on the last page
  const pg = usePagination(sort.rows)
  const drugs = rows.map((r) => r.drug).sort((a, b) => drugName(a).localeCompare(drugName(b), "th"))
  const errors = lines.filter((l) => Number(l.qty) > (byId.get(l.drugId)?.qty ?? 0))
  const valid = lines.length > 0 && lines.every((l) => Number(l.qty) > 0) && errors.length === 0
  const total = lines.reduce((s, l) => s + (Number(l.qty) || 0), 0)
  const cart = useCart()
  const cartNew = cart.items.filter((i) => !used.has(i.drugId) && byId.has(i.drugId))
  /** names of cart items left out because the branch has none in stock */
  const [skipped, setSkipped] = useState<string[]>([])

  const importCart = (items: CartItem[]) => {
    const usable = items.filter((i) => byId.has(i.drugId))
    setSkipped(items.filter((i) => !byId.has(i.drugId)).map((i) => drugName(i.drug)))
    if (!usable.length) return
    setLines((ls) => {
      const have = new Set(ls.map((l) => l.drugId))
      const add = usable.filter((i) => !have.has(i.drugId)).map((i) => ({ drugId: i.drugId, qty: i.qty ? String(i.qty) : "" }))
      return add.length ? [...ls, ...add] : ls
    })
  }
  useCartImport(importCart)

  const setQty = (id: string, qty: string) => setLines((ls) => ls.map((l) => (l.drugId === id ? { ...l, qty } : l)))

  return (
    <div className="panel overflow-hidden">
      <div className="flex flex-wrap items-center gap-3 border-b px-5 py-4">
        <div className="min-w-0 flex-1">
          <div className="font-semibold">รายการยาที่จ่ายออก</div>
          <div className="text-xs text-muted-foreground">เพิ่มยาที่จ่ายให้ผู้ป่วย/หน่วยงานตั้งแต่การอัปเดตครั้งก่อน</div>
        </div>
        {cartNew.length > 0 && (
          <Button
            variant="outline"
            className="h-9"
            onClick={() => {
              importCart(cartNew)
              toast.success(`นำเข้าจากตะกร้า ${cartNew.length} รายการ`)
            }}
          >
            <ShoppingBasket /> นำเข้าจากตะกร้า <span className="num rounded-full bg-indigo-100 px-1.5 text-[11px] text-indigo-700">{cartNew.length}</span>
          </Button>
        )}
        <DrugPickerDialog
          drugs={drugs}
          disabledIds={used}
          onAdd={(id) => {
            if (used.has(id)) return
            setLines((ls) => (ls.some((l) => l.drugId === id) ? ls : [...ls, { drugId: id, qty: "" }]))
            sort.clear() // new lines go to the end…
            pg.goLast() // …and show the line that was just added
          }}
          meta={(d) => (
            <span className="num">
              คงเหลือ {num(byId.get(d.id)?.qty ?? 0)}
            </span>
          )}
          trigger={
            <Button className="h-9">
              <Plus /> เพิ่มรายการยา
            </Button>
          }
        />
      </div>
      {skipped.length > 0 && (
        <div className="flex items-start gap-2 border-b bg-amber-50/70 px-5 py-2.5 text-xs text-amber-800">
          <ShoppingBasket className="mt-0.5 size-3.5 shrink-0" />
          <div className="min-w-0 flex-1">
            ไม่ได้นำเข้า {skipped.length} รายการจากตะกร้า เพราะไม่มีคงเหลือในสาขา: {skipped.slice(0, 4).join(", ")}
            {skipped.length > 4 && " …"}
          </div>
          <button type="button" className="font-medium hover:underline" onClick={() => setSkipped([])}>
            ปิด
          </button>
        </div>
      )}
      {lines.length === 0 ? (
        <EmptyState icon={PackageMinus} title="ยังไม่มีรายการ" description="กด 'เพิ่มรายการยา' เพื่อเลือกยาที่จ่ายออก ระบบจะตัดจากล็อตที่หมดอายุก่อน (FEFO)" />
      ) : (
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/40 text-xs">
              <SortableHead sort={sort} k="name" className="pl-5">รายการยา</SortableHead>
              <SortableHead sort={sort} k="stock" className="text-right">คงเหลือในระบบ</SortableHead>
              <SortableHead sort={sort} k="qty" className="w-[200px] text-center">จำนวนที่จ่าย</SortableHead>
              <SortableHead sort={sort} k="after" className="text-right">คงเหลือหลังจ่าย</SortableHead>
              <TableHead className="w-10 pr-5" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {pg.rows.map((l) => {
              const r = byId.get(l.drugId)!
              const n = Number(l.qty) || 0
              const after = r.qty - n
              return (
                <TableRow key={l.drugId}>
                  <TableCell className="pl-5">
                    <div className="flex items-center gap-3">
                      <DrugImage drug={r.drug} variant="thumb" className="size-9" />
                      <div className="leading-tight">
                        <div className="font-medium">
                          {drugName(r.drug)}
                        </div>
                        <div className="font-mono text-[11px] text-muted-foreground">{r.drug.code}</div>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="num text-right">
                    {num(r.qty)} <span className="text-xs text-muted-foreground">{r.drug.unit}</span>
                    <QtyHint qty={r.qty} drug={r.drug} />
                  </TableCell>
                  <TableCell>
                    <QtyInput value={l.qty} onChange={(v) => setQty(l.drugId, v)} drug={r.drug} max={r.qty} stepper invalid={n > r.qty} autoFocus={!l.qty} ariaLabel={`จำนวนที่จ่าย ${drugName(r.drug)}`} />
                  </TableCell>
                  <TableCell className={cn("num text-right font-medium", after < 0 ? "text-rose-600" : after <= r.min ? "text-amber-600" : "")}>
                    {after < 0 ? "เกินคงเหลือ" : num(after)}
                  </TableCell>
                  <TableCell className="pr-5">
                    <Button variant="ghost" size="icon" className="size-8 text-muted-foreground hover:text-rose-600" aria-label="ลบรายการ" onClick={() => setLines((ls) => ls.filter((x) => x.drugId !== l.drugId))}>
                      <Trash2 />
                    </Button>
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      )}
      <TablePagination pagination={pg} className="px-5" />
      <div className="grid gap-3 border-t bg-muted/20 px-5 py-4 sm:grid-cols-[1fr_auto] sm:items-end">
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder="หมายเหตุ (ถ้ามี) เช่น ยอดจ่ายผู้ป่วยนอก 1–2 ธ.ค." className="bg-card" />
        <div className="flex flex-col items-end gap-2">
          <div className="text-sm text-muted-foreground">
            รวม <b className="num text-foreground">{lines.length}</b> รายการ · <b className="num text-foreground">{num(total)}</b> หน่วย
          </div>
          <Button
            disabled={!valid}
            onClick={() => {
              commit((d) => recordDispense(d, branchId, lines.map((l) => ({ drugId: l.drugId, qty: Number(l.qty) })), note.trim(), user.id))
              cart.remove(lines.map((l) => l.drugId)) // recorded → take them out of the cart
              toast.success("อัปเดตสต็อกแล้ว คลังกลางได้รับแจ้งเรียบร้อย")
              setLines([])
              setSkipped([])
              setNote("")
            }}
          >
            <Send /> ส่งอัปเดตสต็อก
          </Button>
        </div>
      </div>
    </div>
  )
}

function CountForm({ branchId, rows }: { branchId: string; rows: ReturnType<typeof branchStock> }) {
  const db = useDatabase()
  const commit = useDB((s) => s.commit)
  const { user } = useCurrent()
  const [counts, setCounts] = useState<Record<string, string>>({})
  const [q, setQ] = useState("")
  const [note, setNote] = useState("")
  const dm = drugMap(db.drugs)
  const entered = Object.entries(counts).filter(([, v]) => v !== "")
  const diffs = entered.map(([id, v]) => ({ id, diff: Number(v) - (rows.find((r) => r.drug.id === id)?.qty ?? 0) }))
  const changed = diffs.filter((d) => d.diff !== 0)
  const list = rows
    .filter((r) => {
      const s = q.trim().toLowerCase()
      return !s || `${drugSearchText(r.drug)} ${r.item?.location ?? ""}`.toLowerCase().includes(s)
    })
    .sort((a, b) => (a.item?.location ?? "zz").localeCompare(b.item?.location ?? "zz") || drugName(a.drug).localeCompare(drugName(b.drug), "th"))
  const countOf = (id: string) => (counts[id] ?? "") === "" ? undefined : Number(counts[id])
  const sort = useSort(
    list,
    {
      name: (r) => drugName(r.drug),
      location: (r) => r.item?.location,
      status: (r) => STOCK_STATUS_RANK[r.status],
      qty: (r) => r.qty,
      counted: (r) => countOf(r.drug.id),
      diff: (r) => {
        const c = countOf(r.drug.id)
        return c === undefined ? undefined : c - r.qty
      },
    },
    { freezeKey: (r) => r.drug.id }
  )
  const pg = usePagination(sort.rows, { pageSize: 20, resetKey: `${q}|${sort.id}` })

  return (
    <div className="panel overflow-hidden">
      <div className="flex flex-wrap items-center gap-3 border-b px-5 py-4">
        <div className="min-w-0 flex-1">
          <div className="font-semibold">ใบนับสต็อก</div>
          <div className="text-xs text-muted-foreground">กรอกเฉพาะรายการที่นับ · ช่องว่าง = ไม่เปลี่ยนแปลง · ส่วนต่างจะบันทึกเป็นการปรับยอด</div>
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหายา / ตำแหน่ง…" className="h-9 border-none bg-muted/60 pl-9 shadow-none" />
        </div>
        <Button variant="outline" className="h-9" onClick={() => setCounts(Object.fromEntries(list.map((r) => [r.drug.id, String(r.qty)])))}>
          กรอกตามยอดระบบ
        </Button>
      </div>
      <div className="max-h-[560px] overflow-auto">
        <Table>
          <TableHeader className="sticky top-0 z-10 bg-card">
            <TableRow className="bg-muted/40 text-xs">
              <SortableHead sort={sort} k="name" className="pl-5">รายการยา</SortableHead>
              <SortableHead sort={sort} k="location">ตำแหน่ง</SortableHead>
              <SortableHead sort={sort} k="status">สถานะ</SortableHead>
              <SortableHead sort={sort} k="qty" className="text-right">ยอดในระบบ</SortableHead>
              <SortableHead sort={sort} k="counted" className="w-[130px] text-center">นับได้จริง</SortableHead>
              <SortableHead sort={sort} k="diff" className="pr-5 text-right">ส่วนต่าง</SortableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {pg.rows.map((r) => {
              const v = counts[r.drug.id] ?? ""
              const diff = v === "" ? null : Number(v) - r.qty
              return (
                <TableRow key={r.drug.id} className={cn(diff !== null && diff !== 0 && "bg-amber-50/50")}>
                  <TableCell className="pl-5">
                    <div className="flex items-center gap-3">
                      <DrugImage drug={r.drug} variant="thumb" className="size-8" />
                      <div className="leading-tight">
                        <div className="text-sm font-medium">
                          {drugName(r.drug)}
                        </div>
                        <div className="font-mono text-[11px] text-muted-foreground">{r.drug.code}</div>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="font-mono text-xs text-muted-foreground">{r.item?.location || "-"}</TableCell>
                  <TableCell>
                    <StockStatusPill status={r.status} />
                  </TableCell>
                  <TableCell className="num text-right">
                    {num(r.qty)} <span className="text-xs text-muted-foreground">{r.drug.unit}</span>
                    <QtyHint qty={r.qty} drug={r.drug} />
                  </TableCell>
                  <TableCell>
                    <QtyInput value={v} onChange={(val) => setCounts((c) => ({ ...c, [r.drug.id]: val }))} drug={r.drug} placeholder="-" ariaLabel={`ยอดนับจริง ${drugName(r.drug)}`} />
                  </TableCell>
                  <TableCell className={cn("num pr-5 text-right font-medium", diff === null || diff === 0 ? "text-muted-foreground" : diff > 0 ? "text-emerald-600" : "text-rose-600")}>
                    {diff === null ? "" : diff === 0 ? "ตรง" : `${diff > 0 ? "+" : ""}${num(diff)}`}
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </div>
      <TablePagination pagination={pg} className="px-5" />
      <div className="grid gap-3 border-t bg-muted/20 px-5 py-4 sm:grid-cols-[1fr_auto] sm:items-end">
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder="หมายเหตุ เช่น นับสต็อกสิ้นเดือน" className="bg-card" />
        <div className="flex flex-col items-end gap-2">
          <div className="text-right text-sm text-muted-foreground">
            นับแล้ว <b className="num text-foreground">{entered.length}</b> รายการ · มีส่วนต่าง <b className={cn("num", changed.length ? "text-amber-600" : "text-foreground")}>{changed.length}</b> รายการ
            {changed.length > 0 && (
              <div className="mt-0.5 max-w-xs truncate text-xs">
                {changed
                  .slice(0, 3)
                  .map((c) => { const d = dm.get(c.id); return d ? drugName(d) : undefined })
                  .join(", ")}
                {changed.length > 3 && " …"}
              </div>
            )}
          </div>
          <Button
            disabled={entered.length === 0}
            onClick={() => {
              commit((d) => recordCount(d, branchId, entered.map(([drugId, v]) => ({ drugId, counted: Number(v) })), note.trim(), user.id))
              toast.success(`บันทึกการนับสต็อก ${entered.length} รายการแล้ว`, { description: changed.length ? `ปรับยอด ${changed.length} รายการ` : "ยอดตรงกับระบบทั้งหมด" })
              setCounts({})
              setNote("")
            }}
          >
            <Warehouse /> ยืนยันยอดนับ
          </Button>
        </div>
      </div>
    </div>
  )
}
