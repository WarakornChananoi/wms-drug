"use client"

import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { useMemo, useState } from "react"
import { ArrowLeft, ClipboardList, Lightbulb, Plus, Send, ShoppingBasket, Trash2, Warehouse, Zap } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { TablePagination } from "@/components/app/table-pagination"
import { usePagination } from "@/hooks/use-pagination"
import { Textarea } from "@/components/ui/textarea"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { ColumnFill, EmptyState, Forbidden, PageHeader, Panel, StockStatusPill } from "@/components/app/bits"
import { DrugImage } from "@/components/drug/drug-image"
import { DrugPicker } from "@/components/drug/drug-picker"
import { useCart, useCartImport, type CartItem } from "@/hooks/use-cart"
import { useCurrent } from "@/hooks/use-current"
import { createRequisition } from "@/lib/actions"
import { baht, num } from "@/lib/format"
import { branchStock, mainBranchOf, qtyAt, type StockRow } from "@/lib/selectors"
import { useDatabase, useDB } from "@/lib/store"
import { cn } from "@/lib/utils"

export default function NewRequisitionPage() {
  const { can, isSub, branch } = useCurrent()
  if (!can("requisition.create")) return <Forbidden />
  if (!isSub || !branch)
    return (
      <div className="panel mx-auto mt-10 max-w-lg">
        <EmptyState
          icon={ClipboardList}
          title="สร้างใบเบิกได้จากสาขาย่อยเท่านั้น"
          description="คลังกลางเป็นผู้อนุมัติและจัดส่งยา กรุณาเลือกสาขาย่อยจากตัวเลือกสาขาด้านบนเพื่อสร้างใบเบิก"
          action={
            <Button asChild variant="outline">
              <Link href="/requisitions">ไปหน้าใบเบิกยา</Link>
            </Button>
          }
        />
      </div>
    )
  return <NewRequisition key={branch.id} />
}

/** suggested refill: up to max, rounded up to whole packs when packs are small */
function suggest(r: StockRow) {
  const need = Math.max(0, r.max - r.qty)
  const pack = r.drug.packSize
  if (pack > 1 && pack <= need) return Math.ceil(need / pack) * pack
  return need || r.min || 1
}

function NewRequisition() {
  const db = useDatabase()
  const replace = useDB((s) => s.replace)
  const router = useRouter()
  const params = useSearchParams()
  const { branch, pharmacy, user } = useCurrent()
  const b = branch!
  const main = mainBranchOf(db, pharmacy?.id)

  const rows = useMemo(() => branchStock(db, b.id), [db, b.id])
  const rowById = useMemo(() => new Map(rows.map((r) => [r.drug.id, r])), [rows])
  const drugs = useMemo(
    () => db.drugs.filter((d) => d.pharmacyId === pharmacy?.id && d.active).sort((a, x) => a.genericName.localeCompare(x.genericName)),
    [db.drugs, pharmacy?.id]
  )
  const needRefill = rows
    .filter((r) => r.status === "out" || r.status === "critical" || r.status === "low")
    .sort((a, x) => a.qty / Math.max(1, a.min) - x.qty / Math.max(1, x.min))

  const defaultQty = (drugId: string) => {
    const r = rowById.get(drugId)
    if (r) return suggest(r)
    const d = drugs.find((x) => x.id === drugId)
    return d ? d.reorderPoint : 1
  }

  const [lines, setLines] = useState<{ drugId: string; qty: string }[]>(() => {
    const add = params.get("add")
    return add && drugs.some((d) => d.id === add) ? [{ drugId: add, qty: String(defaultQty(add)) }] : []
  })
  const [priority, setPriority] = useState<"normal" | "urgent">("normal")
  const [note, setNote] = useState("")
  const [busy, setBusy] = useState(false)
  const inList = new Set(lines.map((l) => l.drugId))
  const pg = usePagination(lines)
  const cart = useCart()
  const cartNew = cart.items.filter((i) => !inList.has(i.drugId) && drugs.some((d) => d.id === i.drugId))

  /** merge cart items into the list (qty from the cart, or the suggested refill) */
  const importCart = (items: CartItem[]) => {
    const usable = items.filter((i) => drugs.some((d) => d.id === i.drugId))
    if (!usable.length) return
    setLines((ls) => {
      const have = new Set(ls.map((l) => l.drugId))
      const add = usable.filter((i) => !have.has(i.drugId)).map((i) => ({ drugId: i.drugId, qty: String(i.qty ?? defaultQty(i.drugId)) }))
      return add.length ? [...ls, ...add] : ls
    })
  }
  // opened from the cart sheet (?cart=…)
  useCartImport(importCart)

  const addLine = (drugId: string) => {
    if (inList.has(drugId)) return
    setLines((ls) => (ls.some((l) => l.drugId === drugId) ? ls : [...ls, { drugId, qty: String(defaultQty(drugId)) }]))
    pg.goLast() // show the line that was just added
  }
  const setQty = (id: string, qty: string) => setLines((ls) => ls.map((l) => (l.drugId === id ? { ...l, qty } : l)))

  const total = lines.reduce((s, l) => s + (Number(l.qty) || 0) * (drugs.find((d) => d.id === l.drugId)?.cost ?? 0), 0)
  const valid = lines.length > 0 && lines.every((l) => Number(l.qty) > 0) && !!main

  return (
    <div className="space-y-5">
      <Button variant="ghost" size="sm" className="-ml-2 text-muted-foreground" asChild>
        <Link href="/requisitions">
          <ArrowLeft /> ใบเบิกยา
        </Link>
      </Button>
      <PageHeader title="สร้างใบเบิกยา" description={`${b.name} → ${main?.name ?? "คลังกลาง"}`} />

      <div className="grid gap-5 xl:grid-cols-[1fr_360px]">
        <div className="min-w-0 space-y-5">
          <div className="panel overflow-hidden">
            <div className="flex flex-wrap items-center gap-3 border-b px-5 py-4">
              <div className="min-w-0 flex-1">
                <div className="font-semibold">รายการที่ขอเบิก</div>
                <div className="text-xs text-muted-foreground">จำนวนแนะนำคำนวณให้เติมถึงระดับสต็อกสูงสุดของสาขา</div>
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
              <DrugPicker
                drugs={drugs}
                value={null}
                disabledIds={inList}
                closeOnSelect={false}
                onChange={addLine}
                meta={(d) => (
                  <span className="num">
                    คลัง {num(main ? qtyAt(db, main.id, d.id) : 0)}
                  </span>
                )}
                trigger={
                  <Button className="h-9">
                    <Plus /> เพิ่มรายการยา
                  </Button>
                }
              />
            </div>
            {lines.length === 0 ? (
              <EmptyState icon={ClipboardList} title="ยังไม่มีรายการ" description="เพิ่มยาจากรายการแนะนำด้านขวา กด 'เพิ่มรายการยา' หรือนำเข้าจากตะกร้ายา" />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/40 text-xs">
                    <TableHead className="pl-5">รายการยา</TableHead>
                    <TableHead className="text-right">คงเหลือสาขา</TableHead>
                    <TableHead className="text-right">คลังกลางมี</TableHead>
                    <TableHead className="w-[150px] text-center">จำนวนขอเบิก</TableHead>
                    <TableHead className="text-right">มูลค่า</TableHead>
                    <TableHead className="w-10 pr-5" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pg.rows.map((l) => {
                    const d = drugs.find((x) => x.id === l.drugId)!
                    const r = rowById.get(l.drugId)
                    const avail = main ? qtyAt(db, main.id, l.drugId) : 0
                    const n = Number(l.qty) || 0
                    return (
                      <TableRow key={l.drugId}>
                        <TableCell className="pl-5">
                          <div className="flex items-center gap-3">
                            <DrugImage drug={d} variant="thumb" className="size-9" />
                            <div className="leading-tight">
                              <div className="font-medium">
                                {d.genericName} <span className="text-muted-foreground">{d.strength}</span>
                              </div>
                              <div className="text-[11px] text-muted-foreground">
                                {r ? `min ${num(r.min)} · max ${num(r.max)}` : "ยังไม่มีในสาขานี้"} · บรรจุ {d.packSize} {d.unit}/{d.packUnit}
                              </div>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="num">{num(r?.qty ?? 0)}</div>
                          {r && <div className="mt-0.5 flex justify-end"><StockStatusPill status={r.status} /></div>}
                        </TableCell>
                        <TableCell className={cn("num text-right", avail < n ? "text-amber-600" : "")}>
                          {num(avail)}
                          {avail < n && <div className="text-[11px]">ไม่พอ (อาจได้ไม่ครบ)</div>}
                        </TableCell>
                        <TableCell>
                          <Input value={l.qty} onChange={(e) => setQty(l.drugId, e.target.value.replace(/\D/g, ""))} inputMode="numeric" className="num mx-auto h-8 w-24 text-center" />
                          <div className="mt-0.5 text-center text-[11px] text-muted-foreground">{d.unit}</div>
                        </TableCell>
                        <TableCell className="num text-right text-sm">{baht(n * d.cost)}</TableCell>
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
          </div>

          <div className="panel grid gap-4 p-5 sm:grid-cols-[auto_1fr]">
            <div className="grid gap-1.5">
              <Label>ความเร่งด่วน</Label>
              <ToggleGroup type="single" value={priority} onValueChange={(v) => v && setPriority(v as "normal" | "urgent")} variant="outline">
                <ToggleGroupItem value="normal" className="px-4">ปกติ</ToggleGroupItem>
                <ToggleGroupItem value="urgent" className="px-4 data-[state=on]:bg-rose-50 data-[state=on]:text-rose-700">
                  <Zap /> ด่วน
                </ToggleGroupItem>
              </ToggleGroup>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="rn">หมายเหตุถึงคลังกลาง</Label>
              <Textarea id="rn" value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder="เช่น ผู้ป่วยโรคเรื้อรังนัดรับยาเพิ่มขึ้นช่วงต้นเดือน" />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4 sm:col-span-2">
              <div className="text-sm text-muted-foreground">
                {lines.length} รายการ · มูลค่าประมาณ <b className="num text-foreground">{baht(total)}</b>
              </div>
              <Button
                disabled={!valid || busy}
                onClick={() => {
                  setBusy(true)
                  const [next, req] = createRequisition(db, { fromBranchId: b.id, items: lines.map((l) => ({ drugId: l.drugId, qty: Number(l.qty) })), priority, note: note.trim() }, user.id)
                  replace(next)
                  cart.remove(lines.map((l) => l.drugId)) // sent → take them out of the cart
                  toast.success(`ส่งใบเบิก ${req.code} แล้ว`, { description: "คลังกลางได้รับแจ้งเตือนเรียบร้อย" })
                  router.push(`/requisitions/${req.id}`)
                }}
              >
                <Send /> ส่งใบเบิก
              </Button>
            </div>
          </div>
        </div>

        <ColumnFill>
          <Panel
            title="แนะนำให้เบิก"
            description="ยาที่ต่ำกว่าจุดสั่งซื้อหรือหมดในสาขา"
            icon={Lightbulb}
            className="min-h-0 flex-1"
            bodyClassName="min-h-0 overflow-y-auto"
            action={
              needRefill.some((r) => !inList.has(r.drug.id)) && (
                <Button size="sm" variant="secondary" className="h-8" onClick={() => needRefill.forEach((r) => addLine(r.drug.id))}>
                  เพิ่มทั้งหมด
                </Button>
              )
            }
          >
            {needRefill.length === 0 ? (
              <EmptyState icon={Warehouse} title="สต็อกเพียงพอ" description="ไม่มีรายการที่ต่ำกว่าจุดสั่งซื้อ" className="py-8" />
            ) : (
              <div className="space-y-1.5">
                {needRefill.map((r) => {
                  const added = inList.has(r.drug.id)
                  return (
                    <div key={r.drug.id} className="flex items-center gap-3 rounded-xl px-2 py-2 ring-1 ring-slate-900/[0.06]">
                      <DrugImage drug={r.drug} variant="thumb" className="size-9" />
                      <div className="min-w-0 flex-1 leading-tight">
                        <div className="truncate text-sm font-medium">
                          {r.drug.genericName} <span className="text-muted-foreground">{r.drug.strength}</span>
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          <span className={cn("num font-medium", r.status === "out" ? "text-slate-700" : r.status === "critical" ? "text-rose-600" : "text-amber-600")}>{num(r.qty)}</span> / min {num(r.min)} · แนะนำ {num(suggest(r))}
                        </div>
                      </div>
                      <Button size="sm" variant={added ? "ghost" : "outline"} className="h-7 px-2.5 text-xs" disabled={added} onClick={() => addLine(r.drug.id)}>
                        {added ? "เพิ่มแล้ว" : <><Plus /> เพิ่ม</>}
                      </Button>
                    </div>
                  )
                })}
              </div>
            )}
          </Panel>
        </ColumnFill>
      </div>
    </div>
  )
}
