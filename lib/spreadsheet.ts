/**
 * Spreadsheet import/export helpers for bulk data entry (CSV / Excel).
 *
 * - `readGrid` turns the first sheet of a .csv / .xlsx / .xls file into a text
 *   grid; lib/central finds the header row and maps the columns.
 * - `downloadTemplate` writes a sample file: Excel gets the data sheet plus
 *   guide sheets; CSV gets only the data sheet (UTF-8 with BOM so Excel shows Thai).
 */
import * as XLSX from "xlsx"

export type Cell = string | number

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

/** All cells of the first sheet as text, for lib/central (header rows are found there). */
export function gridFromWorkbook(wb: XLSX.WorkBook, fileName: string) {
  const ws = wb.Sheets[wb.SheetNames[0]]
  if (!ws || !ws["!ref"]) throw new Error("ไฟล์ไม่มีข้อมูล")
  const range = XLSX.utils.decode_range(ws["!ref"])
  const rows: string[][] = []
  for (let r = range.s.r; r <= range.e.r; r++) {
    const line: string[] = []
    for (let c = 0; c <= range.e.c; c++) line.push(cellText(ws[XLSX.utils.encode_cell({ r, c })]))
    rows.push(line)
  }
  return { fileName, rows, rowOffset: range.s.r }
}

export async function readGrid(file: File) {
  const isCsv = /\.(csv|txt)$/i.test(file.name) || file.type === "text/csv"
  const wb = isCsv
    ? XLSX.read(await file.text(), { type: "string", raw: true })
    : XLSX.read(await file.arrayBuffer(), { type: "array", cellNF: true })
  return gridFromWorkbook(wb, file.name)
}

/* -------------------------------- templates ------------------------------- */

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
