"use client"

import Link from "next/link"
import { useMemo, useState } from "react"
import { ArrowDownRight, ArrowUpRight, CheckCircle2, ClipboardCheck, RefreshCw, Search, Sparkles, Tag } from "lucide-react"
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
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsBadge, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { BranchTypeBadge, EmptyState, Forbidden, PageHeader, Panel, Pill, StatCard } from "@/components/app/bits"
import { TablePagination } from "@/components/app/table-pagination"
import { SortableHead } from "@/components/app/sortable-head"
import { DrugImage } from "@/components/drug/drug-image"
import { useBranchParam } from "@/hooks/use-branch-param"
import { useCurrent } from "@/hooks/use-current"
import { usePagination } from "@/hooks/use-pagination"
import { useSort } from "@/hooks/use-sort"
import { acceptBranchPrices } from "@/lib/actions"
import { priceDiffs, type PriceDiff } from "@/lib/central"
import { drugName, drugSearchText, uomLabel } from "@/lib/drug-meta"
import { baht2, dateShort, dateTime, num } from "@/lib/format"
import { userName } from "@/lib/selectors"
import { useDatabase, useDB } from "@/lib/store"
import { cn } from "@/lib/utils"

type DiffFilter = "all" | "up" | "down" | "new"

const keyOf = (d: PriceDiff) => `${d.drug.id}|${d.uom}`
const kindOf = (d: PriceDiff): Exclude<DiffFilter, "all"> => (d.current === null ? "new" : d.next > d.current ? "up" : "down")

export default function PricesPage() {
  const { can, branch } = useCurrent()
  if (!can("price.review")) return <Forbidden />
  if (!branch) return <Forbidden message="ยังไม่ได้เลือกสาขา" />
  if (branch.type === "main") return <Forbidden message="ราคาสาขาใช้กับสาขาย่อย — เลือกสาขาย่อยจากตัวเลือกสาขาด้านบน" />
  return <Prices key={branch.id} />
}

function Prices() {
  useBranchParam()
  const db = useDatabase()
  const commit = useDB((s) => s.commit)
  const { branch, user } = useCurrent()
  const b = branch!
  const diffs = useMemo(() => priceDiffs(db, b.id), [db, b.id])
  const [reviewing, setReviewing] = useState(false)
  const [filter, setFilter] = useState<DiffFilter>("all")
  const [q, setQ] = useState("")
  /** lines left out of the update (everything is selected by default) */
  const [skip, setSkip] = useState<Set<string>>(new Set())
  const [confirming, setConfirming] = useState(false)

  const counts = { all: diffs.length, up: 0, down: 0, new: 0 }
  for (const d of diffs) counts[kindOf(d)]++

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase()
    return diffs
      .filter((d) => (filter === "all" || kindOf(d) === filter) && (!t || drugSearchText(d.drug).includes(t)))
      .sort((a, b2) => {
        const pa = a.current ? Math.abs(a.next - a.current) / a.current : Infinity
        const pb = b2.current ? Math.abs(b2.next - b2.current) / b2.current : Infinity
        return pb - pa || a.drug.code.localeCompare(b2.drug.code)
      })
  }, [diffs, filter, q])
  const sort = useSort(shown, {
    name: (d) => drugName(d.drug),
    uom: (d) => uomLabel(d.drug, d.uom),
    current: (d) => d.current,
    next: (d) => d.next,
    diff: (d) => (d.current ? ((d.next - d.current) / d.current) * 100 : undefined),
    start: (d) => d.startDate,
  })
  const pg = usePagination(sort.rows, { pageSize: 20, resetKey: `${filter}|${q}|${sort.id}` })
  const chosen = diffs.filter((d) => !skip.has(keyOf(d)))
  const pageAll = pg.rows.length > 0 && pg.rows.every((d) => !skip.has(keyOf(d)))
  const pageSome = pg.rows.some((d) => !skip.has(keyOf(d)))
  const setOn = (ds: PriceDiff[], on: boolean) =>
    setSkip((s) => {
      const n = new Set(s)
      for (const d of ds) {
        if (on) n.delete(keyOf(d))
        else n.add(keyOf(d))
      }
      return n
    })

  const update = () => {
    const lines = chosen.map((d) => ({ drugId: d.drug.id, uom: d.uom, price: d.next }))
    commit((d) => acceptBranchPrices(d, b.id, lines, user.id))
    toast.success(`อัปเดตราคา ${num(lines.length)} รายการแล้ว`, { description: `${b.shortName} ใช้ราคาใหม่ตั้งแต่ตอนนี้` })
    setConfirming(false)
    setSkip(new Set())
    setReviewing(false)
  }

  // prices the branch uses now
  const { drugs, branchPrices } = db
  const mine = useMemo(() => {
    const dm = new Map(drugs.map((d) => [d.id, d]))
    return branchPrices.flatMap((p) => {
      const drug = p.branchId === b.id ? dm.get(p.drugId) : undefined
      return drug ? [{ p, drug }] : []
    }).sort((x, y) => x.drug.code.localeCompare(y.drug.code) || x.p.uom.localeCompare(y.p.uom))
  }, [drugs, branchPrices, b.id])
  const [mq, setMq] = useState("")
  const mineShown = mine.filter((x) => !mq.trim() || drugSearchText(x.drug).includes(mq.trim().toLowerCase()))
  const mineSort = useSort(mineShown, {
    name: (x) => drugName(x.drug),
    uom: (x) => uomLabel(x.drug, x.p.uom),
    price: (x) => x.p.price,
    updated: (x) => new Date(x.p.updatedAt),
  })
  const minePg = usePagination(mineSort.rows, { resetKey: `${mq}|${mineSort.id}` })

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={
          <span className="flex items-center gap-2">
            <BranchTypeBadge type={b.type} className="h-5 text-[10px]" /> {b.name}
          </span>
        }
        title="ตรวจสอบราคายา"
        description="เมื่อคลังกลางเปลี่ยนราคา สาขาต้องตรวจสอบความต่างของราคาแต่ละรายการก่อน แล้วจึงกดอัปเดตเป็นราคาใหม่"
      />

      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <StatCard icon={ClipboardCheck} tone={counts.all ? "amber" : "emerald"} label="รอตรวจสอบ" value={num(counts.all)} unit="รายการ" hint={counts.all ? "ราคาคลังกลางต่างจากราคาสาขา" : "ราคาสาขาตรงกับคลังกลาง"} />
        <StatCard icon={ArrowUpRight} tone="rose" label="ราคาขึ้น" value={num(counts.up)} unit="รายการ" />
        <StatCard icon={ArrowDownRight} tone="sky" label="ราคาลง" value={num(counts.down)} unit="รายการ" />
        <StatCard icon={Sparkles} tone="violet" label="ยังไม่มีราคาสาขา" value={num(counts.new)} unit="รายการ" hint="ยาที่ได้รับจากใบเบิกหรือหน่วยขายใหม่" />
      </div>

      {diffs.length === 0 ? (
        <div className="panel">
          <EmptyState icon={CheckCircle2} title="ไม่มีราคาที่ต้องตรวจสอบ" description={`ราคาของ${b.shortName}ตรงกับราคาปัจจุบันของคลังกลางทุกรายการ`} />
        </div>
      ) : !reviewing ? (
        <div className="panel flex flex-wrap items-center gap-4 p-5">
          <div className="grid size-12 place-items-center rounded-2xl bg-amber-50 text-amber-600">
            <Tag className="size-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="font-semibold">ราคายาจากคลังกลางมีการเปลี่ยนแปลง {num(counts.all)} รายการ</div>
            <p className="text-sm text-muted-foreground">ราคาของสาขาจะยังไม่เปลี่ยนจนกว่าจะตรวจสอบและกดอัปเดต</p>
          </div>
          <Button onClick={() => setReviewing(true)}>
            <ClipboardCheck /> ตรวจสอบราคา
          </Button>
        </div>
      ) : (
        <section className="panel overflow-hidden">
          <div className="flex flex-wrap items-center gap-2 border-b p-2.5">
            <Tabs value={filter} onValueChange={(v) => setFilter(v as DiffFilter)}>
              <TabsList>
                <TabsTrigger value="all">ทั้งหมด <TabsBadge>{num(counts.all)}</TabsBadge></TabsTrigger>
                <TabsTrigger value="up">ราคาขึ้น <TabsBadge tone="rose" muted={!counts.up}>{num(counts.up)}</TabsBadge></TabsTrigger>
                <TabsTrigger value="down">ราคาลง <TabsBadge tone="sky" muted={!counts.down}>{num(counts.down)}</TabsBadge></TabsTrigger>
                <TabsTrigger value="new">ยังไม่มีราคา <TabsBadge tone="violet" muted={!counts.new}>{num(counts.new)}</TabsBadge></TabsTrigger>
              </TabsList>
            </Tabs>
            <div className="relative min-w-50 flex-1">
              <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหายา…" className="h-9 border-none bg-muted/60 pl-9 shadow-none" />
            </div>
          </div>
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40 text-xs">
                <TableHead className="w-10 pl-4">
                  <Checkbox aria-label="เลือกทั้งหน้า" checked={pageAll ? true : pageSome ? "indeterminate" : false} onCheckedChange={(v) => setOn(pg.rows, v === true)} />
                </TableHead>
                <SortableHead sort={sort} k="name">รายการยา</SortableHead>
                <SortableHead sort={sort} k="uom">หน่วย</SortableHead>
                <SortableHead sort={sort} k="current" className="text-right">ราคาสาขาปัจจุบัน</SortableHead>
                <SortableHead sort={sort} k="next" className="text-right">ราคาใหม่ (คลังกลาง)</SortableHead>
                <SortableHead sort={sort} k="diff" className="text-right">ส่วนต่าง</SortableHead>
                <SortableHead sort={sort} k="start" className="pr-4">มีผลตั้งแต่</SortableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {pg.rows.map((d) => {
                const on = !skip.has(keyOf(d))
                const kind = kindOf(d)
                const diff = d.current === null ? null : d.next - d.current
                const pct = d.current ? (diff! / d.current) * 100 : null
                return (
                  <TableRow key={keyOf(d)} className={cn(!on && "opacity-55")}>
                    <TableCell className="pl-4">
                      <Checkbox checked={on} onCheckedChange={(v) => setOn([d], v === true)} aria-label={`เลือก ${drugName(d.drug)}`} />
                    </TableCell>
                    <TableCell>
                      <Link href={`/drugs/${d.drug.id}`} className="flex items-center gap-3">
                        <DrugImage drug={d.drug} variant="thumb" className="size-9" />
                        <div className="min-w-0 leading-tight">
                          <div className="truncate text-sm font-medium hover:text-primary">{drugName(d.drug)}</div>
                          <div className="font-mono text-[11px] text-muted-foreground">{d.drug.code}</div>
                        </div>
                      </Link>
                    </TableCell>
                    <TableCell className="text-xs">{uomLabel(d.drug, d.uom)}</TableCell>
                    <TableCell className="num text-right text-sm">{d.current === null ? <span className="text-muted-foreground">ยังไม่มี</span> : baht2(d.current)}</TableCell>
                    <TableCell className="num text-right text-sm font-semibold">{baht2(d.next)}</TableCell>
                    <TableCell className="text-right">
                      {kind === "new" ? (
                        <Pill className="bg-violet-50 text-violet-700 ring-violet-200">ราคาแรก</Pill>
                      ) : (
                        <span className={cn("num inline-flex items-center gap-0.5 text-sm font-medium", kind === "up" ? "text-rose-600" : "text-sky-600")}>
                          {kind === "up" ? <ArrowUpRight className="size-3.5" /> : <ArrowDownRight className="size-3.5" />}
                          {diff! > 0 ? "+" : ""}
                          {baht2(diff!)}
                          <span className="text-xs font-normal">({pct! > 0 ? "+" : ""}{pct!.toFixed(1)}%)</span>
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="pr-4 text-xs text-muted-foreground">{d.startDate ? dateShort(d.startDate) : "-"}</TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
          <TablePagination pagination={pg} />
          <div className="flex flex-col-reverse gap-2 border-t bg-muted/40 px-5 py-3 sm:flex-row sm:items-center sm:justify-between">
            <span className="text-xs text-muted-foreground">
              เลือกอัปเดต {num(chosen.length)} จาก {num(diffs.length)} รายการ — รายการที่ไม่เลือกจะคงราคาเดิมไว้และยังรอตรวจสอบ
            </span>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setReviewing(false)}>
                ปิด
              </Button>
              <Button disabled={!chosen.length} onClick={() => setConfirming(true)}>
                <RefreshCw /> อัปเดตราคา {chosen.length > 0 && `(${num(chosen.length)})`}
              </Button>
            </div>
          </div>
        </section>
      )}

      <Panel title="ราคาที่สาขาใช้อยู่" description={`${num(mine.length)} รายการ`} icon={Tag} bodyClassName="px-0 pb-1">
        <div className="px-5 pb-3">
          <div className="relative max-w-md">
            <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={mq} onChange={(e) => setMq(e.target.value)} placeholder="ค้นหายา…" className="h-9 border-none bg-muted/60 pl-9 shadow-none" />
          </div>
        </div>
        {mineShown.length === 0 ? (
          <EmptyState icon={Tag} title="ยังไม่มีราคาสาขา" description="ราคาจะถูกกำหนดเมื่อคลังกลางเพิ่มยาเข้าสาขา หรือเมื่อกดอัปเดตราคา" className="py-8" />
        ) : (
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40 text-xs">
                <SortableHead sort={mineSort} k="name" className="pl-5">รายการยา</SortableHead>
                <SortableHead sort={mineSort} k="uom">หน่วย</SortableHead>
                <SortableHead sort={mineSort} k="price" className="text-right">ราคา</SortableHead>
                <SortableHead sort={mineSort} k="updated" className="pr-5">อัปเดตล่าสุด</SortableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {minePg.rows.map(({ p, drug }) => (
                <TableRow key={p.id} className="text-sm">
                  <TableCell className="pl-5">
                    <Link href={`/drugs/${drug.id}`} className="hover:text-primary">
                      {drugName(drug)}
                    </Link>
                    <div className="font-mono text-[11px] text-muted-foreground">{drug.code}</div>
                  </TableCell>
                  <TableCell className="text-xs">{uomLabel(drug, p.uom)}</TableCell>
                  <TableCell className="num text-right font-medium">{baht2(p.price)}</TableCell>
                  <TableCell className="pr-5 text-xs text-muted-foreground">
                    {dateTime(p.updatedAt)} · {userName(db, p.updatedBy)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        <TablePagination pagination={minePg} className="px-5" />
      </Panel>

      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>อัปเดตราคา {num(chosen.length)} รายการ?</AlertDialogTitle>
            <AlertDialogDescription>
              {b.shortName}จะใช้ราคาใหม่ของคลังกลางสำหรับรายการที่เลือก (ราคาขึ้น {num(chosen.filter((d) => kindOf(d) === "up").length)} · ราคาลง{" "}
              {num(chosen.filter((d) => kindOf(d) === "down").length)} · ราคาแรก {num(chosen.filter((d) => kindOf(d) === "new").length)})
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>ยกเลิก</AlertDialogCancel>
            <AlertDialogAction onClick={update}>
              <RefreshCw /> อัปเดตราคา
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
