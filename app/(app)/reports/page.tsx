"use client"

import { useMemo, useState } from "react"
import {
  ArrowLeftRight,
  Boxes,
  CalendarClock,
  CalendarRange,
  ClipboardList,
  Download,
  FileSpreadsheet,
  FilterX,
  Lock,
  PieChart,
  Printer,
  Search,
  SlidersHorizontal,
  TrendingDown,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { TablePagination } from "@/components/app/table-pagination"
import { SortableHead } from "@/components/app/sortable-head"
import { usePagination } from "@/hooks/use-pagination"
import { useSort, type SortValue } from "@/hooks/use-sort"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { BrandMark } from "@/components/app/brand"
import { PharmacyLogo } from "@/components/app/pharmacy-logo"
import { ChoiceCard, ChoiceGrid, EmptyState, Forbidden, PageHeader } from "@/components/app/bits"
import { useCurrent } from "@/hooks/use-current"
import { REQ_STATUS, STOCK_STATUS, TX_TYPES, type StockStatus } from "@/lib/constants"
import { addDaysIso, baht2, dateShort, dateTime, num, todayIso } from "@/lib/format"
import { buildReport, downloadCsv, EXPIRY_LEVELS, REPORT_FILTERS, REPORTS, type ColKind, type ExpiryLevel, type ReportKey, type ReportParams } from "@/lib/reports"
import { pharmacyBranches } from "@/lib/selectors"
import { useDatabase } from "@/lib/store"
import type { ReqStatus, TxType } from "@/lib/types"
import { cn } from "@/lib/utils"

const ICONS: Record<ReportKey, LucideIcon> = {
  stock: Boxes,
  movement: ArrowLeftRight,
  expiry: CalendarClock,
  low: TriangleAlert,
  requisitions: ClipboardList,
  valuation: PieChart,
  consumption: TrendingDown,
}
/** print/PDF renders at most this many rows; the screen pages through all of them */
const PRINT_LIMIT = 300

function fmt(v: string | number | null | undefined, kind?: ColKind) {
  if (v === null || v === undefined || v === "") return "-"
  switch (kind) {
    case "num":
      return typeof v === "number" ? (Number.isInteger(v) ? num(v) : v.toLocaleString("th-TH", { maximumFractionDigits: 1 })) : v
    case "baht":
      return baht2(Number(v))
    case "pct":
      return `${v}%`
    case "date":
      return dateShort(String(v))
    case "datetime":
      return dateTime(String(v))
    default:
      return String(v)
  }
}

export default function ReportsPage() {
  const { can } = useCurrent()
  if (!can("report.view")) return <Forbidden />
  return <Reports />
}

function Reports() {
  const db = useDatabase()
  const { branches: myBranches, branch, pharmacy, user, can, isMain } = useCurrent()
  // the main warehouse oversees the whole network, so it can report on every branch
  const branches = useMemo(
    () =>
      isMain
        ? pharmacyBranches(db, pharmacy?.id).sort((a, b) => (a.type === b.type ? a.code.localeCompare(b.code) : a.type === "main" ? -1 : 1))
        : myBranches,
    [isMain, db, pharmacy?.id, myBranches]
  )
  const multiBranch = branches.length > 1
  const [key, setKey] = useState<ReportKey>("stock")
  const [scope, setScope] = useState<string>(multiBranch ? "all" : branch?.id ?? "")
  const [from, setFrom] = useState(addDaysIso(-29))
  const [to, setTo] = useState(todayIso())
  const [txType, setTxType] = useState<TxType | "all">("all")
  const [q, setQ] = useState("")
  const [form, setForm] = useState<string>("all")
  const forms = useMemo(
    () => [...new Set(db.drugs.filter((d) => d.pharmacyId === pharmacy?.id && d.active).map((d) => d.form))].filter(Boolean).sort((a, b) => a.localeCompare(b, "th")),
    [db.drugs, pharmacy?.id]
  )
  const [stockStatus, setStockStatus] = useState<StockStatus | "all">("all")
  const [expiryLevel, setExpiryLevel] = useState<ExpiryLevel | "all">("all")
  const [reqStatus, setReqStatus] = useState<ReqStatus | "all">("all")
  const [priority, setPriority] = useState<"normal" | "urgent" | "all">("all")
  const canExport = can("report.export")
  const def = REPORTS[key]
  const fx = REPORT_FILTERS[key]

  const branchIds = useMemo(() => (scope === "all" ? branches.map((b) => b.id) : [scope]), [scope, branches])
  // only hand the builder the filters this report understands, so switching reports never hides rows silently
  const params: ReportParams = {
    branchIds,
    from,
    to,
    txType: key === "movement" ? txType : "all",
    q: fx.drug ? q : "",
    form: fx.drug ? form : "all",
    stockStatus: fx.stockStatus?.includes(stockStatus as StockStatus) ? stockStatus : "all",
    expiryLevel: fx.expiry ? expiryLevel : "all",
    reqStatus: fx.requisition ? reqStatus : "all",
    priority: fx.requisition ? priority : "all",
  }
  const paramsKey = JSON.stringify({ ...params, branchIds: scope })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const result = useMemo(() => buildReport(db, key, params), [db, key, paramsKey])
  // columns differ per report: every one sorts by its raw value (dates are ISO text, so they sort as text)
  const sort = useSort(
    result.rows,
    Object.fromEntries(result.columns.map((c) => [c.key, (r: (typeof result.rows)[number]): SortValue => r[c.key]]))
  )
  const rows = sort.rows
  const pg = usePagination(rows, { pageSize: 20, resetKey: `${key}|${paramsKey}|${sort.id}` })
  const pageEnd = pg.start + pg.pageSize
  const scopeLabel = scope === "all" ? "ทุกสาขา" : branches.find((b) => b.id === scope)?.name ?? ""
  const extraFilters = [
    ...(params.txType !== "all" ? [`ประเภท: ${TX_TYPES[params.txType].label}`] : []),
    ...(params.q?.trim() ? [`ค้นหา: "${params.q.trim()}"`] : []),
    ...(params.form && params.form !== "all" ? [`รูปแบบยา: ${params.form}`] : []),
    ...(params.stockStatus && params.stockStatus !== "all" ? [`สถานะ: ${STOCK_STATUS[params.stockStatus].label}`] : []),
    ...(params.expiryLevel && params.expiryLevel !== "all" ? [`ระดับ: ${EXPIRY_LEVELS[params.expiryLevel]}`] : []),
    ...(params.reqStatus && params.reqStatus !== "all" ? [`สถานะใบเบิก: ${REQ_STATUS[params.reqStatus].label}`] : []),
    ...(params.priority && params.priority !== "all" ? [`ความเร่งด่วน: ${params.priority === "urgent" ? "ด่วน" : "ปกติ"}`] : []),
  ]
  const filters = [`สาขา: ${scopeLabel}`, ...(def.usesRange ? [`ช่วงวันที่: ${dateShort(from)} – ${dateShort(to)}`] : []), ...extraFilters]
  const clearFilters = () => {
    setTxType("all")
    setQ("")
    setForm("all")
    setStockStatus("all")
    setExpiryLevel("all")
    setReqStatus("all")
    setPriority("all")
  }
  const generatedAt = new Date()

  const exportCsv = () => {
    const code = scope === "all" ? "ALL" : branches.find((b) => b.id === scope)?.code ?? "BR"
    downloadCsv(`${key}-${code}-${todayIso()}.csv`, { ...result, rows }, [
      [pharmacy?.name ?? "", `รายงาน${def.title}`],
      [filters.join(" | ")],
      [`ออกรายงานโดย ${user.name}`, dateTime(generatedAt)],
    ])
    toast.success("ดาวน์โหลดไฟล์ CSV แล้ว", { description: `${num(result.rows.length)} แถว` })
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="รายงาน"
        description="เลือกประเภทรายงาน กำหนดตัวกรอง ดูตัวอย่าง แล้วส่งออกเป็น CSV (Excel) หรือ PDF"
        actions={
          canExport ? (
            <>
              <Button variant="outline" className="h-9" onClick={() => window.print()} disabled={!result.rows.length}>
                <Printer /> พิมพ์ / PDF
              </Button>
              <Button className="h-9" onClick={exportCsv} disabled={!result.rows.length}>
                <Download /> ส่งออก CSV
              </Button>
            </>
          ) : (
            <Tooltip>
              <TooltipTrigger asChild>
                <span>
                  <Button variant="outline" className="h-9" disabled>
                    <Lock /> ส่งออกรายงาน
                  </Button>
                </span>
              </TooltipTrigger>
              <TooltipContent>บทบาทของคุณไม่มีสิทธิ์ส่งออกรายงาน</TooltipContent>
            </Tooltip>
          )
        }
      />

      {/* report types: one row across the page, so the document below gets the full width */}
      <ChoiceGrid label="ประเภทรายงาน" className="no-print">
        {(Object.keys(REPORTS) as ReportKey[]).map((k) => {
          const Icon = ICONS[k]
          return (
            <ChoiceCard
              key={k}
              icon={<Icon />}
              title={REPORTS[k].title}
              description={REPORTS[k].description}
              badge={REPORTS[k].usesRange ? <CalendarRange className="size-3.5" aria-label="กำหนดช่วงวันที่ได้" /> : undefined}
              active={k === key}
              onClick={() => setKey(k)}
            />
          )
        })}
      </ChoiceGrid>

      <div className="min-w-0 space-y-4">
        {/* filters */}
        <div className="panel no-print flex flex-wrap items-end gap-3 p-3.5">
          <div className="mr-1 flex items-center gap-2.5 self-center pr-3 sm:border-r">
            <div className="grid size-9 place-items-center rounded-xl bg-secondary text-primary">
              <SlidersHorizontal className="size-4" />
            </div>
            <div className="leading-tight">
              <div className="text-[13px] font-semibold">ตัวกรอง</div>
              <div className="text-[11px] text-muted-foreground">{def.title}</div>
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label className="text-xs text-muted-foreground">สาขา</Label>
            <Select value={scope} onValueChange={setScope} disabled={!multiBranch}>
              <SelectTrigger className="h-9 w-[320px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {multiBranch && <SelectItem value="all">ทุกสาขา ({branches.length})</SelectItem>}
                {branches.map((b) => (
                  <SelectItem key={b.id} value={b.id}>
                    {b.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {def.usesRange && (
            <>
              <div className="grid gap-1.5">
                <Label htmlFor="from" className="text-xs text-muted-foreground">ตั้งแต่วันที่</Label>
                <Input id="from" type="date" value={from} max={to} onChange={(e) => e.target.value && setFrom(e.target.value)} className="h-9 w-[160px]" />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="to" className="text-xs text-muted-foreground">ถึงวันที่</Label>
                <Input id="to" type="date" value={to} min={from} max={todayIso()} onChange={(e) => e.target.value && setTo(e.target.value)} className="h-9 w-[160px]" />
              </div>
              <div className="flex gap-1">
                {[7, 30, 45].map((d) => (
                  <Button
                    key={d}
                    variant={from === addDaysIso(-(d - 1)) && to === todayIso() ? "secondary" : "ghost"}
                    size="sm"
                    className="h-9"
                    onClick={() => {
                      setFrom(addDaysIso(-(d - 1)))
                      setTo(todayIso())
                    }}
                  >
                    {d} วัน
                  </Button>
                ))}
              </div>
            </>
          )}
          {key === "movement" && (
            <div className="grid gap-1.5">
              <Label className="text-xs text-muted-foreground">ประเภทรายการ</Label>
              <Select value={txType} onValueChange={(v) => setTxType(v as TxType | "all")}>
                <SelectTrigger className="h-9 w-[200px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">ทุกประเภท</SelectItem>
                  {Object.entries(TX_TYPES).map(([k, t]) => (
                    <SelectItem key={k} value={k}>
                      {t.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          {fx.drug && (
            <div className="grid gap-1.5">
              <Label className="text-xs text-muted-foreground">รูปแบบยา</Label>
              <Select value={form} onValueChange={setForm}>
                <SelectTrigger className="h-9 w-[220px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">ทุกรูปแบบ</SelectItem>
                  {forms.map((f) => (
                    <SelectItem key={f} value={f}>
                      {f}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          {fx.stockStatus && (
            <div className="grid gap-1.5">
              <Label className="text-xs text-muted-foreground">สถานะสต็อก</Label>
              <Select value={fx.stockStatus.includes(stockStatus as StockStatus) ? stockStatus : "all"} onValueChange={(v) => setStockStatus(v as StockStatus | "all")}>
                <SelectTrigger className="h-9 w-[160px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">ทุกสถานะ</SelectItem>
                  {fx.stockStatus.map((k) => (
                    <SelectItem key={k} value={k}>
                      <span className={cn("size-2 rounded-full", STOCK_STATUS[k].dot)} />
                      {STOCK_STATUS[k].label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          {fx.expiry && (
            <div className="grid gap-1.5">
              <Label className="text-xs text-muted-foreground">ระดับความเสี่ยง</Label>
              <Select value={expiryLevel} onValueChange={(v) => setExpiryLevel(v as ExpiryLevel | "all")}>
                <SelectTrigger className="h-9 w-[160px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">ทุกระดับ</SelectItem>
                  {Object.entries(EXPIRY_LEVELS).map(([k, label]) => (
                    <SelectItem key={k} value={k}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          {fx.requisition && (
            <>
              <div className="grid gap-1.5">
                <Label className="text-xs text-muted-foreground">สถานะใบเบิก</Label>
                <Select value={reqStatus} onValueChange={(v) => setReqStatus(v as ReqStatus | "all")}>
                  <SelectTrigger className="h-9 w-[170px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">ทุกสถานะ</SelectItem>
                    {Object.entries(REQ_STATUS).map(([k, st]) => (
                      <SelectItem key={k} value={k}>
                        <span className={cn("size-2 rounded-full", st.dot)} />
                        {st.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-1.5">
                <Label className="text-xs text-muted-foreground">ความเร่งด่วน</Label>
                <Select value={priority} onValueChange={(v) => setPriority(v as "normal" | "urgent" | "all")}>
                  <SelectTrigger className="h-9 w-[140px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">ทั้งหมด</SelectItem>
                    <SelectItem value="urgent">ด่วน</SelectItem>
                    <SelectItem value="normal">ปกติ</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </>
          )}
          {extraFilters.length > 0 && (
            <Button variant="ghost" className="h-9 text-muted-foreground" onClick={clearFilters}>
              <FilterX /> ล้างตัวกรอง ({extraFilters.length})
            </Button>
          )}
          {fx.drug && (
            <div className="ml-auto grid gap-1.5">
              <Label htmlFor="report-q" className="text-xs text-muted-foreground">ค้นหายา</Label>
              <div className="relative">
                <Search className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input id="report-q" value={q} onChange={(e) => setQ(e.target.value)} placeholder="ชื่อยา รหัส หรือบาร์โค้ด…" className="h-9 w-[260px] pl-8" />
              </div>
            </div>
          )}
        </div>

        {/* document */}
        <article className="panel print-area overflow-hidden">
          <header className="flex flex-wrap items-start justify-between gap-4 border-b bg-gradient-to-r from-indigo-50/80 via-white to-sky-50/60 px-5 py-4">
            <div className="flex items-center gap-3">
              {pharmacy ? <PharmacyLogo pharmacy={pharmacy} className="size-10 rounded-xl" /> : <BrandMark className="size-10" />}
              <div>
                <div className="text-xs text-muted-foreground">{pharmacy?.name}</div>
                <h2 className="text-lg font-semibold tracking-tight">รายงาน{def.title}</h2>
                <div className="text-xs text-muted-foreground">{filters.join(" · ")}</div>
              </div>
            </div>
            <div className="text-right text-xs text-muted-foreground">
              <div>ออกรายงาน {dateTime(generatedAt)}</div>
              <div>โดย {user.name}</div>
            </div>
          </header>

          <div className="grid grid-cols-2 gap-px border-b bg-border sm:grid-cols-4">
            {result.summary.map((s) => (
              <div key={s.label} className="bg-card px-5 py-3">
                <div className="text-xs text-muted-foreground">{s.label}</div>
                <div className="num mt-0.5 text-lg font-semibold">{fmt(s.value, s.kind)}</div>
              </div>
            ))}
          </div>

          {result.rows.length === 0 ? (
            <EmptyState icon={FileSpreadsheet} title="ไม่มีข้อมูล" description="ไม่พบข้อมูลตามตัวกรองที่เลือก" />
          ) : (
            <div className="overflow-x-auto">
              <Table className="text-[13px]">
                <TableHeader>
                  <TableRow className="bg-muted/40 text-xs">
                    <TableHead className="w-10 pl-5 text-right">#</TableHead>
                    {result.columns.map((c) => (
                      <SortableHead sort={sort} k={c.key} key={c.key} className={cn(["num", "baht", "pct"].includes(c.kind ?? "") && "text-right", "last:pr-5")}>
                        {c.label}
                      </SortableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.slice(0, Math.max(PRINT_LIMIT, pageEnd)).map((r, i) => {
                    const onPage = i >= pg.start && i < pageEnd
                    if (!onPage && i >= PRINT_LIMIT) return null
                    return (
                    // off-page rows stay in the DOM (hidden) so print/PDF still gets the full preview
                    <TableRow key={i} className={cn(!onPage && "hidden print:table-row", onPage && i >= PRINT_LIMIT && "print:hidden")}>
                      <TableCell className="num pl-5 text-right text-xs text-muted-foreground">{i + 1}</TableCell>
                      {result.columns.map((c) => {
                        const v = r[c.key]
                        return (
                          <TableCell
                            key={c.key}
                            className={cn(
                              "last:pr-5",
                              ["num", "baht", "pct"].includes(c.kind ?? "") && "num text-right",
                              c.kind === "mono" && "font-mono text-xs",
                              c.kind === "num" && typeof v === "number" && v < 0 && "text-rose-600",
                              c.key === "note" && "max-w-[220px] truncate text-muted-foreground"
                            )}
                          >
                            {fmt(v, c.kind)}
                          </TableCell>
                        )
                      })}
                    </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
              <TablePagination pagination={pg} unit="แถว" className="px-5" />
            </div>
          )}
          <footer className="flex flex-wrap items-center justify-between gap-2 border-t px-5 py-2.5 text-xs text-muted-foreground">
            <span>
              {result.rows.length > PRINT_LIMIT ? (
                <>
                  ทั้งหมด {num(result.rows.length)} แถว
                  <span className="hidden print:inline"> · ฉบับพิมพ์แสดง {num(PRINT_LIMIT)} แถวแรก</span>
                  <span className="print:hidden"> · พิมพ์/PDF แสดง {num(PRINT_LIMIT)} แถวแรก</span> · ไฟล์ CSV มีข้อมูลครบทุกแถว
                </>
              ) : (
                `ทั้งหมด ${num(result.rows.length)} แถว`
              )}
            </span>
            <span>PharmaHub WMS · ข้อมูลสาธิต</span>
          </footer>
        </article>
      </div>
    </div>
  )
}
