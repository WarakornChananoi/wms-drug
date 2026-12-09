"use client"

import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { Fragment, useMemo, useRef, useState } from "react"
import {
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Download,
  FileSpreadsheet,
  FlaskConical,
  FileText,
  History,
  Info,
  Loader2,
  Search,
  TriangleAlert,
  Upload,
  X,
} from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsBadge, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { EmptyState, Forbidden, PageHeader, Pill } from "@/components/app/bits"
import { TablePagination } from "@/components/app/table-pagination"
import { SortableHead } from "@/components/app/sortable-head"
import { ImportStatusPill, KIND_ICON, downloadIssues, syncText } from "@/components/central/import-parts"
import { SampleFiles } from "@/components/central/sample-files"
import { BranchMultiPicker } from "@/components/central/branch-multi-picker"
import { useCurrent } from "@/hooks/use-current"
import { usePagination } from "@/hooks/use-pagination"
import { useSort } from "@/hooks/use-sort"
import { applyImport, failedLog, planImport, planPriceSummary, type BranchPriceSync, type Grid, type ImportPlan, type PlanRow } from "@/lib/central"
import { IMPORT_KINDS } from "@/lib/constants"
import { baht2, dateTime, num } from "@/lib/format"
import { uomLabel } from "@/lib/drug-meta"
import { mainBranchOf, pharmacyBranches } from "@/lib/selectors"
import { readGrid } from "@/lib/spreadsheet"
import { useDatabase, useDB } from "@/lib/store"
import type { Branch, ImportKind, ImportLog } from "@/lib/types"
import { cn } from "@/lib/utils"

const KINDS: ImportKind[] = ["drugs", "prices", "stock"]

/**
 * Templates: copies of the real exports (same sheet layout, header rows and styles) with three
 * real example drugs — built by scripts/make-sample-files.py into public/templates/.
 */
const TEMPLATE_FILE: Record<ImportKind, string> = { drugs: "template_list", prices: "template_price", stock: "template_stock" }

type RowFilter = "all" | "new" | "update" | "same" | "error" | "warning"

const ROW_STATUS: Record<PlanRow["status"], { label: string; className: string }> = {
  new: { label: "สร้างใหม่", className: "bg-emerald-50 text-emerald-700 ring-emerald-200" },
  update: { label: "อัปเดต", className: "bg-indigo-50 text-indigo-700 ring-indigo-200" },
  same: { label: "ไม่เปลี่ยนแปลง", className: "bg-slate-100 text-slate-600 ring-slate-200" },
  error: { label: "นำเข้าไม่ได้", className: "bg-rose-50 text-rose-700 ring-rose-200" },
}

export default function CentralImportPage() {
  const { can, pharmacy } = useCurrent()
  if (!can("central.import")) return <Forbidden />
  if (!pharmacy) return <Forbidden message="ยังไม่ได้เลือกร้านยา" />
  return <CentralImport key={pharmacy.id} />
}

interface Loaded {
  kind: ImportKind
  grid: Grid
  plan: ImportPlan
}

function CentralImport() {
  const db = useDatabase()
  const commit = useDB((s) => s.commit)
  const router = useRouter()
  const params = useSearchParams()
  const { pharmacy, user } = useCurrent()
  const ph = pharmacy!
  const main = mainBranchOf(db, ph.id)
  const subs = useMemo(() => pharmacyBranches(db, ph.id).filter((b) => b.type === "sub").sort((a, b) => a.code.localeCompare(b.code)), [db, ph.id])
  const branchName = useMemo(() => new Map(db.branches.map((b) => [b.id, b.shortName])), [db.branches])
  /** sub branches whose prices follow the central prices of the imported drugs right away; none = central store only */
  const [branchIds, setBranchIds] = useState<string[]>([])
  const targets = useMemo(() => branchIds.filter((id) => subs.some((b) => b.id === id)), [branchIds, subs])
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [busy, setBusy] = useState<ImportKind | null>(null)
  const [done, setDone] = useState<ImportLog | null>(null)
  const highlight = KINDS.find((k) => k === params.get("kind"))

  const last = useMemo(() => {
    const m = new Map<ImportKind, ImportLog>()
    for (const l of db.importLogs) if (l.pharmacyId === ph.id && !m.has(l.kind)) m.set(l.kind, l)
    return m
  }, [db.importLogs, ph.id])
  const drugCount = useMemo(() => db.drugs.filter((d) => d.pharmacyId === ph.id && d.active).length, [db.drugs, ph.id])

  const onFile = async (kind: ImportKind, file?: File) => {
    if (!file) return
    if (!/\.(csv|txt|xlsx|xls|xlsm)$/i.test(file.name)) return toast.error("รองรับเฉพาะไฟล์ .csv, .xlsx หรือ .xls")
    setBusy(kind)
    setDone(null)
    try {
      const grid = await readGrid(file)
      const plan = planImport(db, kind, grid, ph.id)
      if (plan.fatal) {
        // keep a record of files that could not be read as this kind at all
        const log = failedLog(plan, user.id)
        commit((d) => ({ ...d, importLogs: [log, ...d.importLogs] }))
      }
      setLoaded({ kind, grid, plan })
    } catch (e) {
      toast.error(`อ่านไฟล์ไม่สำเร็จ: ${(e as Error).message ?? e}`)
    } finally {
      setBusy(null)
    }
  }

  const preview = useMemo<BranchPriceSync[] | null>(() => {
    if (!loaded || loaded.plan.fatal || !targets.length) return null
    return applyImport(db, loaded.plan, { userId: user.id, branchIds: targets }).log.branchPrices ?? []
  }, [db, loaded, targets, user.id])

  const confirm = () => {
    if (!loaded) return
    let log: ImportLog | null = null
    // plan again on the data as it is now, in case it changed since the preview
    commit((d) => {
      const plan = planImport(d, loaded.kind, loaded.grid, ph.id)
      const res = applyImport(d, plan, { userId: user.id, branchIds: targets })
      log = res.log
      return res.db
    })
    const l = log as ImportLog | null
    if (!l) return
    const synced = l.branchPrices?.length ? ` · สาขา: ${l.branchPrices.map((s) => syncText(branchName.get(s.branchId), s)).join(", ")}` : ""
    toast.success(`นำเข้า${IMPORT_KINDS[l.kind].label}แล้ว`, {
      description: `สร้างใหม่ ${num(l.created)} · อัปเดต ${num(l.updated)} · ข้าม ${num(l.skipped)} รายการ${synced}`,
    })
    setDone(l)
    setLoaded(null)
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={pharmacy?.name}
        title="นำเข้าข้อมูลคลังกลาง"
        description={`อัปโหลดไฟล์ CSV หรือ Excel เข้าคลังกลาง${main ? ` (${main.shortName})` : ""} — อัปโหลดซ้ำจะอัปเดตข้อมูลเดิมตามรหัสยา`}
        actions={
          <>
            <Button variant="outline" className="h-9" onClick={() => document.getElementById("samples")?.scrollIntoView({ behavior: "smooth" })}>
              <FlaskConical /> ไฟล์ตัวอย่าง
            </Button>
            <Button variant="outline" className="h-9" asChild>
              <Link href="/central/history">
                <History /> ประวัติการนำเข้า
              </Link>
            </Button>
          </>
        }
      />

      {done && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800 ring-1 ring-emerald-200">
          <CheckCircle2 className="size-5 shrink-0" />
          <span className="flex-1">
            นำเข้า <b>{IMPORT_KINDS[done.kind].label}</b> จากไฟล์ {done.fileName} แล้ว — สร้างใหม่ {num(done.created)} · อัปเดต {num(done.updated)} · ไม่เปลี่ยนแปลง{" "}
            {num(done.unchanged)} · ข้าม {num(done.skipped)} รายการ
            {done.branchPrices?.length ? (
              <>
                {" "}— สาขา: {done.branchPrices.map((s) => syncText(branchName.get(s.branchId), s)).join(" · ")}
              </>
            ) : null}
          </span>
          <Button size="sm" variant="outline" className="bg-white" onClick={() => router.push(`/central/history?log=${done.id}`)}>
            ดูรายละเอียด
          </Button>
          {done.kind === "drugs" && (
            <Button size="sm" variant="outline" className="bg-white" asChild>
              <Link href="/inventory">ไปหน้าสต็อกยา</Link>
            </Button>
          )}
          {done.kind === "stock" && (
            <Button size="sm" variant="outline" className="bg-white" asChild>
              <Link href="/central/assign">เพิ่มยาเข้าสาขา</Link>
            </Button>
          )}
        </div>
      )}

      {subs.length > 0 && (
        <section className="panel flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold">อัปเดตราคาสาขาด้วย</div>
            <p className="text-xs text-pretty text-muted-foreground">
              {targets.length
                ? "นำเข้าแล้ว ราคาของสาขาที่เลือกจะเท่ากับราคาคลังกลางทันที ไม่ต้องรอสาขายืนยัน — ไฟล์ข้อมูลยาจะเพิ่มยาเข้าสต็อกยาของสาขาด้วย (ยอด 0) ไฟล์ราคาและ stock ปรับเฉพาะยาที่สาขามี"
                : "ไม่เลือก = อัปเดตเฉพาะคลังกลาง — สาขาย่อยตรวจสอบและยืนยันราคาใหม่เองที่หน้าราคายา"}
            </p>
          </div>
          <BranchMultiPicker branches={subs} value={targets} onChange={setBranchIds} placeholder="ไม่เลือก (เฉพาะคลังกลาง)" />
        </section>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        {KINDS.map((kind, i) => (
          <KindCard
            key={kind}
            step={i + 1}
            kind={kind}
            last={last.get(kind)}
            busy={busy === kind}
            active={loaded?.kind === kind || (!loaded && highlight === kind)}
            blocked={kind !== "drugs" && drugCount === 0 ? "นำเข้าไฟล์ข้อมูลยาก่อน" : kind === "stock" && !main ? "ร้านนี้ยังไม่มีคลังกลาง (สาขาประเภท main)" : null}
            onFile={(f) => onFile(kind, f)}
          />
        ))}
      </div>

      {loaded && (
        <Review
          key={loaded.plan.fileName + loaded.kind}
          loaded={loaded}
          branches={subs.filter((b) => targets.includes(b.id))}
          preview={preview}
          onCancel={() => setLoaded(null)}
          onConfirm={confirm}
        />
      )}

      <SampleFiles />
    </div>
  )
}

function KindCard({
  step,
  kind,
  last,
  busy,
  active,
  blocked,
  onFile,
}: {
  step: number
  kind: ImportKind
  last?: ImportLog
  busy: boolean
  active: boolean
  blocked: string | null
  onFile: (f?: File) => void
}) {
  const ref = useRef<HTMLInputElement>(null)
  const [drag, setDrag] = useState(false)
  const Icon = KIND_ICON[kind]
  const k = IMPORT_KINDS[kind]
  return (
    <section
      onDragOver={(e) => {
        e.preventDefault()
        setDrag(true)
      }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        e.preventDefault()
        setDrag(false)
        if (!blocked) onFile(e.dataTransfer.files?.[0])
      }}
      className={cn("panel flex flex-col p-4 transition", active && "ring-2 ring-primary/60", drag && "bg-primary/5 ring-2 ring-primary")}
    >
      <div className="flex items-start gap-3">
        <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-secondary text-primary">
          <Icon className="size-5" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-[11px] font-medium text-muted-foreground">ไฟล์ที่ {step}</div>
          <h2 className="text-[15px] font-semibold tracking-tight">{k.label}</h2>
          <p className="mt-0.5 text-xs text-pretty text-muted-foreground">{k.description}</p>
        </div>
      </div>

      <div className="mt-3 rounded-xl bg-muted/50 px-3 py-2 text-xs">
        {last ? (
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">นำเข้าล่าสุด {dateTime(last.at)}</span>
              <ImportStatusPill status={last.status} />
            </div>
            <div className="truncate" title={last.fileName}>
              {last.fileName}
            </div>
            {last.status !== "failed" && (
              <div className="num text-muted-foreground">
                ใหม่ {num(last.created)} · อัปเดต {num(last.updated)} · ข้าม {num(last.skipped)}
              </div>
            )}
          </div>
        ) : (
          <span className="text-muted-foreground">ยังไม่เคยนำเข้า</span>
        )}
      </div>

      <div className="mt-auto flex flex-wrap gap-2 pt-3">
        <Button className="h-9 flex-1" disabled={!!blocked || busy} onClick={() => ref.current?.click()}>
          {busy ? <Loader2 className="animate-spin" /> : <Upload />} เลือกไฟล์
        </Button>
        {(["xlsx", "csv"] as const).map((ext) => (
          <Button
            key={ext}
            variant="outline"
            size="icon"
            className="size-9"
            title={`แบบฟอร์ม ${ext === "xlsx" ? "Excel" : "CSV"} — รูปแบบเดียวกับไฟล์จากระบบต้นทาง พร้อมตัวอย่างข้อมูลจริง 3 รายการ`}
            aria-label={`ดาวน์โหลดแบบฟอร์ม ${ext === "xlsx" ? "Excel" : "CSV"}`}
            asChild
          >
            <a href={`/templates/${TEMPLATE_FILE[kind]}.${ext}`} download={`แบบฟอร์ม_${IMPORT_KINDS[kind].file}.${ext}`}>
              {ext === "xlsx" ? <FileSpreadsheet className="text-emerald-600" /> : <FileText className="text-sky-600" />}
            </a>
          </Button>
        ))}
      </div>
      {blocked ? (
        <p className="mt-2 text-[11px] text-amber-700">{blocked}</p>
      ) : (
        <p className="mt-2 text-[11px] text-muted-foreground">คลิกหรือลากไฟล์มาวาง · .csv .xlsx .xls (อ่านชีตแรก)</p>
      )}
      <input
        ref={ref}
        type="file"
        accept=".csv,.xlsx,.xls,.xlsm,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
        className="hidden"
        onChange={(e) => {
          onFile(e.target.files?.[0])
          e.target.value = ""
        }}
      />
    </section>
  )
}

/** sort order for the review's ผลการตรวจ column: problems first */
const STATUS_RANK: Record<PlanRow["status"], number> = { error: 0, new: 1, update: 2, same: 3 }

function Review({
  loaded,
  branches,
  preview,
  onCancel,
  onConfirm,
}: {
  loaded: Loaded
  /** sub branches whose prices are synced with the import */
  branches: Branch[]
  /** price lines each of them would change */
  preview: BranchPriceSync[] | null
  onCancel: () => void
  onConfirm: () => void
}) {
  const { plan, kind } = loaded
  const s = plan.summary
  const [filter, setFilter] = useState<RowFilter>(s.error ? "error" : "all")
  const [q, setQ] = useState("")
  const [reason, setReason] = useState<string | null>(null)

  const rows = useMemo(() => {
    const t = q.trim().toLowerCase()
    return plan.rows.filter((r) => {
      if (filter === "warning" ? !(r.status !== "error" && r.issues.length) : filter !== "all" && r.status !== filter) return false
      if (reason && !r.issues.some((i) => i.message === reason)) return false
      return !t || `${r.code} ${r.name}`.toLowerCase().includes(t)
    })
  }, [plan.rows, filter, q, reason])
  // rows grouped by drug: a price file has one row per unit and start date, so one drug spans several rows
  const db = useDatabase()
  const drugByCode = useMemo(() => new Map(db.drugs.filter((d) => d.pharmacyId === plan.pharmacyId).map((d) => [d.code, d])), [db.drugs, plan.pharmacyId])
  const priceSum = useMemo(() => planPriceSummary(db, plan), [db, plan])
  const rowsPerCode = useMemo(() => {
    const m = new Map<string, number>()
    for (const r of plan.rows) if (r.code) m.set(r.code, (m.get(r.code) ?? 0) + 1)
    return m
  }, [plan.rows])
  const groups = useMemo(() => {
    const m = new Map<string, PlanRow[]>()
    for (const r of rows) {
      const key = r.code || `row-${r.row}`
      const list = m.get(key)
      if (list) list.push(r)
      else m.set(key, [r])
    }
    return [...m].map(([key, list]) => ({ key, code: list[0].code, name: list.find((r) => r.name)?.name ?? "", rows: list }))
  }, [rows])
  const sort = useSort(groups, {
    code: (g) => g.code,
    name: (g) => g.name,
    rows: (g) => g.rows[0]?.row,
    status: (g) => Math.min(...g.rows.map((r) => STATUS_RANK[r.status])),
    detail: (g) => g.rows.flatMap((r) => r.issues.map((i) => i.message))[0] ?? g.rows.find((r) => r.detail)?.detail,
  })
  const pg = usePagination(sort.rows, { pageSize: 20, resetKey: `${filter}|${q}|${reason}|${sort.id}` })
  const multi = groups.filter((g) => g.rows.length > 1)
  // groups with problems open by themselves when looking at errors / warnings; a click flips one
  const autoOpen = filter === "error" || filter === "warning" || !!reason
  const mode = `${filter}|${reason}`
  const [flipped, setFlipped] = useState<{ mode: string; keys: Set<string> }>({ mode, keys: new Set() })
  const flips = flipped.mode === mode ? flipped.keys : new Set<string>()
  const isOpen = (key: string) => flips.has(key) !== autoOpen
  const toggle = (key: string) => {
    const keys = new Set(flips)
    if (keys.has(key)) keys.delete(key)
    else keys.add(key)
    setFlipped({ mode, keys })
  }
  const allOpen = multi.length > 0 && multi.every((g) => isOpen(g.key))
  const setAll = (open: boolean) => setFlipped({ mode, keys: new Set(open === autoOpen ? [] : multi.map((g) => g.key)) })
  const toImport = s.new + s.update
  // the selected branches take the new prices at import, so they have nothing to review
  const toReview = (plan.reviewBranchIds ?? []).filter((id) => !branches.some((b) => b.id === id)).length
  const issues = plan.rows.flatMap((r) =>
    r.issues.map((i) => ({ row: r.row, code: r.code, name: r.name, level: r.status === "error" ? ("error" as const) : ("warning" as const), message: i.message, detail: i.detail }))
  )

  const tiles: { key: RowFilter; label: string; value: number; tone: string }[] = [
    { key: "all", label: "แถวข้อมูลในไฟล์", value: s.total, tone: "text-foreground" },
    { key: "new", label: "สร้างใหม่", value: s.new, tone: "text-emerald-600" },
    { key: "update", label: "อัปเดต", value: s.update, tone: "text-indigo-600" },
    { key: "same", label: "ไม่เปลี่ยนแปลง", value: s.same, tone: "text-slate-500" },
    { key: "error", label: "นำเข้าไม่ได้", value: s.error, tone: "text-rose-600" },
    { key: "warning", label: "มีคำเตือน", value: s.warning, tone: "text-amber-600" },
  ]

  return (
    <section className="panel overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b px-5 pt-4 pb-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-[15px] font-semibold tracking-tight">
            <FileSpreadsheet className="size-4 text-primary" /> ตรวจสอบคุณภาพข้อมูลก่อนนำเข้า — {IMPORT_KINDS[kind].label}
          </h2>
          <p className="mt-0.5 truncate text-xs text-muted-foreground">
            {plan.fileName}
            {plan.columns.length > 0 && ` · คอลัมน์ที่ใช้: ${plan.columns.join(", ")}`}
          </p>
          {plan.unknownColumns.length > 0 && <p className="text-xs text-muted-foreground">ไม่ใช้คอลัมน์: {plan.unknownColumns.join(", ")}</p>}
        </div>
        <Button variant="ghost" size="icon" className="size-8" aria-label="ปิด" onClick={onCancel}>
          <X />
        </Button>
      </div>

      {plan.fatal ? (
        <div className="p-5">
          <div className="flex items-start gap-2 rounded-xl bg-rose-50 p-3 text-sm text-rose-700 ring-1 ring-rose-200">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            <div>
              <div className="font-medium">นำเข้าไฟล์นี้ไม่ได้</div>
              <div>{plan.fatal}</div>
              <div className="mt-1 text-xs">บันทึกผลไว้ในประวัติการนำเข้าแล้ว — ตรวจหัวคอลัมน์ให้ตรงกับแบบฟอร์ม แล้วอัปโหลดใหม่</div>
            </div>
          </div>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-px border-b bg-border sm:grid-cols-3 xl:grid-cols-6">
            {tiles.map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => {
                  setFilter(t.key)
                  setReason(null)
                }}
                className={cn("bg-card px-4 py-3 text-left transition hover:bg-muted/50", filter === t.key && !reason && "bg-primary/5")}
              >
                <div className="text-xs text-muted-foreground">{t.label}</div>
                <div className={cn("num text-xl font-semibold", t.tone)}>{num(t.value)}</div>
              </button>
            ))}
          </div>

          <div className="grid gap-4 border-b px-5 py-4 lg:grid-cols-2">
            <div>
              <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold">
                <Info className="size-3.5 text-primary" /> สิ่งที่จะเกิดขึ้น
              </div>
              <ul className="space-y-1 text-sm">
                <li className="flex gap-2">
                  <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" />
                  <span>
                    นำเข้า <b className="num">{num(toImport)}</b> รายการ (สร้างใหม่ {num(s.new)} · อัปเดต {num(s.update)})
                    {s.same > 0 && <>, ไม่เปลี่ยนแปลง {num(s.same)}</>}
                  </span>
                </li>
                {s.error > 0 && (
                  <li className="flex gap-2">
                    <AlertCircle className="mt-0.5 size-4 shrink-0 text-rose-600" />
                    <span>
                      ข้าม <b className="num">{num(s.error)}</b> แถวที่นำเข้าไม่ได้
                    </span>
                  </li>
                )}
                {branches.length > 0 && (
                  <li className="flex gap-2">
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-indigo-600" />
                    <span>
                      {kind === "drugs" ? "เพิ่มยาเข้าสต็อกยาของสาขา (ยอด 0) และตั้งราคาตามคลังกลาง" : "อัปเดตราคาสาขาให้ตรงกับคลังกลาง (เฉพาะยาในไฟล์ที่สาขามี)"}:{" "}
                      {branches.map((b) => syncText(b.shortName, preview?.find((p) => p.branchId === b.id) ?? { updated: 0 })).join(" · ")}
                    </span>
                  </li>
                )}
                {[...plan.notes, ...(toReview ? [`${num(toReview)} สาขาต้องตรวจสอบราคาก่อนอัปเดต`] : [])].map((n) => (
                  <li key={n} className="flex gap-2 text-muted-foreground">
                    <span className="mt-2 size-1.5 shrink-0 rounded-full bg-muted-foreground/50" />
                    <span>{n}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold">
                <TriangleAlert className="size-3.5 text-amber-600" /> ปัญหาที่พบ
              </div>
              {plan.reasons.length === 0 ? (
                <p className="text-sm text-emerald-700">ไม่พบปัญหา ข้อมูลพร้อมนำเข้าทั้งหมด</p>
              ) : (
                <ul className="space-y-1">
                  {plan.reasons.map((r) => (
                    <li key={r.level + r.message}>
                      <button
                        type="button"
                        onClick={() => {
                          setReason(reason === r.message ? null : r.message)
                          setFilter(r.level === "error" ? "error" : "warning")
                        }}
                        className={cn(
                          "flex w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-sm transition hover:bg-muted",
                          reason === r.message && "bg-muted ring-1 ring-border"
                        )}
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
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 border-b p-2.5">
            <Tabs
              value={filter}
              onValueChange={(v) => {
                setFilter(v as RowFilter)
                setReason(null)
              }}
            >
              <TabsList>
                <TabsTrigger value="all">ทั้งหมด <TabsBadge>{num(s.total)}</TabsBadge></TabsTrigger>
                <TabsTrigger value="new">สร้างใหม่ <TabsBadge tone="emerald" muted={!s.new}>{num(s.new)}</TabsBadge></TabsTrigger>
                <TabsTrigger value="update">อัปเดต <TabsBadge tone="primary" muted={!s.update}>{num(s.update)}</TabsBadge></TabsTrigger>
                <TabsTrigger value="same">ไม่เปลี่ยน <TabsBadge muted>{num(s.same)}</TabsBadge></TabsTrigger>
                <TabsTrigger value="error">นำเข้าไม่ได้ <TabsBadge tone="rose" muted={!s.error}>{num(s.error)}</TabsBadge></TabsTrigger>
                <TabsTrigger value="warning">คำเตือน <TabsBadge tone="amber" muted={!s.warning}>{num(s.warning)}</TabsBadge></TabsTrigger>
              </TabsList>
            </Tabs>
            <div className="relative min-w-[200px] flex-1">
              <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหารหัสหรือชื่อ…" className="h-9 border-none bg-muted/60 pl-9 shadow-none" />
            </div>
            {multi.length > 0 && (
              <Button variant="ghost" className="h-9 text-muted-foreground" onClick={() => setAll(!allOpen)}>
                {allOpen ? <ChevronsDownUp /> : <ChevronsUpDown />} {allOpen ? "ย่อทั้งหมด" : "ขยายทุกรายการ"}
              </Button>
            )}
            {issues.length > 0 && (
              <Button variant="outline" className="h-9" onClick={() => downloadIssues(plan.fileName, issues)}>
                <Download /> ดาวน์โหลดรายการที่มีปัญหา
              </Button>
            )}
          </div>

          {groups.length === 0 ? (
            <EmptyState icon={Search} title="ไม่มีแถวในกลุ่มนี้" className="py-8" />
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/40 text-xs">
                  <TableHead className="w-10 pl-4" />
                  <SortableHead sort={sort} k="code" className="w-28">รหัสยา</SortableHead>
                  <SortableHead sort={sort} k="name">รายการยา</SortableHead>
                  <SortableHead sort={sort} k="rows" className="w-24">แถวในไฟล์</SortableHead>
                  <SortableHead sort={sort} k="status" className="w-36">ผลการตรวจ</SortableHead>
                  <SortableHead sort={sort} k="detail" className="pr-5">{kind === "prices" ? "ราคาที่จะใช้หลังนำเข้า" : "รายละเอียด"}</SortableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pg.rows.map((g) => {
                  const single = g.rows.length === 1
                  const open = !single && isOpen(g.key)
                  const drug = g.code ? drugByCode.get(g.code) : undefined
                  const sum = kind === "prices" && drug ? priceSum.get(drug.id) : undefined
                  const counts = (["new", "update", "same", "error"] as const).map((st) => [st, g.rows.filter((r) => r.status === st).length] as const).filter(([, n]) => n > 0)
                  const errors = [...new Set(g.rows.filter((r) => r.status === "error").flatMap((r) => r.issues.map((i) => i.message)))]
                  const warnings = [...new Set(g.rows.filter((r) => r.status !== "error").flatMap((r) => r.issues.map((i) => i.message)))]
                  const inFile = g.code ? rowsPerCode.get(g.code) ?? g.rows.length : 1
                  return (
                    <Fragment key={g.key}>
                      <TableRow
                        className={cn("text-xs", !single && "cursor-pointer", g.rows.every((r) => r.status === "error") && "bg-rose-50/40", open && "bg-muted/30")}
                        onClick={single ? undefined : () => toggle(g.key)}
                      >
                        <TableCell className="pl-4">
                          {!single && (
                            <button type="button" aria-label={open ? "ย่อ" : "ขยาย"} aria-expanded={open} className="grid size-6 place-items-center rounded-md text-muted-foreground hover:bg-muted">
                              <ChevronRight className={cn("size-4 transition-transform", open && "rotate-90")} />
                            </button>
                          )}
                        </TableCell>
                        <TableCell className="font-mono">{g.code || "-"}</TableCell>
                        <TableCell className="max-w-[300px] truncate font-medium" title={g.name}>
                          {g.name || "-"}
                        </TableCell>
                        <TableCell className="num text-muted-foreground">
                          {single ? `แถว ${g.rows[0].row}` : `${num(g.rows.length)}${g.rows.length < inFile ? ` จาก ${num(inFile)}` : ""} แถว`}
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap gap-1">
                            {counts.map(([st, n]) => (
                              <Pill key={st} className={ROW_STATUS[st].className}>
                                {ROW_STATUS[st].label}
                                {!single && <span className="num ml-1">{n}</span>}
                              </Pill>
                            ))}
                          </div>
                        </TableCell>
                        <TableCell className="pr-5">
                          {sum && (
                            <div className="flex flex-wrap gap-1">
                              {sum.current.map((c) => (
                                <span
                                  key={c.uom}
                                  className={cn(
                                    "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 ring-1",
                                    c.before === c.price ? "bg-slate-50 text-slate-600 ring-slate-200" : "bg-indigo-50 text-indigo-700 ring-indigo-200"
                                  )}
                                >
                                  {uomLabel(drug, c.uom)}
                                  {c.before !== null && c.before !== c.price && <span className="num text-muted-foreground line-through">{baht2(c.before)}</span>}
                                  <b className="num">{baht2(c.price)}</b>
                                  {c.before === null && <span className="text-[10px]">ใหม่</span>}
                                </span>
                              ))}
                              {sum.dropped.map((d) => (
                                <span key={d.uom} className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-1.5 py-0.5 text-amber-700 ring-1 ring-amber-200">
                                  {uomLabel(drug, d.uom)} ไม่มีราคาที่ใช้ได้ (เดิม {baht2(d.before)})
                                </span>
                              ))}
                              {sum.future.map((f) => (
                                <span key={f.uom + f.startDate} className="inline-flex items-center gap-1 rounded-md bg-sky-50 px-1.5 py-0.5 text-sky-700 ring-1 ring-sky-200">
                                  {uomLabel(drug, f.uom)} <b className="num">{baht2(f.price)}</b> มีผล {f.startDate.slice(8, 10)}/{f.startDate.slice(5, 7)}/{f.startDate.slice(2, 4)}
                                </span>
                              ))}
                            </div>
                          )}
                          {errors.map((m) => (
                            <div key={m} className="text-rose-700">
                              {m}
                              {single && g.rows[0].issues[0]?.detail && <span className="text-muted-foreground"> ({g.rows[0].issues[0].detail})</span>}
                            </div>
                          ))}
                          {warnings.map((m) => (
                            <div key={m} className="text-amber-700">
                              {m}
                            </div>
                          ))}
                          {single && g.rows[0].detail && <div className="text-muted-foreground">{g.rows[0].detail}</div>}
                        </TableCell>
                      </TableRow>
                      {open &&
                        g.rows.map((r) => (
                          <TableRow key={r.row} className={cn("bg-muted/20 text-xs hover:bg-muted/40", r.status === "error" && "bg-rose-50/40")}>
                            <TableCell className="pl-4" />
                            <TableCell className="num text-muted-foreground">แถว {r.row}</TableCell>
                            <TableCell colSpan={2} className="text-muted-foreground">
                              <span className="mr-1.5 text-border">└</span>
                              {r.detail ?? "-"}
                            </TableCell>
                            <TableCell>
                              <Pill className={ROW_STATUS[r.status].className}>{ROW_STATUS[r.status].label}</Pill>
                            </TableCell>
                            <TableCell className="pr-5">
                              {r.issues.map((i) => (
                                <div key={i.message} className={r.status === "error" ? "text-rose-700" : "text-amber-700"}>
                                  {i.message}
                                  {i.detail && <span className="text-muted-foreground"> ({i.detail})</span>}
                                </div>
                              ))}
                            </TableCell>
                          </TableRow>
                        ))}
                    </Fragment>
                  )
                })}
              </TableBody>
            </Table>
          )}
          <TablePagination pagination={pg} unit="รายการยา" className="px-5" />
        </>
      )}

      <div className="flex flex-col-reverse gap-2 border-t bg-muted/40 px-5 py-3 sm:flex-row sm:items-center sm:justify-between">
        <span className="text-xs text-muted-foreground">
          {plan.fatal ? "แก้ไฟล์แล้วอัปโหลดใหม่" : s.error ? `แถวที่นำเข้าไม่ได้ ${num(s.error)} แถวจะถูกข้าม และบันทึกไว้ในประวัติการนำเข้า` : "ข้อมูลทุกแถวผ่านการตรวจสอบ"}
        </span>
        <div className="flex gap-2">
          <Button variant="outline" onClick={onCancel}>
            ยกเลิก
          </Button>
          {!plan.fatal && (
            <Button onClick={onConfirm} disabled={s.total === 0 || s.error === s.total}>
              <Upload /> {toImport ? `ยืนยันนำเข้า ${num(toImport)} รายการ` : "บันทึกผล (ไม่มีการเปลี่ยนแปลง)"}
            </Button>
          )}
        </div>
      </div>
    </section>
  )
}
