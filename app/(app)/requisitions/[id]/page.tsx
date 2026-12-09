"use client"

import Link from "next/link"
import { useParams } from "next/navigation"
import { useState } from "react"
import {
  ArrowLeft,
  ArrowRight,
  Ban,
  Check,
  ClipboardList,
  History,
  MessageSquareText,
  PackageCheck,
  Printer,
  ShieldCheck,
  Truck,
  X,
  Zap,
} from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { Table, TableBody, TableCell, TableHeader, TableRow } from "@/components/ui/table"
import { TablePagination } from "@/components/app/table-pagination"
import { SortableHead } from "@/components/app/sortable-head"
import { PAGE_SIZE_OPTIONS, usePagination } from "@/hooks/use-pagination"
import { useSort } from "@/hooks/use-sort"
import { Textarea } from "@/components/ui/textarea"
import { BranchTypeBadge, ColumnFill, EmptyState, Forbidden, Panel, Pill, ReqStatusPill } from "@/components/app/bits"
import { DrugImage } from "@/components/drug/drug-image"
import { QtyHint, QtyInput } from "@/components/drug/qty"
import { ReqStepper } from "@/components/requisition/req-stepper"
import { ShipDialog } from "@/components/requisition/ship-dialog"
import { useCurrent } from "@/hooks/use-current"
import { approveRequisition, cancelRequisition, receiveRequisition, rejectRequisition } from "@/lib/actions"
import { REQ_STATUS } from "@/lib/constants"
import { baht, dateShort, dateTime, num } from "@/lib/format"
import { branchMap, drugMap, qtyAt, reqValue, userName } from "@/lib/selectors"
import { useDatabase, useDB } from "@/lib/store"
import type { Requisition } from "@/lib/types"
import { cn } from "@/lib/utils"
import { drugName } from "@/lib/drug-meta"

type Mode = "view" | "approve" | "receive"

export default function RequisitionDetailPage() {
  const { can } = useCurrent()
  if (!can("requisition.view")) return <Forbidden />
  return <RequisitionDetail />
}

function RequisitionDetail() {
  const { id } = useParams<{ id: string }>()
  const db = useDatabase()
  const { branches, pharmacy } = useCurrent()
  const req = db.requisitions.find((r) => r.id === id)
  const visible = req && req.pharmacyId === pharmacy?.id && branches.some((b) => b.id === req.fromBranchId || b.id === req.toBranchId)
  if (!req || !visible)
    return (
      <div className="panel mx-auto mt-10 max-w-lg">
        <EmptyState
          icon={ClipboardList}
          title="ไม่พบใบเบิกยา"
          description="ใบเบิกนี้อาจไม่มีอยู่ หรือคุณไม่มีสิทธิ์ดู"
          action={
            <Button asChild variant="outline">
              <Link href="/requisitions">กลับหน้าใบเบิก</Link>
            </Button>
          }
        />
      </div>
    )
  return <Detail key={`${req.id}:${req.status}`} req={req} />
}

function Detail({ req }: { req: Requisition }) {
  const db = useDatabase()
  const commit = useDB((s) => s.commit)
  const { branch, user, can, isSystem } = useCurrent()
  const bm = branchMap(db.branches)
  const dm = drugMap(db.drugs)
  const from = bm.get(req.fromBranchId)!
  const to = bm.get(req.toBranchId)!
  // Super Admin acts for both sides (approve, ship, receive) without switching branch
  const atMain = isSystem || branch?.id === req.toBranchId
  const atSub = isSystem || branch?.id === req.fromBranchId

  const [mode, setMode] = useState<Mode>("view")
  const [qty, setQty] = useState<Record<string, string>>({})
  const [note, setNote] = useState("")
  const [dialog, setDialog] = useState<null | "reject" | "cancel" | "ship">(null)
  const [reason, setReason] = useState("")
  /** approve mode: off-list drugs to add to the branch's list, with min/max */
  const [listAdd, setListAdd] = useState<Record<string, { on: boolean; min: string; max: string }>>({})
  const editQty = (drugId: string) => Math.max(0, Math.round(Number(qty[drugId]) || 0))
  const itemSort = useSort(req.items, {
    name: (it) => {
      const d = dm.get(it.drugId)
      return d ? drugName(d) : undefined
    },
    requested: (it) => it.requestedQty,
    avail: (it) => qtyAt(db, req.toBranchId, it.drugId),
    approved: (it) => (mode === "approve" ? editQty(it.drugId) : it.approvedQty),
    shipped: (it) => it.shippedQty,
    received: (it) => (mode === "receive" ? editQty(it.drugId) : it.receivedQty),
    lots: (it) => it.lots?.[0]?.lotNo,
  }, { freezeKey: (it) => it.drugId })
  const itemsPg = usePagination(itemSort.rows, { resetKey: `${req.id}|${itemSort.id}` })

  const canApprove = req.status === "pending" && atMain && can("requisition.approve")
  const canShip = req.status === "approved" && atMain && can("requisition.ship")
  const canReceive = req.status === "shipped" && atSub && can("requisition.receive")
  const canCancel = req.status === "pending" && atSub && can("requisition.create")

  const startApprove = () => {
    setQty(Object.fromEntries(req.items.map((it) => [it.drugId, String(Math.min(it.requestedQty, qtyAt(db, req.toBranchId, it.drugId)))])))
    setListAdd(Object.fromEntries(req.items.filter((it) => it.offList).map((it) => [it.drugId, { on: false, min: "", max: "" }])))
    setMode("approve")
  }
  const startReceive = () => {
    setQty(Object.fromEntries(req.items.map((it) => [it.drugId, String(it.shippedQty ?? 0)])))
    setMode("receive")
  }
  const parsed = Object.fromEntries(Object.entries(qty).map(([k, v]) => [k, Math.max(0, Math.round(Number(v) || 0))]))

  // off-list drugs still missing from the branch's list (central may have added one since)
  const listed = new Set(db.branchItems.filter((i) => i.branchId === req.fromBranchId).map((i) => i.drugId))
  const offItems = req.items.filter((it) => it.offList)
  const canAddToList = (drugId: string) => !listed.has(drugId)
  const listAdds = Object.fromEntries(
    Object.entries(listAdd)
      .filter(([id, a]) => a.on && canAddToList(id))
      .map(([id, a]) => [id, { min: Math.max(0, Math.round(Number(a.min) || 0)), max: Math.max(0, Math.round(Number(a.max) || 0)) }])
  )
  const listAddsBad = Object.values(listAdds).some((a) => a.max > 0 && a.max < a.min)
  const patchAdd = (id: string, p: Partial<{ on: boolean; min: string; max: string }>) =>
    setListAdd((m) => ({ ...m, [id]: { ...(m[id] ?? { on: false, min: "", max: "" }), ...p } }))

  const showApproved = req.items.some((i) => i.approvedQty != null)
  const showShipped = req.items.some((i) => i.shippedQty != null)
  const showReceived = req.items.some((i) => i.receivedQty != null)
  const value = reqValue(db, req)

  return (
    <div className="space-y-5">
      <div className="no-print flex items-center justify-between gap-3">
        <Button variant="ghost" size="sm" className="-ml-2 text-muted-foreground" asChild>
          <Link href="/requisitions">
            <ArrowLeft /> ใบเบิกยา
          </Link>
        </Button>
        <Button variant="outline" size="sm" onClick={() => window.print()}>
          <Printer /> พิมพ์ใบเบิก
        </Button>
      </div>

      {/* header */}
      <section className="panel relative overflow-hidden p-5 sm:p-6">
        <div className="pointer-events-none absolute -top-24 -right-24 size-72 rounded-full bg-gradient-to-br from-indigo-200/50 to-sky-200/30 blur-3xl" />
        <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-mono text-2xl font-semibold tracking-tight">{req.code}</h1>
              <ReqStatusPill status={req.status} />
              {req.priority === "urgent" && (
                <Pill className="bg-rose-50 text-rose-700 ring-rose-200">
                  <Zap className="size-3" /> ด่วน
                </Pill>
              )}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-sky-50 px-2.5 py-1 font-medium text-sky-800">
                {from.shortName}
              </span>
              <ArrowRight className="size-4 text-muted-foreground" />
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-50 px-2.5 py-1 font-medium text-indigo-800">
                {to.shortName}
              </span>
            </div>
            <div className="mt-2 text-xs text-muted-foreground">
              สร้างโดย {userName(db, req.createdBy)} · {dateTime(req.createdAt)} · {req.items.length} รายการ · มูลค่า {baht(value)}
            </div>
          </div>
          <div className="no-print flex flex-wrap gap-2">
            {canCancel && mode === "view" && (
              <Button variant="outline" onClick={() => setDialog("cancel")}>
                <Ban /> ยกเลิกใบเบิก
              </Button>
            )}
            {canApprove && mode === "view" && (
              <>
                <Button variant="outline" className="text-rose-600 hover:bg-rose-50 hover:text-rose-700" onClick={() => setDialog("reject")}>
                  <X /> ไม่อนุมัติ
                </Button>
                <Button onClick={startApprove}>
                  <ShieldCheck /> ตรวจสอบและอนุมัติ
                </Button>
              </>
            )}
            {canShip && (
              <Button onClick={() => setDialog("ship")}>
                <Truck /> จัดส่งยา
              </Button>
            )}
            {canReceive && mode === "view" && (
              <Button onClick={startReceive}>
                <PackageCheck /> ยืนยันรับยา
              </Button>
            )}
          </div>
        </div>
        <div className="relative mt-6 max-w-3xl">
          <ReqStepper req={req} />
        </div>
      </section>

      {/* hint banners for the waiting party */}
      {req.status === "pending" && atMain && offItems.length > 0 && (
        <Hint tone="amber">ใบเบิกนี้มียานอกรายการของ{from.shortName} {offItems.length} รายการ — พิจารณาเหตุผลที่สาขาระบุ และเลือกเพิ่มเข้ารายการสาขาได้ตอนอนุมัติ</Hint>
      )}
      {req.status === "pending" && atSub && <Hint tone="amber">รอคลังกลางตรวจสอบและอนุมัติ — คุณจะได้รับการแจ้งเตือนเมื่อสถานะเปลี่ยน</Hint>}
      {req.status === "approved" && atSub && <Hint tone="indigo">คลังกลางอนุมัติแล้ว กำลังจัดเตรียมยาเพื่อจัดส่ง</Hint>}
      {req.status === "shipped" && atMain && <Hint tone="sky">จัดส่งแล้ว รอ{from.shortName}ยืนยันรับยา</Hint>}
      {req.status === "pending" && !atMain && !atSub && <Hint tone="slate">สลับไปที่สาขาที่เกี่ยวข้องเพื่อดำเนินการกับใบเบิกนี้</Hint>}

      <div className="grid gap-5 xl:grid-cols-[1fr_340px]">
        {/* the item list stretches to the row height; the side column follows it (see ColumnFill) */}
        <div className="flex min-w-0 flex-col gap-5">
          <div className={cn("panel flex flex-1 flex-col overflow-hidden", mode !== "view" && "ring-2 ring-primary/50")}>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b px-5 py-3.5">
              <div>
                <div className="font-semibold">{mode === "approve" ? "กำหนดจำนวนที่อนุมัติ" : mode === "receive" ? "ตรวจรับยา" : "รายการยา"}</div>
                <div className="text-xs text-muted-foreground">
                  {mode === "approve"
                    ? `ค่าเริ่มต้น = จำนวนที่ขอ (ไม่เกินยอดคงเหลือในคลังกลาง) · ใส่ 0 หากไม่อนุมัติรายการนั้น${offItems.length ? " · ยานอกรายการ: ติ๊ก 'เพิ่มเข้ารายการสาขา' เพื่อให้สาขาเบิกได้ตามปกติครั้งต่อไป" : ""}`
                    : mode === "receive"
                      ? "ตรวจนับยาที่ได้รับจริง หากไม่ตรงกับที่จัดส่ง ระบบจะแจ้งคลังกลาง"
                      : "จำนวนในแต่ละขั้นตอนของใบเบิก"}
                </div>
              </div>
            </div>
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/40 text-xs">
                  <SortableHead sort={itemSort} k="name" className="pl-5">รายการยา</SortableHead>
                  <SortableHead sort={itemSort} k="requested" className="text-right">ขอเบิก</SortableHead>
                  {mode === "approve" && <SortableHead sort={itemSort} k="avail" className="text-right">คลังกลางมี</SortableHead>}
                  {(showApproved || mode === "approve") && (
                    <SortableHead sort={itemSort} k="approved" className={cn("text-right", mode === "approve" && "w-[140px] text-center")}>อนุมัติ</SortableHead>
                  )}
                  {showShipped && <SortableHead sort={itemSort} k="shipped" className="text-right">จัดส่ง</SortableHead>}
                  {(showReceived || mode === "receive") && (
                    <SortableHead sort={itemSort} k="received" className={cn("text-right", mode === "receive" && "w-[140px] text-center")}>รับจริง</SortableHead>
                  )}
                  {showShipped && <SortableHead sort={itemSort} k="lots" className="pr-5">ล็อตที่จัดส่ง</SortableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {itemsPg.rows.map((it) => {
                  const d = dm.get(it.drugId)
                  if (!d) return null
                  const avail = qtyAt(db, req.toBranchId, it.drugId)
                  const short = it.receivedQty != null && it.shippedQty != null && it.receivedQty < it.shippedQty
                  return (
                    <TableRow key={it.drugId}>
                      <TableCell className="pl-5">
                        <div className="flex items-center gap-3">
                          <DrugImage drug={d} variant="thumb" className="size-9" />
                          <div className="leading-tight">
                            <Link href={`/drugs/${d.id}`} className="font-medium hover:text-primary">
                              {drugName(d)}
                            </Link>
                            <div className="text-[11px] text-muted-foreground">
                              <span className="font-mono">{d.code}</span> · {d.unit}
                              {it.note && !it.offList && ` · ${it.note}`}
                            </div>
                            {it.offList && (
                              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                                {it.addedToList ? (
                                  <Pill className="h-5 bg-emerald-50 px-2 text-[10px] text-emerald-700 ring-emerald-200">เพิ่มเข้ารายการสาขาแล้ว</Pill>
                                ) : (
                                  <Pill className="h-5 bg-amber-50 px-2 text-[10px] text-amber-700 ring-amber-200">นอกรายการสาขา</Pill>
                                )}
                                {it.note && <span className="text-muted-foreground">เหตุผล: {it.note}</span>}
                              </div>
                            )}
                          </div>
                        </div>
                        {mode === "approve" && it.offList && canAddToList(it.drugId) && (
                          <div className="mt-2 ml-12 flex flex-wrap items-center gap-2 text-xs">
                            <label className="flex cursor-pointer items-center gap-1.5">
                              <Checkbox checked={!!listAdd[it.drugId]?.on} onCheckedChange={(v) => patchAdd(it.drugId, { on: v === true })} />
                              เพิ่มเข้ารายการ{from.shortName}
                            </label>
                            {listAdd[it.drugId]?.on && (
                              <>
                                <Input
                                  inputMode="numeric"
                                  value={listAdd[it.drugId]?.min ?? ""}
                                  onChange={(e) => patchAdd(it.drugId, { min: e.target.value })}
                                  placeholder="min"
                                  aria-label={`จุดสั่งซื้อ (min) ${drugName(d)}`}
                                  className="num h-7 w-20 text-xs"
                                />
                                <Input
                                  inputMode="numeric"
                                  value={listAdd[it.drugId]?.max ?? ""}
                                  onChange={(e) => patchAdd(it.drugId, { max: e.target.value })}
                                  placeholder="max"
                                  aria-label={`สต็อกสูงสุด (max) ${drugName(d)}`}
                                  aria-invalid={(listAdds[it.drugId]?.max ?? 0) > 0 && listAdds[it.drugId].max < listAdds[it.drugId].min}
                                  className="num h-7 w-20 text-xs"
                                />
                              </>
                            )}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="num text-right font-medium">
                        {num(it.requestedQty)}
                        <QtyHint qty={it.requestedQty} drug={d} />
                      </TableCell>
                      {mode === "approve" && <TableCell className={cn("num text-right", avail < it.requestedQty && "text-amber-600")}>{num(avail)}</TableCell>}
                      {(showApproved || mode === "approve") && (
                        <TableCell className="num text-right">
                          {mode === "approve" ? (
                            <QtyInput
                              value={qty[it.drugId] ?? ""}
                              onChange={(v) => setQty((q) => ({ ...q, [it.drugId]: v }))}
                              drug={d}
                              invalid={(parsed[it.drugId] ?? 0) > avail}
                              ariaLabel={`จำนวนที่อนุมัติ ${drugName(d)}`}
                            />
                          ) : (
                            <span className={cn(it.approvedQty !== it.requestedQty && "text-amber-600")}>{num(it.approvedQty ?? 0)}</span>
                          )}
                        </TableCell>
                      )}
                      {showShipped && <TableCell className="num text-right">{num(it.shippedQty ?? 0)}</TableCell>}
                      {(showReceived || mode === "receive") && (
                        <TableCell className="num text-right">
                          {mode === "receive" ? (
                            <QtyInput
                              value={qty[it.drugId] ?? ""}
                              onChange={(v) => setQty((q) => ({ ...q, [it.drugId]: v }))}
                              drug={d}
                              invalid={(parsed[it.drugId] ?? 0) !== (it.shippedQty ?? 0)}
                              ariaLabel={`จำนวนที่รับ ${drugName(d)}`}
                            />
                          ) : (
                            <span className={cn("font-medium", short ? "text-rose-600" : "text-emerald-600")}>
                              {num(it.receivedQty ?? 0)}
                              {short ? "" : <Check className="ml-1 inline size-3.5" />}
                            </span>
                          )}
                        </TableCell>
                      )}
                      {showShipped && (
                        <TableCell className="pr-5">
                          <div className="flex flex-wrap gap-1">
                            {(it.lots ?? []).map((l) => (
                              <span key={l.lotNo} className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-[10px]" title={l.expiryDate ? `หมดอายุ ${dateShort(l.expiryDate)}` : "ไม่มีข้อมูลวันหมดอายุ"}>
                                {l.lotNo} ×{num(l.qty)}
                              </span>
                            ))}
                            {!it.lots?.length && <span className="text-xs text-muted-foreground">-</span>}
                          </div>
                        </TableCell>
                      )}
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
            <TablePagination pagination={itemsPg} className="mt-auto px-5" />
            {mode === "view" && (
              <div className={cn("flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t px-5 py-2.5 text-xs text-muted-foreground", itemsPg.total <= PAGE_SIZE_OPTIONS[0] && "mt-auto")}>
                <span>
                  รวม {num(req.items.length)} รายการ · มูลค่า {baht(value)}
                </span>
                <span className="num">
                  ขอเบิก {num(req.items.reduce((s, it) => s + it.requestedQty, 0))}
                  {showApproved && ` · อนุมัติ ${num(req.items.reduce((s, it) => s + (it.approvedQty ?? 0), 0))}`}
                  {showShipped && ` · จัดส่ง ${num(req.items.reduce((s, it) => s + (it.shippedQty ?? 0), 0))}`}
                  {showReceived && ` · รับจริง ${num(req.items.reduce((s, it) => s + (it.receivedQty ?? 0), 0))}`}
                </span>
              </div>
            )}
            {mode !== "view" && (
              <div className="mt-auto grid gap-3 border-t bg-muted/20 px-5 py-4 sm:grid-cols-[1fr_auto] sm:items-end">
                <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder={mode === "approve" ? "หมายเหตุการอนุมัติ (ถ้ามี) เช่น ปรับลดจำนวนเนื่องจากสต็อกคลังจำกัด" : "หมายเหตุการรับ (ถ้ามี) เช่น กล่องชำรุด 1 กล่อง"} className="bg-card" />
                <div className="flex gap-2">
                  <Button variant="outline" onClick={() => setMode("view")}>
                    ยกเลิก
                  </Button>
                  {mode === "approve" ? (
                    <Button
                      disabled={Object.values(parsed).every((v) => v === 0) || listAddsBad}
                      onClick={() => {
                        commit((d) => approveRequisition(d, req.id, parsed, note.trim(), user.id, listAdds))
                        toast.success(`อนุมัติใบเบิก ${req.code} แล้ว`, { description: "แจ้งสาขาเรียบร้อย ขั้นต่อไป: จัดส่งยา" })
                      }}
                    >
                      <ShieldCheck /> ยืนยันอนุมัติ
                    </Button>
                  ) : (
                    <Button
                      onClick={() => {
                        commit((d) => receiveRequisition(d, req.id, parsed, note.trim(), user.id))
                        toast.success("รับยาเข้าสต็อกสาขาแล้ว", { description: `ใบเบิก ${req.code} เสร็จสมบูรณ์` })
                      }}
                    >
                      <PackageCheck /> ยืนยันรับยาเข้าสต็อก
                    </Button>
                  )}
                </div>
              </div>
            )}
          </div>

          {req.note && (
            <Panel title="หมายเหตุจากผู้ขอเบิก" icon={MessageSquareText}>
              <p className="text-sm leading-relaxed">{req.note}</p>
            </Panel>
          )}
        </div>

        <ColumnFill className="xl:min-h-[30rem]">
          <Panel title="ข้อมูลการเบิก" icon={ClipboardList} className="shrink-0">
            <dl className="space-y-3 text-sm">
              <div>
                <dt className="text-xs text-muted-foreground">สาขาที่ขอเบิก</dt>
                <dd className="mt-0.5 flex items-center gap-2 font-medium">
                  {from.name} <BranchTypeBadge type="sub" className="h-5 text-[10px]" />
                </dd>
                <dd className="text-xs text-muted-foreground">
                  {from.manager} · {from.phone}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">คลังที่จ่ายยา</dt>
                <dd className="mt-0.5 flex items-center gap-2 font-medium">
                  {to.name} <BranchTypeBadge type="main" className="h-5 text-[10px]" />
                </dd>
              </div>
              <div className="grid grid-cols-2 gap-3 border-t pt-3">
                <div>
                  <dt className="text-xs text-muted-foreground">จำนวนรายการ</dt>
                  <dd className="num font-semibold">{req.items.length}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">มูลค่า (ทุน)</dt>
                  <dd className="num font-semibold">{baht(value)}</dd>
                </div>
              </div>
            </dl>
          </Panel>

          <Panel title="ประวัติการดำเนินการ" icon={History} className="min-h-0 flex-1" bodyClassName="min-h-0 overflow-y-auto">
            <ol className="relative space-y-4 before:absolute before:top-2 before:bottom-2 before:left-[13px] before:w-px before:bg-border">
              {[...req.history].reverse().map((h, i) => {
                const meta =
                  h.status === "created"
                    ? { label: "สร้างใบเบิก", dot: "bg-slate-400", icon: ClipboardList }
                    : { label: REQ_STATUS[h.status].label, dot: REQ_STATUS[h.status].dot, icon: h.status === "shipped" ? Truck : h.status === "received" ? PackageCheck : h.status === "approved" ? ShieldCheck : X }
                const Icon = meta.icon
                return (
                  <li key={i} className="relative flex gap-3">
                    <div className={cn("relative z-10 grid size-7 shrink-0 place-items-center rounded-full text-white ring-4 ring-card", meta.dot)}>
                      <Icon className="size-3.5" />
                    </div>
                    <div className="min-w-0 flex-1 text-sm leading-tight">
                      <div className="font-medium">{meta.label}</div>
                      <div className="mt-0.5 text-xs text-muted-foreground">
                        {userName(db, h.by)} · {dateTime(h.at)}
                      </div>
                      {h.note && <div className="mt-1.5 rounded-lg bg-muted/60 px-2.5 py-1.5 text-xs">{h.note}</div>}
                    </div>
                  </li>
                )
              })}
            </ol>
          </Panel>
        </ColumnFill>
      </div>

      {/* reject / cancel */}
      <Dialog open={dialog === "reject" || dialog === "cancel"} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{dialog === "reject" ? "ไม่อนุมัติใบเบิก" : "ยกเลิกใบเบิก"} {req.code}</DialogTitle>
            <DialogDescription>{dialog === "reject" ? "ระบุเหตุผลเพื่อแจ้งให้สาขาทราบ" : "ใบเบิกที่ยกเลิกแล้วจะไม่สามารถดำเนินการต่อได้"}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-1.5">
            <Label htmlFor="reason">เหตุผล</Label>
            <Textarea id="reason" value={reason} onChange={(e) => setReason(e.target.value)} rows={3} placeholder={dialog === "reject" ? "เช่น สต็อกคลังกลางไม่เพียงพอ กรุณาเบิกใหม่สัปดาห์หน้า" : "เช่น สร้างรายการผิด"} />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialog(null)}>
              ปิด
            </Button>
            <Button
              variant="destructive"
              disabled={dialog === "reject" && !reason.trim()}
              onClick={() => {
                if (dialog === "reject") commit((d) => rejectRequisition(d, req.id, reason.trim(), user.id))
                else commit((d) => cancelRequisition(d, req.id, reason.trim(), user.id))
                toast(dialog === "reject" ? `ไม่อนุมัติ ${req.code}` : `ยกเลิก ${req.code} แล้ว`)
                setDialog(null)
              }}
            >
              {dialog === "reject" ? "ยืนยันไม่อนุมัติ" : "ยืนยันยกเลิก"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ship */}
      <ShipDialog req={req} open={dialog === "ship"} onOpenChange={(o) => !o && setDialog(null)} />
    </div>
  )
}

function Hint({ tone, children }: { tone: "amber" | "indigo" | "sky" | "slate"; children: React.ReactNode }) {
  const tones = {
    amber: "bg-amber-50 text-amber-800 ring-amber-200",
    indigo: "bg-indigo-50 text-indigo-800 ring-indigo-200",
    sky: "bg-sky-50 text-sky-800 ring-sky-200",
    slate: "bg-slate-50 text-slate-700 ring-slate-200",
  }
  return <div className={cn("no-print rounded-xl px-4 py-3 text-sm ring-1", tones[tone])}>{children}</div>
}
