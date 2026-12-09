"use client"

import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { useMemo, useState } from "react"
import { Building2, CheckCheck, ChevronsUpDown, FilterX, PackageCheck, Search, Send, X } from "lucide-react"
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
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Textarea } from "@/components/ui/textarea"
import { EmptyState, Forbidden, PageHeader, Pill } from "@/components/app/bits"
import { TablePagination } from "@/components/app/table-pagination"
import { DrugImage } from "@/components/drug/drug-image"
import { QtyHint, QtyInput, UnitPriceList } from "@/components/drug/qty"
import { useCurrent } from "@/hooks/use-current"
import { usePagination } from "@/hooks/use-pagination"
import { assignToBranch, type AssignResult } from "@/lib/actions"
import { drugName, drugSearchText, drugSub } from "@/lib/drug-meta"
import { num } from "@/lib/format"
import { mainBranchOf, pharmacyBranches } from "@/lib/selectors"
import { useDatabase, useDB } from "@/lib/store"
import type { Branch, Drug } from "@/lib/types"
import { cn } from "@/lib/utils"

type Scope = "central" | "missing" | "all"

export default function AssignPage() {
  const { can, pharmacy } = useCurrent()
  if (!can("central.assign")) return <Forbidden />
  if (!pharmacy) return <Forbidden message="ยังไม่ได้เลือกร้านยา" />
  return <Assign key={pharmacy.id} />
}

function Assign() {
  const db = useDatabase()
  const commit = useDB((s) => s.commit)
  const params = useSearchParams()
  const router = useRouter()
  const { pharmacy, user } = useCurrent()
  const main = mainBranchOf(db, pharmacy?.id)
  const subs = useMemo(
    () => pharmacyBranches(db, pharmacy?.id).filter((b) => b.type === "sub").sort((a, b) => a.code.localeCompare(b.code)),
    [db, pharmacy?.id]
  )
  const [branchIds, setBranchIds] = useState<string[]>(() => {
    const id = subs.find((b) => b.id === params.get("branch"))?.id ?? subs[0]?.id
    return id ? [id] : []
  })
  const targets = useMemo(() => subs.filter((b) => branchIds.includes(b.id)), [subs, branchIds])
  const n = targets.length
  const single = n === 1 ? targets[0] : undefined
  /** ?add=<drugId>: opened from a stock row, that drug starts chosen and searched for */
  const [preset] = useState(() => {
    const id = params.get("add")
    return id ? db.drugs.find((d) => d.id === id && d.pharmacyId === pharmacy?.id && d.active) : undefined
  })
  const [q, setQ] = useState(preset?.code ?? "")
  const [scope, setScope] = useState<Scope>(preset ? "all" : "central")
  const [form, setForm] = useState("all")
  /** chosen drugs → quantity text ("" = register only) */
  const [picked, setPicked] = useState<Map<string, string>>(() => (preset ? new Map([[preset.id, ""]]) : new Map()))
  const [confirming, setConfirming] = useState(false)
  const [note, setNote] = useState("")

  const drugs = useMemo(() => db.drugs.filter((d) => d.pharmacyId === pharmacy?.id && d.active), [db.drugs, pharmacy?.id])
  const qtyAt = useMemo(() => {
    const central = new Map<string, number>()
    /** drugId → total units across the selected branches */
    const branch = new Map<string, number>()
    const sel = new Set(branchIds)
    for (const l of db.lots) {
      if (l.qty <= 0) continue
      if (l.branchId === main?.id) central.set(l.drugId, (central.get(l.drugId) ?? 0) + l.qty)
      if (sel.has(l.branchId)) branch.set(l.drugId, (branch.get(l.drugId) ?? 0) + l.qty)
    }
    return { central, branch }
  }, [db.lots, main?.id, branchIds])
  /** drugs on the central warehouse's stock list: a stocking row there or stock on hand, even with 0 units */
  const centralIds = useMemo(() => {
    const s = new Set(qtyAt.central.keys())
    for (const i of db.branchItems) if (i.branchId === main?.id) s.add(i.drugId)
    return s
  }, [db.branchItems, main?.id, qtyAt])
  /** branchId → drugs that branch already carries (all sub-branches) */
  const carriedBy = useMemo(() => {
    const m = new Map<string, Set<string>>()
    for (const i of db.branchItems) {
      let s = m.get(i.branchId)
      if (!s) m.set(i.branchId, (s = new Set()))
      s.add(i.drugId)
    }
    return m
  }, [db.branchItems])
  /** drugId → how many of the selected branches do not carry it yet */
  const missingAt = (drugId: string) => targets.reduce((c, b) => c + (carriedBy.get(b.id)?.has(drugId) ? 0 : 1), 0)
  const forms = useMemo(() => [...new Set(drugs.map((d) => d.form))].filter(Boolean).sort((a, b) => a.localeCompare(b, "th")), [drugs])

  const list = useMemo(() => {
    const t = q.trim().toLowerCase()
    return drugs
      .filter((d) => {
        if (scope === "central" && !centralIds.has(d.id)) return false
        if (scope === "missing" && targets.every((b) => carriedBy.get(b.id)?.has(d.id))) return false
        if (form !== "all" && d.form !== form) return false
        return !t || drugSearchText(d).includes(t)
      })
      .sort((a, b) => a.code.localeCompare(b.code))
  }, [drugs, q, scope, form, centralIds, carriedBy, targets])
  const pg = usePagination(list, { pageSize: 20, resetKey: `${branchIds.join(",")}|${q}|${scope}|${form}` })

  const toggle = (d: Drug, on: boolean) =>
    setPicked((m) => {
      const n = new Map(m)
      if (on) n.set(d.id, n.get(d.id) ?? "")
      else n.delete(d.id)
      return n
    })
  const setQty = (id: string, v: string) => setPicked((m) => new Map(m).set(id, v.replace(/[^\d]/g, "")))
  const pageAll = pg.rows.length > 0 && pg.rows.every((d) => picked.has(d.id))
  const pageSome = pg.rows.some((d) => picked.has(d.id))

  /** qty is per branch: every selected branch receives that many units */
  const lines = [...picked.entries()].map(([drugId, v]) => ({ drugId, qty: Number(v) || 0 }))
  const over = lines.filter((l) => l.qty * n > (qtyAt.central.get(l.drugId) ?? 0))
  const totalUnits = lines.reduce((s, l) => s + l.qty, 0) * n
  const newOnes = lines.reduce((s, l) => s + missingAt(l.drugId), 0)
  const nothing = n === 0 || lines.every((l) => l.qty === 0 && missingAt(l.drugId) === 0)
  const dm = useMemo(() => new Map(drugs.map((d) => [d.id, d])), [drugs])
  const branchLabel = single ? single.shortName : `${num(n)} สาขา`

  const run = () => {
    if (!n) return
    const total: AssignResult = { added: 0, moved: 0, short: [] }
    let done = false
    commit((d) => {
      let next = d
      for (const b of targets) {
        const [db2, r] = assignToBranch(next, { branchId: b.id, items: lines, note: note.trim() || undefined }, user.id)
        next = db2
        total.added += r.added
        total.moved += r.moved
        total.short.push(...r.short)
      }
      done = true
      return next
    })
    if (done) {
      const goTo = single
      toast.success(`เพิ่มยาเข้า${branchLabel}แล้ว`, {
        description: `ลงทะเบียนยาใหม่ ${num(total.added)} รายการ · โอน ${num(total.moved)} หน่วย${total.short.length ? ` · ${total.short.length} รายการได้ไม่ครบ` : ""}`,
        action: goTo ? { label: "ดูสต็อกสาขา", onClick: () => router.push(`/inventory?branch=${goTo.id}`) } : undefined,
      })
    }
    setPicked(new Map())
    setNote("")
    setConfirming(false)
  }

  if (!main) return <Forbidden message="ร้านนี้ยังไม่มีคลังกลาง (สาขาประเภท main)" />
  if (!subs.length) return <Forbidden message="ร้านนี้ยังไม่มีสาขาย่อย" />

  return (
    <div className="space-y-5 pb-20">
      <PageHeader
        eyebrow={pharmacy?.name}
        title="เพิ่มยาเข้าสาขา"
        description={`เลือกยาจาก${main.shortName}เข้าสต็อกของสาขาได้ทันที ไม่ต้องส่งใบเบิก — เลือกได้หลายสาขาพร้อมกัน ใส่จำนวนเพื่อโอนยาจากคลังกลาง (จำนวนต่อสาขา) หรือเว้นว่างเพื่อเพิ่มรายการยาให้สาขาอย่างเดียว`}
      />

      <div className="panel space-y-3 p-4">
        <div className="flex flex-wrap items-end gap-4">
          <div className="grid gap-1.5">
            <Label className="text-xs text-muted-foreground">สาขาปลายทาง (เลือกได้หลายสาขา)</Label>
            <BranchMultiPicker branches={subs} value={branchIds} onChange={setBranchIds} carriedBy={carriedBy} />
          </div>
          <div className="flex flex-wrap gap-x-6 gap-y-1 pb-2 text-sm">
            {single && (
              <span className="text-muted-foreground">
                มียาในสาขา <b className="num text-foreground">{num(carriedBy.get(single.id)?.size ?? 0)}</b> รายการ
              </span>
            )}
            <span className="text-muted-foreground">
              ยาในสต็อกคลังกลาง <b className="num text-foreground">{num(centralIds.size)}</b> รายการ
              {centralIds.size > qtyAt.central.size && <> (มียอดคงเหลือ {num(qtyAt.central.size)})</>}
            </span>
            {single && (
              <Link href={`/inventory?branch=${single.id}`} className="text-primary hover:underline">
                ดูสต็อกของ{single.shortName}
              </Link>
            )}
          </div>
        </div>
        {n > 1 && (
          <div className="flex flex-wrap gap-1.5">
            {targets.map((b) => (
              <span key={b.id} className="inline-flex items-center gap-1 rounded-full bg-primary/10 py-0.5 pr-1 pl-2.5 text-xs text-primary">
                {b.shortName}
                <button
                  type="button"
                  aria-label={`เอา ${b.shortName} ออก`}
                  className="rounded-full p-0.5 hover:bg-primary/15"
                  onClick={() => setBranchIds((ids) => ids.filter((id) => id !== b.id))}
                >
                  <X className="size-3" />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="panel overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b p-2.5">
          <div className="relative min-w-[220px] flex-1">
            <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหาชื่อยา รหัส ประเภทยา หรือบาร์โค้ด…" className="h-9 border-none bg-muted/60 pl-9 shadow-none" />
          </div>
          <Select value={scope} onValueChange={(v) => setScope(v as Scope)}>
            <SelectTrigger className="h-9 w-[220px]" aria-label="ขอบเขต">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="central">ยาในสต็อกคลังกลาง</SelectItem>
              <SelectItem value="missing">{n > 1 ? "ยังไม่มีในบางสาขาที่เลือก" : "ยังไม่มีในสาขานี้"}</SelectItem>
              <SelectItem value="all">ยาทั้งหมดในรายการยา</SelectItem>
            </SelectContent>
          </Select>
          <Select value={form} onValueChange={setForm}>
            <SelectTrigger className="h-9 w-[170px]" aria-label="รูปแบบยา">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="max-h-80">
              <SelectItem value="all">ทุกรูปแบบ</SelectItem>
              {forms.map((f) => (
                <SelectItem key={f} value={f}>
                  {f}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {(q || form !== "all") && (
            <Button
              variant="ghost"
              className="h-9 text-muted-foreground"
              onClick={() => {
                setQ("")
                setForm("all")
              }}
            >
              <FilterX /> ล้าง
            </Button>
          )}
          {list.length > 0 && list.length <= 2000 && (
            <Button
              variant="outline"
              className="h-9"
              onClick={() =>
                setPicked((m) => {
                  const n = new Map(m)
                  for (const d of list) if (!n.has(d.id)) n.set(d.id, "")
                  return n
                })
              }
            >
              <CheckCheck /> เลือกทั้งหมดที่ตรงตัวกรอง ({num(list.length)})
            </Button>
          )}
        </div>

        {list.length === 0 ? (
          <EmptyState icon={Search} title="ไม่พบรายการยา" description="ลองเปลี่ยนคำค้นหาหรือขอบเขต" />
        ) : (
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40 text-xs">
                <TableHead className="w-10 pl-4">
                  <Checkbox
                    aria-label="เลือกทั้งหน้า"
                    checked={pageAll ? true : pageSome ? "indeterminate" : false}
                    onCheckedChange={(v) => pg.rows.forEach((d) => toggle(d, v === true))}
                  />
                </TableHead>
                <TableHead>รายการยา</TableHead>
                <TableHead className="text-right">ราคา/หน่วย</TableHead>
                <TableHead className="text-right">คลังกลาง</TableHead>
                <TableHead className="text-right">{n > 1 ? "ที่สาขา (รวม)" : "ที่สาขา"}</TableHead>
                <TableHead className="w-40 pr-4 text-center">{n > 1 ? "จำนวนที่โอน/สาขา" : "จำนวนที่โอน"}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {pg.rows.map((d) => {
                const on = picked.has(d.id)
                const central = qtyAt.central.get(d.id) ?? 0
                const here = qtyAt.branch.get(d.id) ?? 0
                const v = picked.get(d.id) ?? ""
                const need = (Number(v) || 0) * n
                const bad = on && need > central
                const missing = missingAt(d.id)
                return (
                  <TableRow key={d.id} className={cn(on && "bg-primary/[0.04]")}>
                    <TableCell className="pl-4">
                      <Checkbox checked={on} onCheckedChange={(c) => toggle(d, c === true)} aria-label={`เลือก ${drugName(d)}`} />
                    </TableCell>
                    <TableCell>
                      <div className="flex cursor-pointer items-center gap-3" onClick={() => toggle(d, !on)}>
                        <DrugImage drug={d} variant="thumb" className="size-9" />
                        <div className="min-w-0 max-w-[22rem] leading-tight">
                          <div className="truncate text-sm font-medium" title={drugName(d)}>{drugName(d)}</div>
                          <div
                            className="truncate text-[11px] text-muted-foreground"
                            title={[d.code, drugSub(d)].filter(Boolean).join(" · ")}
                          >
                            <span className="font-mono">{d.code}</span>
                            {drugSub(d) && <> · {drugSub(d)}</>}
                          </div>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="text-right text-xs">
                      <UnitPriceList drug={d} stacked />
                    </TableCell>
                    <TableCell className={cn("num text-right", central ? "font-medium" : "text-muted-foreground")}>
                      {num(central)} <span className="text-[11px] font-normal text-muted-foreground">{d.unit}</span>
                      <QtyHint qty={central} drug={d} />
                    </TableCell>
                    <TableCell className="text-right">
                      {n === 0 ? (
                        <span className="text-muted-foreground">-</span>
                      ) : missing === n ? (
                        <Pill className="bg-slate-50 text-slate-500 ring-slate-200">{n > 1 ? `ยังไม่มีทั้ง ${n} สาขา` : "ยังไม่มี"}</Pill>
                      ) : (
                        <div className="leading-tight">
                          <span className="num text-sm">{num(here)}</span>
                          {missing > 0 && <div className="text-[11px] text-muted-foreground">ยังไม่มี {num(missing)}/{num(n)} สาขา</div>}
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="pr-4">
                      <QtyInput
                        value={v}
                        disabled={!on || central === 0}
                        onChange={(val) => setQty(d.id, val)}
                        drug={d}
                        invalid={bad}
                        placeholder={central === 0 ? "ไม่มียอด" : on ? "0" : ""}
                        ariaLabel={`จำนวนที่โอน ${drugName(d)}`}
                      />
                      {bad && (
                        <div className="mt-0.5 text-center text-[11px] text-rose-600">
                          {n > 1 ? `รวม ${num(need)} เกินคงเหลือคลังกลาง` : "เกินคงเหลือคลังกลาง"}
                        </div>
                      )}
                      {!bad && on && n > 1 && need > 0 && <div className="mt-0.5 text-center text-[11px] text-muted-foreground">รวม {num(need)} {d.unit}</div>}
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        )}
        <TablePagination pagination={pg} />
      </div>

      {picked.size > 0 && (
        <div className="fixed inset-x-0 bottom-4 z-30 flex justify-center px-4">
          <div className="glass flex w-full max-w-3xl flex-wrap items-center gap-3 rounded-2xl px-4 py-3 shadow-xl ring-1 ring-slate-900/10">
            <PackageCheck className="size-5 text-primary" />
            <div className="flex-1 text-sm">
              เลือก <b className="num">{num(picked.size)}</b> รายการ{n > 1 && <> × <b className="num">{num(n)}</b> สาขา</>} · ยาใหม่ของสาขา <b className="num">{num(newOnes)}</b> · โอนรวม <b className="num">{num(totalUnits)}</b> หน่วย
              {over.length > 0 && <span className="ml-2 text-rose-600">({over.length} รายการเกินคงเหลือ)</span>}
              {n === 0 && <span className="ml-2 text-rose-600">(ยังไม่ได้เลือกสาขา)</span>}
            </div>
            <Button variant="ghost" size="sm" onClick={() => setPicked(new Map())}>
              <X /> ล้าง
            </Button>
            <Button size="sm" disabled={over.length > 0 || nothing} onClick={() => setConfirming(true)}>
              <Send /> เพิ่มเข้า{n ? branchLabel : "สาขา"}
            </Button>
          </div>
        </div>
      )}

      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent className="sm:max-w-lg">
          <AlertDialogHeader>
            <AlertDialogTitle>เพิ่มยาเข้า{branchLabel}?</AlertDialogTitle>
            <AlertDialogDescription>ไม่ต้องผ่านใบเบิก — สาขาจะเห็นยาในสต็อกทันที และได้รับการแจ้งเตือน</AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-3 text-sm">
            {n > 1 && (
              <div className="flex flex-wrap gap-1.5">
                {targets.map((b) => (
                  <span key={b.id} className="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs text-primary">
                    {b.shortName}
                  </span>
                ))}
              </div>
            )}
            <ul className="space-y-1">
              <li>
                ลงทะเบียนยาใหม่ให้สาขา <b className="num">{num(newOnes)}</b> รายการ{n > 1 && " (รวมทุกสาขา)"} (ใช้ราคาปัจจุบันของคลังกลาง)
              </li>
              <li>
                โอนยาจาก{main.shortName} <b className="num">{num(lines.filter((l) => l.qty > 0).length)}</b> รายการ{n > 1 && <> ให้สาขาละเท่ากัน</>} รวม <b className="num">{num(totalUnits)}</b> หน่วย
              </li>
            </ul>
            {lines.filter((l) => l.qty > 0).length > 0 && (
              <div className="max-h-40 overflow-y-auto rounded-lg bg-muted/50 px-3 py-2 text-xs">
                {lines
                  .filter((l) => l.qty > 0)
                  .map((l) => {
                    const d = dm.get(l.drugId)
                    return (
                      <div key={l.drugId} className="flex justify-between gap-3 py-0.5">
                        <span className="truncate">{d ? drugName(d) : l.drugId}</span>
                        <span className="num shrink-0">
                          {num(l.qty)} {d?.unit}
                          {n > 1 && (
                            <span className="text-muted-foreground">
                              {" "}× {num(n)} = {num(l.qty * n)}
                            </span>
                          )}
                        </span>
                      </div>
                    )
                  })}
              </div>
            )}
            <div className="grid gap-1.5">
              <Label htmlFor="assign-note" className="text-xs text-muted-foreground">
                หมายเหตุถึงสาขา (ไม่บังคับ)
              </Label>
              <Textarea id="assign-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>ยกเลิก</AlertDialogCancel>
            <AlertDialogAction onClick={run}>
              <Send /> ยืนยัน
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

function BranchMultiPicker({
  branches,
  value,
  onChange,
  carriedBy,
}: {
  branches: Branch[]
  value: string[]
  onChange: (ids: string[]) => void
  carriedBy: Map<string, Set<string>>
}) {
  const [q, setQ] = useState("")
  const sel = new Set(value)
  const t = q.trim().toLowerCase()
  const shown = branches.filter((b) => !t || `${b.shortName} ${b.name} ${b.code}`.toLowerCase().includes(t))
  const allOn = branches.length > 0 && branches.every((b) => sel.has(b.id))
  const label =
    value.length === 0
      ? "เลือกสาขา"
      : allOn
        ? `ทุกสาขา (${num(branches.length)})`
        : value.length === 1
          ? (branches.find((b) => b.id === value[0])?.shortName ?? "1 สาขา")
          : `${num(value.length)} สาขา`
  const toggle = (id: string, on: boolean) => onChange(branches.filter((b) => (b.id === id ? on : sel.has(b.id))).map((b) => b.id))

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" className={cn("h-10 w-[280px] justify-start font-normal", value.length === 0 && "text-muted-foreground")}>
          <Building2 className="text-muted-foreground" />
          <span className="flex-1 truncate text-left">{label}</span>
          <ChevronsUpDown className="text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[320px] p-0">
        {branches.length > 6 && (
          <div className="border-b p-2">
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหาสาขา…" className="h-8" />
          </div>
        )}
        <div className="flex items-center justify-between border-b px-3 py-1.5 text-xs">
          <span className="text-muted-foreground">
            เลือกแล้ว {num(value.length)}/{num(branches.length)}
          </span>
          <div className="flex gap-1">
            <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" disabled={allOn} onClick={() => onChange(branches.map((b) => b.id))}>
              เลือกทั้งหมด
            </Button>
            <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" disabled={value.length === 0} onClick={() => onChange([])}>
              ล้าง
            </Button>
          </div>
        </div>
        <div className="max-h-72 overflow-y-auto p-1">
          {shown.length === 0 ? (
            <div className="px-3 py-6 text-center text-xs text-muted-foreground">ไม่พบสาขา</div>
          ) : (
            shown.map((b) => (
              <label key={b.id} className="flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 text-sm hover:bg-muted">
                <Checkbox checked={sel.has(b.id)} onCheckedChange={(c) => toggle(b.id, c === true)} />
                <span className="min-w-0 flex-1 truncate">
                  {b.shortName} <span className="text-xs text-muted-foreground">({b.code})</span>
                </span>
                <span className="num shrink-0 text-[11px] text-muted-foreground">{num(carriedBy.get(b.id)?.size ?? 0)} ยา</span>
              </label>
            ))
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}
