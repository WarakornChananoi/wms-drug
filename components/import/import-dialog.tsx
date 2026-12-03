"use client"

import { Fragment, useRef, useState, type ReactNode } from "react"
import { AlertCircle, CheckCircle2, Download, FileSpreadsheet, FileText, Loader2, Upload, X } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { num } from "@/lib/format"
import { downloadTemplate, readSpreadsheet, type FieldSpec, type RawRecord, type SheetSpec } from "@/lib/spreadsheet"
import { cn } from "@/lib/utils"

export type RowTag = { label: string; tone: "new" | "update" | "skip" }

export interface CheckedRow<T> {
  row: number
  cells: ReactNode[]
  item?: T
  tag?: RowTag
  error?: string
}

export interface ImportMode<T> {
  value: string
  label: string
  description: string
  fields: FieldSpec[]
  /** file name without extension */
  templateName: string
  template: () => { data: SheetSpec; extra?: SheetSpec[] }
  previewHead: string[]
  /** `present` = field keys that appear as columns in the uploaded file */
  validate: (records: { row: number; data: RawRecord }[], present: Set<string>) => CheckedRow<T>[]
  /** applies the valid items and returns the success message */
  commit: (items: T[]) => string
}

/** erase the item type so modes with different item types can share one list */
export function defineMode<T>(m: ImportMode<T>): ImportMode<unknown> {
  return m as unknown as ImportMode<unknown>
}

interface Parsed {
  file: string
  rows: CheckedRow<unknown>[]
  missing: FieldSpec[]
  unknown: string[]
}

const TAG_TONE: Record<RowTag["tone"], string> = {
  new: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  update: "bg-indigo-50 text-indigo-700 ring-indigo-200",
  skip: "bg-slate-100 text-slate-600 ring-slate-200",
}

const PREVIEW_LIMIT = 300

/**
 * Thai has no spaces between words, so browsers break lines mid-phrase.
 * Write copy with spaces between phrases (normal Thai style); lines then break only at those spaces.
 */
function Phrases({ text }: { text: string }) {
  return text.split(" ").map((w, i) => (
    <Fragment key={i}>
      {i > 0 && " "}
      <span className="whitespace-nowrap">{w}</span>
    </Fragment>
  ))
}

export function ImportDialog({
  open,
  onOpenChange,
  title,
  description,
  modes,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  title: string
  description: string
  modes: ImportMode<unknown>[]
}) {
  const [modeValue, setModeValue] = useState(modes[0]?.value)
  const mode = modes.find((m) => m.value === modeValue) ?? modes[0]
  const [parsed, setParsed] = useState<Parsed | null>(null)
  const [busy, setBusy] = useState(false)
  const [drag, setDrag] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  if (!mode) return null

  const valid = parsed?.rows.filter((r) => r.item !== undefined && !r.error && r.tag?.tone !== "skip") ?? []
  const errors = parsed?.rows.filter((r) => r.error) ?? []
  const skipped = parsed?.rows.filter((r) => !r.error && r.tag?.tone === "skip") ?? []
  const blocked = !!parsed?.missing.length

  const onFile = async (file?: File) => {
    if (!file) return
    if (!/\.(csv|txt|xlsx|xls|xlsm)$/i.test(file.name)) return toast.error("รองรับเฉพาะไฟล์ .csv, .xlsx หรือ .xls")
    setBusy(true)
    try {
      const res = await readSpreadsheet(file, mode.fields)
      setParsed({
        file: file.name,
        rows: res.missing.length ? [] : mode.validate(res.records, res.columns),
        missing: res.missing,
        unknown: res.unknown,
      })
    } catch (e) {
      toast.error(`อ่านไฟล์ไม่สำเร็จ: ${(e as Error).message ?? e}`)
    } finally {
      setBusy(false)
      if (fileRef.current) fileRef.current.value = ""
    }
  }

  const template = (format: "xlsx" | "csv") => {
    const t = mode.template()
    downloadTemplate(mode.templateName, format, t.data, mode.fields, t.extra)
  }

  const run = () => {
    if (!valid.length) return
    try {
      const msg = mode.commit(valid.map((r) => r.item))
      toast.success(msg)
      onOpenChange(false)
    } catch (e) {
      toast.error(`นำเข้าไม่สำเร็จ: ${(e as Error).message ?? e}`)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-3xl lg:max-w-5xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className="text-pretty">
            <Phrases text={description} />
          </DialogDescription>
        </DialogHeader>

        {modes.length > 1 && (
          <RadioGroup
            value={mode.value}
            onValueChange={(v) => {
              setModeValue(v)
              setParsed(null)
            }}
            className={cn("grid gap-2", modes.length === 2 ? "sm:grid-cols-2" : "sm:grid-cols-2 lg:grid-cols-3")}
          >
            {modes.map((m) => (
              <label
                key={m.value}
                className={cn(
                  "flex cursor-pointer items-start gap-3 rounded-xl p-3 ring-1 ring-slate-900/10 transition hover:bg-muted/50",
                  m.value === mode.value && "bg-primary/5 ring-2 ring-primary/60"
                )}
              >
                <RadioGroupItem value={m.value} className="mt-0.5" />
                <span className="leading-tight">
                  <span className="block text-sm font-medium">{m.label}</span>
                  <span className="mt-1 block text-xs text-pretty text-muted-foreground">
                    <Phrases text={m.description} />
                  </span>
                </span>
              </label>
            ))}
          </RadioGroup>
        )}

        <div className="grid gap-3 md:grid-cols-2">
          {/* step 1: template */}
          <div className="rounded-xl p-4 ring-1 ring-slate-900/10">
            <div className="text-sm font-semibold">1. ดาวน์โหลดแบบฟอร์มตัวอย่าง</div>
            <p className="mt-1 text-xs text-pretty text-muted-foreground">
              <Phrases text="กรอกข้อมูลตามหัวคอลัมน์ ช่องที่มี * จำเป็นต้องกรอก ไฟล์ Excel มีชีตคำอธิบาย และรายการค่าที่ใช้ได้" />
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={() => template("xlsx")}>
                <FileSpreadsheet className="text-emerald-600" /> แบบฟอร์ม Excel (.xlsx)
              </Button>
              <Button variant="outline" size="sm" onClick={() => template("csv")}>
                <FileText className="text-sky-600" /> แบบฟอร์ม CSV (.csv)
              </Button>
            </div>
            <div className="mt-3 flex flex-wrap gap-1">
              {mode.fields.map((f) => (
                <span
                  key={f.key}
                  title={f.hint}
                  className={cn(
                    "rounded-md px-1.5 py-0.5 text-[11px] ring-1",
                    f.required ? "bg-rose-50 font-medium text-rose-700 ring-rose-200" : "bg-muted text-muted-foreground ring-transparent"
                  )}
                >
                  {f.label}
                  {f.required && "*"}
                </span>
              ))}
            </div>
          </div>

          {/* step 2: upload */}
          <div
            role="button"
            tabIndex={0}
            onClick={() => fileRef.current?.click()}
            onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && fileRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault()
              setDrag(true)
            }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => {
              e.preventDefault()
              setDrag(false)
              onFile(e.dataTransfer.files?.[0])
            }}
            className={cn(
              "flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-4 text-center transition hover:border-primary/60 hover:bg-primary/5",
              drag && "border-primary bg-primary/5"
            )}
          >
            {busy ? <Loader2 className="size-7 animate-spin text-primary" /> : <Upload className="size-7 text-muted-foreground" />}
            <div className="mt-2 text-sm font-semibold">2. เลือกไฟล์ที่จะนำเข้า</div>
            <p className="mt-1 text-xs text-pretty text-muted-foreground">
              <Phrases text="คลิกหรือลากไฟล์มาวาง · รองรับ .csv .xlsx .xls (อ่านเฉพาะชีตแรก)" />
            </p>
            {parsed && (
              <span className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-xs">
                <FileSpreadsheet className="size-3.5" /> {parsed.file}
                <button
                  type="button"
                  aria-label="ล้างไฟล์"
                  className="rounded-full p-0.5 hover:bg-background"
                  onClick={(e) => {
                    e.stopPropagation()
                    setParsed(null)
                  }}
                >
                  <X className="size-3" />
                </button>
              </span>
            )}
            <input
              ref={fileRef}
              type="file"
              accept=".csv,.xlsx,.xls,.xlsm,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
              className="hidden"
              onChange={(e) => onFile(e.target.files?.[0])}
            />
          </div>
        </div>

        {parsed && (
          <div className="space-y-3">
            {blocked ? (
              <div className="flex items-start gap-2 rounded-xl bg-rose-50 p-3 text-sm text-rose-700 ring-1 ring-rose-200">
                <AlertCircle className="mt-0.5 size-4 shrink-0" />
                <span>
                  ไม่พบคอลัมน์ที่จำเป็น: <b>{parsed.missing.map((f) => f.label).join(", ")}</b> — กรุณาใช้หัวคอลัมน์ตามแบบฟอร์มตัวอย่าง
                </span>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
                <span className="inline-flex items-center gap-1.5 text-emerald-700">
                  <CheckCircle2 className="size-4" /> พร้อมนำเข้า <b className="num">{num(valid.length)}</b> แถว
                </span>
                {errors.length > 0 && (
                  <span className="inline-flex items-center gap-1.5 text-rose-600">
                    <AlertCircle className="size-4" /> มีข้อผิดพลาด <b className="num">{num(errors.length)}</b> แถว (จะถูกข้าม)
                  </span>
                )}
                {skipped.length > 0 && (
                  <span className="text-muted-foreground">
                    ไม่เปลี่ยนแปลง <b className="num">{num(skipped.length)}</b> แถว
                  </span>
                )}
                {parsed.unknown.length > 0 && (
                  <span className="text-xs text-muted-foreground">ไม่ใช้คอลัมน์: {parsed.unknown.join(", ")}</span>
                )}
              </div>
            )}

            {parsed.rows.length > 0 && (
              <div className="max-h-[42dvh] overflow-auto rounded-xl ring-1 ring-slate-900/10">
                <Table>
                  <TableHeader className="sticky top-0 z-10 bg-background">
                    <TableRow className="bg-muted/40 text-xs">
                      <TableHead className="w-14 pl-3">แถว</TableHead>
                      <TableHead className="w-28">สถานะ</TableHead>
                      {mode.previewHead.map((h) => (
                        <TableHead key={h}>{h}</TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {[...errors, ...parsed.rows.filter((r) => !r.error)].slice(0, PREVIEW_LIMIT).map((r) => (
                      <TableRow key={r.row} className={cn("text-xs", r.error && "bg-rose-50/60")}>
                        <TableCell className="num pl-3 text-muted-foreground">{r.row}</TableCell>
                        <TableCell>
                          {r.error ? (
                            <span className="inline-flex rounded-md bg-rose-50 px-1.5 py-0.5 text-[11px] font-medium text-rose-700 ring-1 ring-rose-200">ผิดพลาด</span>
                          ) : (
                            r.tag && (
                              <span className={cn("inline-flex rounded-md px-1.5 py-0.5 text-[11px] font-medium ring-1", TAG_TONE[r.tag.tone])}>{r.tag.label}</span>
                            )
                          )}
                        </TableCell>
                        {r.error ? (
                          <TableCell colSpan={mode.previewHead.length} className="text-rose-700">
                            {r.cells.length > 0 && <span className="mr-2 font-medium text-foreground">{r.cells[0]}</span>}
                            {r.error}
                          </TableCell>
                        ) : (
                          r.cells.map((c, i) => <TableCell key={i}>{c}</TableCell>)
                        )}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                {parsed.rows.length > PREVIEW_LIMIT && (
                  <div className="border-t px-3 py-2 text-xs text-muted-foreground">
                    แสดง {num(PREVIEW_LIMIT)} จาก {num(parsed.rows.length)} แถว
                  </div>
                )}
              </div>
            )}
            {!blocked && parsed.rows.length === 0 && <p className="text-sm text-muted-foreground">ไม่พบแถวข้อมูลในไฟล์</p>}
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            ยกเลิก
          </Button>
          <Button onClick={run} disabled={!valid.length || busy}>
            <Download className="rotate-180" /> นำเข้า {valid.length > 0 && `${num(valid.length)} แถว`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
