"use client"

import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { useMemo, useState } from "react"
import { AlertCircle, ArrowLeft, CheckCircle2, Download, FileUp, History, Search, TriangleAlert } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsBadge, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { EmptyState, Forbidden, PageHeader, Pill, StatCard } from "@/components/app/bits"
import { TablePagination } from "@/components/app/table-pagination"
import { SortableHead } from "@/components/app/sortable-head"
import { ImportStatusPill, KIND_ICON, downloadIssues, syncText } from "@/components/central/import-parts"
import { useCurrent } from "@/hooks/use-current"
import { usePagination } from "@/hooks/use-pagination"
import { useSort } from "@/hooks/use-sort"
import { IMPORT_KINDS } from "@/lib/constants"
import { dateMed, dateTime, num } from "@/lib/format"
import { branchMap, userName } from "@/lib/selectors"
import { useDatabase } from "@/lib/store"
import type { ImportKind, ImportLog } from "@/lib/types"
import { cn } from "@/lib/utils"

export default function ImportHistoryPage() {
  const { can, pharmacy } = useCurrent()
  if (!can("central.import")) return <Forbidden />
  if (!pharmacy) return <Forbidden message="ยังไม่ได้เลือกร้านยา" />
  return <ImportHistory key={pharmacy.id} />
}

function ImportHistory() {
  const db = useDatabase()
  const router = useRouter()
  const params = useSearchParams()
  const { pharmacy } = useCurrent()
  const [kind, setKind] = useState<ImportKind | "all">("all")
  const [status, setStatus] = useState<ImportLog["status"] | "all">("all")
  const openId = params.get("log")

  const logs = useMemo(() => db.importLogs.filter((l) => l.pharmacyId === pharmacy?.id), [db.importLogs, pharmacy?.id])
  const shown = logs.filter((l) => (kind === "all" || l.kind === kind) && (status === "all" || l.status === status))
  const bm = branchMap(db.branches)
  const sort = useSort(shown, {
    at: (l) => new Date(l.at),
    kind: (l) => IMPORT_KINDS[l.kind].label,
    file: (l) => l.fileName,
    status: (l) => ({ success: 0, partial: 1, failed: 2 })[l.status],
    total: (l) => l.total,
    created: (l) => l.created,
    updated: (l) => l.updated,
    unchanged: (l) => l.unchanged,
    skipped: (l) => l.skipped,
    by: (l) => userName(db, l.by),
  })
  const pg = usePagination(sort.rows, { resetKey: `${kind}|${status}|${sort.id}` })
  const open = logs.find((l) => l.id === openId) ?? null
  const setOpen = (id: string | null) => router.replace(id ? `/central/history?log=${id}` : "/central/history", { scroll: false })

  const latest = (k: ImportKind) => logs.find((l) => l.kind === k)

  if (open) return <LogDetail key={open.id} log={open} onBack={() => setOpen(null)} />

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={pharmacy?.name}
        title="ประวัติการนำเข้า"
        description="ผลการอัปโหลดไฟล์ทุกครั้ง: นำเข้าได้กี่รายการ รายการไหนนำเข้าไม่ได้ และเพราะอะไร"
        actions={
          <Button className="h-9" asChild>
            <Link href="/central/import">
              <FileUp /> นำเข้าไฟล์
            </Link>
          </Button>
        }
      />

      <div className="grid gap-4 md:grid-cols-3">
        {(["drugs", "prices", "stock"] as const).map((k) => {
          const l = latest(k)
          return (
            <StatCard
              key={k}
              icon={KIND_ICON[k]}
              tone={!l ? "slate" : l.status === "success" ? "emerald" : l.status === "partial" ? "amber" : "rose"}
              label={IMPORT_KINDS[k].label}
              value={l ? num(l.created + l.updated) : "-"}
              unit={l ? "รายการ" : undefined}
              hint={l ? `ล่าสุด ${dateTime(l.at)}` : "ยังไม่เคยนำเข้า"}
              note={l ? (l.status === "failed" ? "ไม่สำเร็จ" : `ข้าม ${num(l.skipped)} · ไม่เปลี่ยน ${num(l.unchanged)}`) : undefined}
              href={l ? `/central/history?log=${l.id}` : undefined}
            />
          )
        })}
      </div>

      <div className="panel overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b p-2.5">
          <Select value={kind} onValueChange={(v) => setKind(v as ImportKind | "all")}>
            <SelectTrigger className="h-9 w-[200px]" aria-label="ประเภทไฟล์">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">ทุกประเภทไฟล์</SelectItem>
              {(Object.keys(IMPORT_KINDS) as ImportKind[]).map((k) => (
                <SelectItem key={k} value={k}>
                  {IMPORT_KINDS[k].label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={status} onValueChange={(v) => setStatus(v as ImportLog["status"] | "all")}>
            <SelectTrigger className="h-9 w-[180px]" aria-label="ผลการนำเข้า">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">ทุกผลการนำเข้า</SelectItem>
              <SelectItem value="success">สำเร็จ</SelectItem>
              <SelectItem value="partial">สำเร็จบางส่วน</SelectItem>
              <SelectItem value="failed">ไม่สำเร็จ</SelectItem>
            </SelectContent>
          </Select>
          <span className="ml-auto px-2 text-xs text-muted-foreground">{num(shown.length)} ครั้ง</span>
        </div>
        {shown.length === 0 ? (
          <EmptyState icon={History} title="ยังไม่มีประวัติการนำเข้า" description="อัปโหลดไฟล์ข้อมูลยา ราคายา หรือ stock ยา ที่หน้านำเข้าข้อมูล" />
        ) : (
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40 text-xs">
                <SortableHead sort={sort} k="at" className="pl-5">วันเวลา</SortableHead>
                <SortableHead sort={sort} k="kind">ประเภท</SortableHead>
                <SortableHead sort={sort} k="file">ไฟล์</SortableHead>
                <SortableHead sort={sort} k="status">ผล</SortableHead>
                <SortableHead sort={sort} k="total" className="text-right">แถว</SortableHead>
                <SortableHead sort={sort} k="created" className="text-right">ใหม่</SortableHead>
                <SortableHead sort={sort} k="updated" className="text-right">อัปเดต</SortableHead>
                <SortableHead sort={sort} k="unchanged" className="text-right">ไม่เปลี่ยน</SortableHead>
                <SortableHead sort={sort} k="skipped" className="text-right">ข้าม</SortableHead>
                <SortableHead sort={sort} k="by" className="pr-5">ผู้นำเข้า</SortableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {pg.rows.map((l) => {
                const Icon = KIND_ICON[l.kind]
                return (
                  <TableRow key={l.id} className="cursor-pointer text-sm" onClick={() => setOpen(l.id)}>
                    <TableCell className="pl-5 text-xs whitespace-nowrap">{dateTime(l.at)}</TableCell>
                    <TableCell className="text-xs">
                      <span className="inline-flex items-center gap-1.5">
                        <Icon className="size-3.5 text-primary" /> {IMPORT_KINDS[l.kind].label}
                      </span>
                    </TableCell>
                    <TableCell className="max-w-[260px] truncate text-xs" title={l.fileName}>
                      {l.fileName}
                      {l.kind === "stock" && l.branchId && <span className="text-muted-foreground"> → {bm.get(l.branchId)?.shortName}</span>}
                      {l.branchPrices?.length ? (
                        <span className="text-muted-foreground"> · สาขา {l.branchPrices.map((b) => bm.get(b.branchId)?.shortName ?? "-").join(", ")}</span>
                      ) : null}
                    </TableCell>
                    <TableCell>
                      <ImportStatusPill status={l.status} />
                    </TableCell>
                    <TableCell className="num text-right">{num(l.total)}</TableCell>
                    <TableCell className="num text-right text-emerald-700">{num(l.created)}</TableCell>
                    <TableCell className="num text-right text-indigo-700">{num(l.updated)}</TableCell>
                    <TableCell className="num text-right text-muted-foreground">{num(l.unchanged)}</TableCell>
                    <TableCell className={cn("num text-right", l.skipped ? "font-medium text-rose-600" : "text-muted-foreground")}>{num(l.skipped)}</TableCell>
                    <TableCell className="pr-5 text-xs">{userName(db, l.by)}</TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        )}
        <TablePagination pagination={pg} unit="ครั้ง" className="px-5" />
      </div>
    </div>
  )
}

function LogDetail({ log, onBack }: { log: ImportLog; onBack: () => void }) {
  const db = useDatabase()
  const bm = branchMap(db.branches)
  const [level, setLevel] = useState<"all" | "error" | "warning">(log.skipped ? "error" : "all")
  const [q, setQ] = useState("")
  const [reason, setReason] = useState<string | null>(null)
  const errors = log.issues.filter((i) => i.level === "error").length
  const warnings = log.issues.length - errors

  const reasons = useMemo(() => {
    const m = new Map<string, { message: string; level: "error" | "warning"; count: number }>()
    for (const i of log.issues) {
      const k = `${i.level}|${i.message}`
      const g = m.get(k) ?? { message: i.message, level: i.level, count: 0 }
      g.count++
      m.set(k, g)
    }
    return [...m.values()].sort((a, b) => (a.level === b.level ? b.count - a.count : a.level === "error" ? -1 : 1))
  }, [log.issues])

  const rows = log.issues.filter((i) => {
    if (level !== "all" && i.level !== level) return false
    if (reason && i.message !== reason) return false
    const t = q.trim().toLowerCase()
    return !t || `${i.code} ${i.name}`.toLowerCase().includes(t)
  })
  const sort = useSort(rows, {
    row: (i) => i.row,
    code: (i) => i.code,
    name: (i) => i.name,
    message: (i) => i.message,
  })
  const pg = usePagination(sort.rows, { pageSize: 20, resetKey: `${level}|${q}|${reason}|${sort.id}` })
  const Icon = KIND_ICON[log.kind]

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={
          <button type="button" onClick={onBack} className="inline-flex items-center gap-1 hover:text-primary">
            <ArrowLeft className="size-3.5" /> ประวัติการนำเข้า
          </button>
        }
        title={
          <span className="flex flex-wrap items-center gap-2">
            <Icon className="size-6 text-primary" /> {IMPORT_KINDS[log.kind].label}
            <ImportStatusPill status={log.status} />
          </span>
        }
        description={
          <span className="break-all">
            {log.fileName} · {dateTime(log.at)} · โดย {userName(db, log.by)}
            {log.location && ` · Location ${log.location}`}
            {log.reportDate && ` · ข้อมูล ณ ${dateMed(log.reportDate)}`}
            {log.branchPrices?.length
              ? ` · สาขา: ${log.branchPrices.map((b) => syncText(bm.get(b.branchId)?.shortName, b)).join(" · ")}`
              : ""}
          </span>
        }
        actions={
          <Button variant="outline" className="h-9" onClick={onBack}>
            <ArrowLeft /> กลับ
          </Button>
        }
      />

      <div className="space-y-5">
        {log.error ? (
          <div className="flex items-start gap-2 rounded-xl bg-rose-50 p-3 text-sm text-rose-700 ring-1 ring-rose-200">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            <div>
              <div className="font-medium">ไม่ได้นำเข้าข้อมูล</div>
              {log.error}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {[
              { label: "แถวในไฟล์", value: log.total, cls: "" },
              { label: "สร้างใหม่", value: log.created, cls: "text-emerald-600" },
              { label: "อัปเดต", value: log.updated, cls: "text-indigo-600" },
              { label: "ไม่เปลี่ยนแปลง", value: log.unchanged, cls: "text-slate-500" },
              { label: "นำเข้าไม่ได้", value: log.skipped, cls: "text-rose-600" },
            ].map((t) => (
              <div key={t.label} className="panel px-4 py-3">
                <div className="text-xs text-muted-foreground">{t.label}</div>
                <div className={cn("num text-2xl font-semibold", t.cls)}>{num(t.value)}</div>
              </div>
            ))}
          </div>
        )}

        {!log.error && log.issues.length === 0 && (
          <div className="flex items-center gap-2 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-700 ring-1 ring-emerald-200">
            <CheckCircle2 className="size-4" /> ทุกแถวนำเข้าได้ ไม่พบปัญหา
          </div>
        )}

        {reasons.length > 0 && (
          <div className="panel p-4">
            <div className="mb-2 flex items-center gap-1.5 text-sm font-semibold">
              <TriangleAlert className="size-3.5 text-amber-600" /> สรุปปัญหา
            </div>
            <ul className="space-y-1">
              {reasons.map((r) => (
                <li key={r.level + r.message}>
                  <button
                    type="button"
                    onClick={() => {
                      setReason(reason === r.message ? null : r.message)
                      setLevel(r.level)
                    }}
                    className={cn("flex w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-sm transition hover:bg-muted", reason === r.message && "bg-muted ring-1 ring-border")}
                  >
                    <Pill className={r.level === "error" ? "bg-rose-50 text-rose-700 ring-rose-200" : "bg-amber-50 text-amber-700 ring-amber-200"}>
                      {r.level === "error" ? "นำเข้าไม่ได้" : "คำเตือน"}
                    </Pill>
                    <span className="flex-1">{r.message}</span>
                    <span className="num font-semibold">{num(r.count)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {log.issues.length > 0 && (
          <div className="panel overflow-hidden">
            <div className="flex flex-wrap items-center gap-2 border-b p-2.5">
              <Tabs
                value={level}
                onValueChange={(v) => {
                  setLevel(v as "all" | "error" | "warning")
                  setReason(null)
                }}
              >
                <TabsList>
                  <TabsTrigger value="all">ทั้งหมด <TabsBadge>{num(log.issues.length)}</TabsBadge></TabsTrigger>
                  <TabsTrigger value="error">นำเข้าไม่ได้ <TabsBadge tone="rose" muted={!errors}>{num(errors)}</TabsBadge></TabsTrigger>
                  <TabsTrigger value="warning">คำเตือน <TabsBadge tone="amber" muted={!warnings}>{num(warnings)}</TabsBadge></TabsTrigger>
                </TabsList>
              </Tabs>
              <div className="relative min-w-50 flex-1">
                <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหารหัสหรือชื่อ…" className="h-9 border-none bg-muted/60 pl-9 shadow-none" />
              </div>
              <Button variant="outline" className="h-9" onClick={() => downloadIssues(log.fileName, log.issues)}>
                <Download /> Excel
              </Button>
            </div>
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/40 text-xs">
                  <SortableHead sort={sort} k="row" className="w-20 pl-5">แถว</SortableHead>
                  <SortableHead sort={sort} k="code" className="w-32">รหัสยา</SortableHead>
                  <SortableHead sort={sort} k="name">ชื่อ</SortableHead>
                  <SortableHead sort={sort} k="message" className="pr-5">ปัญหา</SortableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pg.rows.map((i, n) => (
                  <TableRow key={`${i.row}-${n}`} className="text-sm">
                    <TableCell className="num pl-5 text-muted-foreground">{i.row}</TableCell>
                    <TableCell className="font-mono">{i.code || "-"}</TableCell>
                    <TableCell className="max-w-md truncate" title={i.name}>
                      {i.name || "-"}
                    </TableCell>
                    <TableCell className={cn("pr-5", i.level === "error" ? "text-rose-700" : "text-amber-700")}>
                      {i.message}
                      {i.detail && <span className="text-muted-foreground"> ({i.detail})</span>}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <TablePagination pagination={pg} unit="แถว" className="px-5" />
          </div>
        )}
      </div>
    </div>
  )
}
