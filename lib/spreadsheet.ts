/**
 * Spreadsheet import/export helpers for bulk data entry (CSV / Excel).
 *
 * - `readSpreadsheet` turns the first sheet of a .csv / .xlsx / .xls file into
 *   records keyed by field key, matching header cells by key or Thai label.
 * - `downloadTemplate` writes a sample file: Excel gets the data sheet plus
 *   guide sheets; CSV gets only the data sheet (UTF-8 with BOM so Excel shows Thai).
 */
import * as XLSX from "xlsx"

export type Cell = string | number
export type RawRecord = Record<string, string>

export interface FieldSpec {
  key: string
  label: string
  required?: boolean
  /** shown in the guide sheet and the import dialog */
  hint?: string
  /** extra header names accepted on import */
  aliases?: string[]
  width?: number
}

export interface SheetSpec {
  name: string
  rows: Cell[][]
  widths?: number[]
}

/* ---------------------------------- read ---------------------------------- */

const norm = (s: string) =>
  s
    .replace(/\(.*?\)/g, "")
    .replace(/[*\s_\-./]/g, "")
    .toLowerCase()

const headerLabel = (f: FieldSpec) => (f.required ? `${f.label}*` : f.label)

function cellText(c: XLSX.CellObject | undefined): string {
  if (!c || c.v === undefined || c.v === null) return ""
  if (c.t === "n" && c.z && XLSX.SSF.is_date(c.z as string)) {
    const d = XLSX.SSF.parse_date_code(c.v as number)
    if (d) return `${d.y}-${String(d.m).padStart(2, "0")}-${String(d.d).padStart(2, "0")}`
  }
  if (c.t === "b") return c.v ? "TRUE" : "FALSE"
  return String(c.v).trim()
}

export interface ReadResult {
  records: { row: number; data: RawRecord }[]
  /** field keys that appear as header columns */
  columns: Set<string>
  missing: FieldSpec[]
  unknown: string[]
}

export async function readSpreadsheet(file: File, fields: FieldSpec[]): Promise<ReadResult> {
  const isCsv = /\.(csv|txt)$/i.test(file.name) || file.type === "text/csv"
  const wb = isCsv
    ? XLSX.read(await file.text(), { type: "string", raw: true })
    : XLSX.read(await file.arrayBuffer(), { type: "array", cellNF: true })
  const ws = wb.Sheets[wb.SheetNames[0]]
  if (!ws || !ws["!ref"]) throw new Error("ไฟล์ไม่มีข้อมูล")
  const range = XLSX.utils.decode_range(ws["!ref"])
  const grid: string[][] = []
  for (let r = range.s.r; r <= range.e.r; r++) {
    const line: string[] = []
    for (let c = range.s.c; c <= range.e.c; c++) line.push(cellText(ws[XLSX.utils.encode_cell({ r, c })]))
    grid.push(line)
  }

  // header = first non-empty row
  const hIdx = grid.findIndex((l) => l.some((v) => v !== ""))
  if (hIdx < 0) throw new Error("ไฟล์ไม่มีข้อมูล")
  const lookup = new Map<string, string>()
  for (const f of fields) for (const name of [f.key, f.label, ...(f.aliases ?? [])]) lookup.set(norm(name), f.key)
  const colKeys = grid[hIdx].map((h) => (h ? lookup.get(norm(h)) ?? null : null))
  const unknown = grid[hIdx].filter((h, i) => h && !colKeys[i])
  const columns = new Set(colKeys.filter((k): k is string => !!k))
  const missing = fields.filter((f) => f.required && !columns.has(f.key))

  const records: ReadResult["records"] = []
  for (let i = hIdx + 1; i < grid.length; i++) {
    const line = grid[i]
    if (line.every((v) => v === "")) continue
    const data: RawRecord = {}
    colKeys.forEach((k, j) => {
      if (k && line[j] !== "" && data[k] === undefined) data[k] = line[j]
    })
    records.push({ row: range.s.r + i + 1, data })
  }
  return { records, columns, missing, unknown }
}

/* --------------------------------- parsing -------------------------------- */

export function parseNumber(raw: string | undefined): number | null {
  if (raw === undefined || raw.trim() === "") return null
  const n = Number(raw.replace(/[,\s฿]/g, ""))
  return Number.isFinite(n) ? n : NaN
}

const TRUE = /^(true|yes|y|1|ใช่|มี|x|✓)$/i
const FALSE = /^(false|no|n|0|ไม่|ไม่ใช่|ไม่มี|-)$/i

export function parseBool(raw: string | undefined): boolean | null {
  if (raw === undefined || raw.trim() === "") return null
  const s = raw.trim()
  if (TRUE.test(s)) return true
  if (FALSE.test(s)) return false
  return null
}

/** Accepts yyyy-mm-dd, dd/mm/yyyy, dd-mm-yyyy (พ.ศ. years are converted). Returns yyyy-mm-dd or null. */
export function parseDate(raw: string | undefined): string | null {
  if (!raw) return null
  const s = raw.trim()
  let y: number, m: number, d: number
  let mt = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(s)
  if (mt) [y, m, d] = [+mt[1], +mt[2], +mt[3]]
  else if ((mt = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/.exec(s))) {
    ;[d, m, y] = [+mt[1], +mt[2], +mt[3]]
    if (y < 100) y += y > 50 ? 2500 : 2000
  } else return null
  if (y > 2400) y -= 543
  const dt = new Date(Date.UTC(y, m - 1, d))
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`
}

/** Match a value against a key→label map, by key or label (case/space-insensitive). */
export function parseEnum<K extends string>(raw: string | undefined, map: Record<K, { label: string }>): K | null {
  if (!raw) return null
  const s = norm(raw)
  for (const [k, v] of Object.entries(map) as [K, { label: string }][]) if (norm(k) === s || norm(v.label) === s) return k
  return null
}

/* -------------------------------- templates ------------------------------- */

export function guideSheet(fields: FieldSpec[], notes: string[] = []): SheetSpec {
  return {
    name: "คำอธิบาย",
    rows: [
      ["คอลัมน์", "รหัสคอลัมน์", "จำเป็น", "คำอธิบาย"],
      ...fields.map((f) => [f.label, f.key, f.required ? "จำเป็น" : "", f.hint ?? ""]),
      ...(notes.length ? [[], ["หมายเหตุ"], ...notes.map((n) => [n])] : []),
    ],
    widths: [22, 16, 9, 70],
  }
}

export function templateHeader(fields: FieldSpec[]): Cell[] {
  return fields.map(headerLabel)
}

function toSheet(s: SheetSpec, fields?: FieldSpec[]) {
  const ws = XLSX.utils.aoa_to_sheet(s.rows)
  // keep every cell as text so Excel does not reformat codes (leading zeros) or dates
  const ref = ws["!ref"]
  if (ref) {
    const range = XLSX.utils.decode_range(ref)
    for (let r = range.s.r; r <= range.e.r; r++)
      for (let c = range.s.c; c <= range.e.c; c++) {
        const cell = ws[XLSX.utils.encode_cell({ r, c })] as XLSX.CellObject | undefined
        if (cell && cell.t === "s") cell.z = "@"
      }
  }
  const widths = s.widths ?? fields?.map((f) => f.width ?? Math.max(12, headerLabel(f).length + 4))
  if (widths) ws["!cols"] = widths.map((wch) => ({ wch }))
  return ws
}

export function downloadTemplate(
  filename: string,
  format: "xlsx" | "csv",
  data: SheetSpec,
  fields: FieldSpec[],
  extra: SheetSpec[] = []
) {
  if (format === "csv") {
    const csv = XLSX.utils.sheet_to_csv(XLSX.utils.aoa_to_sheet(data.rows), { blankrows: false })
    const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" })
    saveBlob(blob, `${filename}.csv`)
    return
  }
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, toSheet(data, fields), data.name)
  for (const s of extra) XLSX.utils.book_append_sheet(wb, toSheet(s), s.name)
  XLSX.writeFile(wb, `${filename}.xlsx`, { compression: true })
}

function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
