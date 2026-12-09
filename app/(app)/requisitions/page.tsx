"use client"

import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { useMemo, useState } from "react"
import { ClipboardList, Clock, PackageCheck, Plus, Search, ShieldCheck, Truck, Zap } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHeader, TableRow } from "@/components/ui/table"
import { TablePagination } from "@/components/app/table-pagination"
import { SortableHead } from "@/components/app/sortable-head"
import { usePagination } from "@/hooks/use-pagination"
import { useSort } from "@/hooks/use-sort"
import { REQ_STATUS_RANK } from "@/lib/constants"
import { Tabs, TabsBadge, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { EmptyState, Forbidden, PageHeader, Pill, ReqStatusPill, StatCard } from "@/components/app/bits"
import { ReqStepper } from "@/components/requisition/req-stepper"
import { useBranchParam } from "@/hooks/use-branch-param"
import { useCurrent } from "@/hooks/use-current"
import { baht, dateShort, num, timeAgo } from "@/lib/format"
import { branchMap, reqValue, userName } from "@/lib/selectors"
import { useDatabase } from "@/lib/store"

type Tab = "all" | "pending" | "approved" | "shipped" | "received" | "closed"
const TABS: Tab[] = ["all", "pending", "approved", "shipped", "received", "closed"]

export default function RequisitionsPage() {
  const { can, branch } = useCurrent()
  if (!can("requisition.view")) return <Forbidden />
  if (!branch) return <Forbidden message="ยังไม่ได้เลือกสาขา" />
  return <Requisitions key={branch.id} />
}

function Requisitions() {
  useBranchParam()
  const db = useDatabase()
  const params = useSearchParams()
  const router = useRouter()
  const { branch, isMain: atMainBranch, isSystem, can, pharmacy } = useCurrent()
  // Super Admin sees every requisition of the pharmacy, like the central warehouse does
  const isMain = atMainBranch || isSystem
  const b = branch!
  const [tab, setTab] = useState<Tab>(TABS.find((t) => t === params.get("status")) ?? "all")
  const [q, setQ] = useState("")
  const [from, setFrom] = useState("all")
  const [since] = useState(() => Date.now() - 30 * 86400000)
  const bm = branchMap(db.branches)

  const scoped = useMemo(
    () =>
      db.requisitions
        .filter((r) => r.pharmacyId === pharmacy?.id && (isSystem || (isMain ? r.toBranchId === b.id : r.fromBranchId === b.id)))
        .sort((x, y) => y.createdAt.localeCompare(x.createdAt)),
    [db.requisitions, pharmacy?.id, isMain, isSystem, b.id]
  )

  const count = (t: Tab) =>
    t === "all" ? scoped.length : t === "closed" ? scoped.filter((r) => r.status === "rejected" || r.status === "cancelled").length : scoped.filter((r) => r.status === t).length

  const list = scoped.filter((r) => {
    if (tab === "closed" ? !(r.status === "rejected" || r.status === "cancelled") : tab !== "all" && r.status !== tab) return false
    if (from !== "all" && r.fromBranchId !== from) return false
    const s = q.trim().toLowerCase()
    if (s && !`${r.code} ${bm.get(r.fromBranchId)?.name ?? ""} ${userName(db, r.createdBy)}`.toLowerCase().includes(s)) return false
    return true
  })
  const sort = useSort(list, {
    code: (r) => new Date(r.createdAt),
    who: (r) => (isMain ? bm.get(r.fromBranchId)?.shortName : userName(db, r.createdBy)),
    items: (r) => r.items.length,
    value: (r) => reqValue(db, r),
    progress: (r) => new Date(r.updatedAt),
    status: (r) => REQ_STATUS_RANK[r.status],
  })
  const pg = usePagination(sort.rows, { resetKey: `${b.id}|${tab}|${from}|${q}|${sort.id}` })

  const receivedThisMonth = scoped.filter((r) => r.status === "received" && new Date(r.updatedAt).getTime() >= since)
  const subs = db.branches.filter((x) => x.pharmacyId === pharmacy?.id && x.type === "sub")
  const tabLabel: Record<Tab, string> = { all: "ทั้งหมด", pending: "รออนุมัติ", approved: "รอจัดส่ง", shipped: "กำลังจัดส่ง", received: "รับแล้ว", closed: "ปิด/ยกเลิก" }

  return (
    <div className="space-y-5">
      <PageHeader
        title="ใบเบิกยา"
        description={isSystem ? "ใบเบิกยาทุกสาขา · Super Admin สร้าง อนุมัติ จัดส่ง และรับยาได้เองในหน้าใบเบิก" : isMain ? "คำขอเบิกยาจากสาขาย่อย: อนุมัติ จัดสรรล็อต (FEFO) และจัดส่ง" : `ใบเบิกยาของ${b.shortName} ส่งถึงคลังกลาง`}
        actions={
          (!isMain || isSystem) &&
          can("requisition.create") && (
            <Button className="h-9" asChild>
              <Link href="/requisitions/new">
                <Plus /> สร้างใบเบิกยา
              </Link>
            </Button>
          )
        }
      />

      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <StatCard icon={Clock} tone="amber" label="รออนุมัติ" value={num(count("pending"))} unit="ใบ" hint={`ด่วน ${scoped.filter((r) => r.status === "pending" && r.priority === "urgent").length} ใบ`} />
        <StatCard icon={ShieldCheck} tone="indigo" label="อนุมัติแล้ว รอจัดส่ง" value={num(count("approved"))} unit="ใบ" />
        <StatCard icon={Truck} tone="sky" label="อยู่ระหว่างจัดส่ง" value={num(count("shipped"))} unit="ใบ" />
        <StatCard icon={PackageCheck} tone="emerald" label="รับยาแล้ว 30 วัน" value={num(receivedThisMonth.length)} unit="ใบ" hint={`มูลค่า ${baht(receivedThisMonth.reduce((s, r) => s + reqValue(db, r), 0))}`} />
      </div>

      <div className="panel overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b p-2.5">
          <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)}>
            <TabsList>
              {TABS.map((t) => (
                <TabsTrigger key={t} value={t}>
                  {tabLabel[t]}
                  <TabsBadge tone="amber" muted={t !== "pending" || count(t) === 0}>{count(t)}</TabsBadge>
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
          <div className="relative ml-auto min-w-[200px] flex-1 sm:max-w-[260px]">
            <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหาเลขที่ใบเบิก / ผู้ขอ…" className="h-9 border-none bg-muted/60 pl-9 shadow-none" />
          </div>
          {isMain && (
            <Select value={from} onValueChange={setFrom}>
              <SelectTrigger className="h-9 w-[170px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">ทุกสาขา</SelectItem>
                {subs.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.shortName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>

        {list.length === 0 ? (
          <EmptyState icon={ClipboardList} title="ไม่มีใบเบิกยา" description="ไม่พบใบเบิกในสถานะนี้" />
        ) : (
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40 text-xs">
                <SortableHead sort={sort} k="code" className="pl-4">เลขที่ใบเบิก</SortableHead>
                <SortableHead sort={sort} k="who">{isMain ? "สาขาที่ขอเบิก" : "ผู้ขอเบิก"}</SortableHead>
                <SortableHead sort={sort} k="items" className="w-20 text-right">รายการ</SortableHead>
                <SortableHead sort={sort} k="value" className="w-28 text-right">มูลค่า</SortableHead>
                <SortableHead sort={sort} k="progress" className="hidden w-[300px] pl-6 lg:table-cell">ความคืบหน้า</SortableHead>
                <SortableHead sort={sort} k="status" className="w-px whitespace-nowrap pr-4 text-right">สถานะ</SortableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {pg.rows.map((r) => (
                <TableRow key={r.id} className="cursor-pointer" onClick={() => router.push(`/requisitions/${r.id}`)}>
                  <TableCell className="pl-4">
                    <div className="flex items-center gap-2">
                      <Link href={`/requisitions/${r.id}`} className="font-mono text-sm font-semibold text-primary hover:underline" onClick={(e) => e.stopPropagation()}>
                        {r.code}
                      </Link>
                      {r.priority === "urgent" && (
                        <Pill className="h-5 bg-rose-50 px-1.5 text-[10px] text-rose-700 ring-rose-200">
                          <Zap className="size-3" /> ด่วน
                        </Pill>
                      )}
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      {dateShort(r.createdAt)} · {timeAgo(r.updatedAt)}
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="text-sm font-medium">{isMain ? bm.get(r.fromBranchId)?.shortName : userName(db, r.createdBy)}</div>
                    <div className="text-[11px] text-muted-foreground">{isMain ? userName(db, r.createdBy) : `ถึง ${bm.get(r.toBranchId)?.shortName}`}</div>
                  </TableCell>
                  <TableCell className="num text-right">{r.items.length}</TableCell>
                  <TableCell className="num text-right text-sm">{baht(reqValue(db, r))}</TableCell>
                  <TableCell className="hidden py-3 pl-6 lg:table-cell">
                    <ReqStepper req={r} compact />
                  </TableCell>
                  <TableCell className="whitespace-nowrap pr-4 text-right">
                    <ReqStatusPill status={r.status} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        <TablePagination pagination={pg} unit="ใบ" />
      </div>
    </div>
  )
}
