"use client"

import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { useMemo, useState } from "react"
import { ArrowLeft, ClipboardList, Lightbulb, Plus, Send, ShoppingBasket, Trash2, Warehouse, Zap } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { TablePagination } from "@/components/app/table-pagination"
import { SortableHead } from "@/components/app/sortable-head"
import { usePagination } from "@/hooks/use-pagination"
import { useSort } from "@/hooks/use-sort"
import { Textarea } from "@/components/ui/textarea"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { Switch } from "@/components/ui/switch"
import { ColumnFill, EmptyState, Forbidden, PageHeader, Panel, Pill, StockStatusPill } from "@/components/app/bits"
import { DrugImage } from "@/components/drug/drug-image"
import { DrugPickerDialog } from "@/components/drug/drug-picker-dialog"
import { QtyHint, QtyInput } from "@/components/drug/qty"
import { useCart, useCartImport, type CartItem } from "@/hooks/use-cart"
import { useCurrent } from "@/hooks/use-current"
import { createRequisition } from "@/lib/actions"
import { baht, num } from "@/lib/format"
import { branchStock, mainBranchOf, qtyAt, type StockRow } from "@/lib/selectors"
import { useDatabase, useDB } from "@/lib/store"
import type { Branch } from "@/lib/types"
import { cn } from "@/lib/utils"
import { drugName } from "@/lib/drug-meta"

export default function NewRequisitionPage() {
  const { can, isSub, isSystem, branch, branches } = useCurrent()
  // Super Admin requests for any sub branch, picked in the form (default: the branch they are in)
  const subs = branches.filter((b) => b.type === "sub")
  const [pickedId, setPickedId] = useState<string | null>(null)
  const from = isSystem ? subs.find((b) => b.id === pickedId) ?? (isSub ? branch : subs[0]) ?? null : isSub ? branch : null
  if (!can("requisition.create")) return <Forbidden />
  if (isSystem && from)
    return (
      <NewRequisition
        key={from.id}
        b={from}
        picker={
          <Select value={from.id} onValueChange={setPickedId}>
            <SelectTrigger className="h-9 w-[240px]" aria-label="สาขาที่ขอเบิก">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="max-h-80">
              {subs.map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  เบิกให้ {s.shortName}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        }
      />
    )
  if (!from)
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
  return <NewRequisition key={from.id} b={from} />
}

/** suggested refill: up to max */
function suggest(r: StockRow) {
  return Math.max(0, r.max - r.qty) || r.min || 1
}

function NewRequisition({ b, picker }: { b: Branch; picker?: React.ReactNode }) {
  const db = useDatabase()
  const replace = useDB((s) => s.replace)
  const router = useRouter()
  const params = useSearchParams()
  const { pharmacy, user } = useCurrent()
  const main = mainBranchOf(db, pharmacy?.id)

  const rows = useMemo(() => branchStock(db, b.id), [db, b.id])
  const rowById = useMemo(() => new Map(rows.map((r) => [r.drug.id, r])), [rows])
  const drugs = useMemo(
    () => db.drugs.filter((d) => d.pharmacyId === pharmacy?.id && d.active).sort((a, x) => drugName(a).localeCompare(drugName(x), "th")),
    [db.drugs, pharmacy?.id]
  )
  // the branch's drug list: what it may requisition without a reason
  const listed = useMemo(() => new Set(db.branchItems.filter((i) => i.branchId === b.id).map((i) => i.drugId)), [db.branchItems, b.id])
  const [showOff, setShowOff] = useState(false)
  const pickable = useMemo(() => (showOff ? drugs : drugs.filter((d) => listed.has(d.id))), [drugs, listed, showOff])
  const needRefill = rows
    .filter((r) => listed.has(r.drug.id) && (r.status === "out" || r.status === "critical" || r.status === "low"))
    .sort((a, x) => a.qty / Math.max(1, a.min) - x.qty / Math.max(1, x.min))

  const defaultQty = (drugId: string) => {
    const r = rowById.get(drugId)
    if (r) return suggest(r)
    return 1
  }

  // drugs off the branch's list (from the picker, the cart or ?add=) need a reason
  const [lines, setLines] = useState<{ drugId: string; qty: string; reason: string }[]>(() => {
    const add = params.get("add")
    return add && drugs.some((d) => d.id === add) ? [{ drugId: add, qty: String(defaultQty(add)), reason: "" }] : []
  })
  const [priority, setPriority] = useState<"normal" | "urgent">("normal")
  const [note, setNote] = useState("")
  const [busy, setBusy] = useState(false)
  const inList = new Set(lines.map((l) => l.drugId))
  const drugById = new Map(drugs.map((d) => [d.id, d]))
  const centralQty = (drugId: string) => (main ? qtyAt(db, main.id, drugId) : 0)
  const sort = useSort(
    lines,
    {
      name: (l) => {
        const d = drugById.get(l.drugId)
        return d ? drugName(d) : undefined
      },
      stock: (l) => rowById.get(l.drugId)?.qty ?? 0,
      central: (l) => centralQty(l.drugId),
      qty: (l) => Number(l.qty) || 0,
      value: (l) => (Number(l.qty) || 0) * (drugById.get(l.drugId)?.price ?? 0),
    },
    { freezeKey: (l) => l.drugId }
  )
  // no resetKey on the sort: adding a line clears the sort and must still land on the last page
  const pg = usePagination(sort.rows)
  const cart = useCart()
  const cartNew = cart.items.filter((i) => !inList.has(i.drugId) && drugs.some((d) => d.id === i.drugId))

  /** merge cart items into the list (qty from the cart, or the suggested refill) */
  const importCart = (items: CartItem[]) => {
    const usable = items.filter((i) => drugs.some((d) => d.id === i.drugId))
    if (!usable.length) return
    setLines((ls) => {
      const have = new Set(ls.map((l) => l.drugId))
      const add = usable.filter((i) => !have.has(i.drugId)).map((i) => ({ drugId: i.drugId, qty: String(i.qty ?? defaultQty(i.drugId)), reason: "" }))
      return add.length ? [...ls, ...add] : ls
    })
  }
  // opened from the cart sheet (?cart=…)
  useCartImport(importCart)

  const addLine = (drugId: string) => {
    if (inList.has(drugId)) return
    setLines((ls) => (ls.some((l) => l.drugId === drugId) ? ls : [...ls, { drugId, qty: String(defaultQty(drugId)), reason: "" }]))
    sort.clear() // new lines go to the end…
    pg.goLast() // …and show the line that was just added
  }
  const setQty = (id: string, qty: string) => setLines((ls) => ls.map((l) => (l.drugId === id ? { ...l, qty } : l)))
  const setReason = (id: string, reason: string) => setLines((ls) => ls.map((l) => (l.drugId === id ? { ...l, reason } : l)))
  const offLines = lines.filter((l) => !listed.has(l.drugId))
  const missingReason = offLines.filter((l) => !l.reason.trim()).length

  const total = lines.reduce((s, l) => s + (Number(l.qty) || 0) * (drugs.find((d) => d.id === l.drugId)?.price ?? 0), 0)
  const valid = lines.length > 0 && lines.every((l) => Number(l.qty) > 0) && missingReason === 0 && !!main

  return (
    <div className="space-y-5">
      <Button variant="ghost" size="sm" className="-ml-2 text-muted-foreground" asChild>
        <Link href="/requisitions">
          <ArrowLeft /> ใบเบิกยา
        </Link>
      </Button>
      <PageHeader title="สร้างใบเบิกยา" description={`${b.name} → ${main?.name ?? "คลังกลาง"}`} actions={picker} />

      <div className="grid gap-5 xl:grid-cols-[1fr_360px]">
        <div className="min-w-0 space-y-5">
          <div className="panel overflow-hidden">
            <div className="flex flex-wrap items-center gap-3 border-b px-5 py-4">
              <div className="min-w-0 flex-1">
                <div className="font-semibold">รายการที่ขอเบิก</div>
                <div className="text-xs text-muted-foreground">เลือกได้จากรายการยาของสาขา · จำนวนแนะนำคำนวณให้เติมถึงระดับสต็อกสูงสุด</div>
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
                drugs={pickable}
                disabledIds={inList}
                onAdd={addLine}
                description={
                  showOff
                    ? "แสดงยาทั้งหมดของร้าน · ยานอกรายการของสาขาต้องระบุเหตุผล และคลังกลางเป็นผู้พิจารณา"
                    : "แสดงเฉพาะยาในรายการของสาขา · เปิด 'แสดงยานอกรายการ' หากต้องการเบิกยาอื่น"
                }
                emptyDescription={showOff ? "ลองเปลี่ยนคำค้นหาหรือรูปแบบยา" : "ไม่พบในรายการยาของสาขา — เปิด 'แสดงยานอกรายการ' เพื่อค้นหายาอื่นของร้าน"}
                toolbar={
                  <label className="flex h-9 cursor-pointer items-center gap-2 rounded-md px-2 text-sm text-muted-foreground">
                    <Switch checked={showOff} onCheckedChange={setShowOff} />
                    แสดงยานอกรายการ
                  </label>
                }
                meta={(d) => (
                  <span className="flex flex-col items-end gap-0.5">
                    {!listed.has(d.id) && <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-700">นอกรายการ</span>}
                    <span className="num">คลัง {num(main ? qtyAt(db, main.id, d.id) : 0)}</span>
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
                    <SortableHead sort={sort} k="name" className="pl-5">รายการยา</SortableHead>
                    <SortableHead sort={sort} k="stock" className="text-right">คงเหลือสาขา</SortableHead>
                    <SortableHead sort={sort} k="central" className="text-right">คลังกลางมี</SortableHead>
                    <SortableHead sort={sort} k="qty" className="w-[150px] text-center">จำนวนขอเบิก</SortableHead>
                    <SortableHead sort={sort} k="value" className="text-right">มูลค่า</SortableHead>
                    <TableHead className="w-10 pr-5" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pg.rows.map((l) => {
                    const d = drugs.find((x) => x.id === l.drugId)!
                    const r = rowById.get(l.drugId)
                    const off = !listed.has(l.drugId)
                    const avail = main ? qtyAt(db, main.id, l.drugId) : 0
                    const n = Number(l.qty) || 0
                    return (
                      <TableRow key={l.drugId}>
                        <TableCell className="pl-5">
                          <div className="flex items-center gap-3">
                            <DrugImage drug={d} variant="thumb" className="size-9" />
                            <div className="leading-tight">
                              <div className="flex flex-wrap items-center gap-1.5 font-medium">
                                {drugName(d)}
                                {off && <Pill className="h-5 bg-amber-50 px-2 text-[10px] text-amber-700 ring-amber-200">นอกรายการสาขา</Pill>}
                              </div>
                              <div className="text-[11px] text-muted-foreground">
                                {r?.item ? `min ${num(r.min)} · max ${num(r.max)}` : "ไม่มีในรายการยาของสาขา"} · {[d.packSize, d.unit].filter(Boolean).join(" · ")}
                              </div>
                            </div>
                          </div>
                          {off && (
                            <Input
                              value={l.reason}
                              onChange={(e) => setReason(l.drugId, e.target.value)}
                              placeholder="เหตุผลที่ขอเบิก (จำเป็น) เช่น ผู้ป่วยเฉพาะราย"
                              aria-label={`เหตุผลที่ขอเบิก ${drugName(d)}`}
                              aria-invalid={!l.reason.trim()}
                              className="mt-2 ml-12 h-8 w-[calc(100%-3rem)] max-w-sm text-xs"
                            />
                          )}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="num">{num(r?.qty ?? 0)}</div>
                          <QtyHint qty={r?.qty ?? 0} drug={d} />
                          {r && <div className="mt-0.5 flex justify-end"><StockStatusPill status={r.status} /></div>}
                        </TableCell>
                        <TableCell className={cn("num text-right", avail < n ? "text-amber-600" : "")}>
                          {num(avail)}
                          <QtyHint qty={avail} drug={d} />
                          {avail < n && <div className="text-[11px]">ไม่พอ (อาจได้ไม่ครบ)</div>}
                        </TableCell>
                        <TableCell>
                          <QtyInput value={l.qty} onChange={(v) => setQty(l.drugId, v)} drug={d} ariaLabel={`จำนวนที่ขอเบิก ${drugName(d)}`} />
                        </TableCell>
                        <TableCell className="num text-right text-sm">{baht(n * (d.price ?? 0))}</TableCell>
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
                {offLines.length > 0 && (
                  <div className={cn("text-xs", missingReason ? "text-amber-700" : "")}>
                    นอกรายการสาขา {offLines.length} รายการ{missingReason ? ` · ยังไม่ระบุเหตุผล ${missingReason} รายการ` : " · คลังกลางจะพิจารณาเพิ่มเข้ารายการ"}
                  </div>
                )}
              </div>
              <Button
                disabled={!valid || busy}
                onClick={() => {
                  let res: ReturnType<typeof createRequisition>
                  try {
                    res = createRequisition(
                      db,
                      {
                        fromBranchId: b.id,
                        items: lines.map((l) => ({ drugId: l.drugId, qty: Number(l.qty), note: listed.has(l.drugId) ? undefined : l.reason })),
                        priority,
                        note: note.trim(),
                      },
                      user.id
                    )
                  } catch (e) {
                    toast.error("ส่งใบเบิกไม่สำเร็จ", { description: e instanceof Error ? e.message : String(e) })
                    return
                  }
                  setBusy(true)
                  const [next, req] = res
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
                          {drugName(r.drug)}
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
