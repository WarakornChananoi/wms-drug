/**
 * Central warehouse (คลังกลาง) data: importing the three source files and central prices.
 *
 *  - drug list   → Database.drugs        (upsert by รหัสยา)
 *  - price list  → Database.prices       (per drug: the file's rows replace the old ones)
 *  - stock count → lots of the main branch (the file's quantity replaces the old one)
 *
 * Each import is two steps: `planImport` checks every row against the current data and
 * reports what would happen (data-quality summary), `applyImport` writes the importable
 * rows and returns the import log.
 *
 * Self-contained on purpose (type-only imports): scripts/seed-from-drug-data.mjs runs this
 * file directly with Node to build the seed data from the same files.
 */
import type {
  AppNotification,
  BranchItem,
  BranchPrice,
  Database,
  Drug,
  DrugPrice,
  ID,
  ImportIssue,
  ImportKind,
  ImportLog,
  StockLot,
  StockTx,
} from "./types"

/* --------------------------------- helpers -------------------------------- */

let seq = 0
function uid(prefix: string) {
  seq = (seq + 1) % 1679616
  return `${prefix}_${Date.now().toString(36)}${seq.toString(36).padStart(4, "0")}${Math.random().toString(36).slice(2, 5)}`
}

const norm = (s: string) =>
  s
    .replace(/\(.*?\)/g, "")
    .replace(/[*\s_\-./:]/g, "")
    .toLowerCase()

const clean = (s: string | undefined) => (s ?? "").replace(/\s+/g, " ").trim()

function parseNum(raw: string | undefined): number | null {
  if (raw === undefined || raw.trim() === "") return null
  const n = Number(raw.replace(/[,\s฿]/g, ""))
  return Number.isFinite(n) ? n : NaN
}

/** yyyy-mm-dd, dd/mm/yy, dd/mm/yyyy (พ.ศ. converted) → yyyy-mm-dd; "" → null; bad → undefined */
export function parseDay(raw: string | undefined): string | null | undefined {
  const s = (raw ?? "").trim()
  if (!s) return null
  let y: number, m: number, d: number
  let mt = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(s)
  if (mt) [y, m, d] = [+mt[1], +mt[2], +mt[3]]
  else if ((mt = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/.exec(s))) {
    ;[d, m, y] = [+mt[1], +mt[2], +mt[3]]
    if (y < 100) y += y > 50 ? 2500 : 2000
  } else return undefined
  if (y > 2400) y -= 543
  const dt = new Date(Date.UTC(y, m - 1, d))
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return undefined
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`
}

export function isoDay(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}

/* --------------------------------- columns -------------------------------- */

export interface ColumnSpec {
  key: string
  label: string
  aliases?: string[]
  required?: boolean
  hint?: string
}

export const COLUMNS: Record<ImportKind, ColumnSpec[]> = {
  drugs: [
    { key: "code", label: "รหัสยา", required: true, aliases: ["drug code"] },
    { key: "genericName", label: "ชื่อยาสามัญ", aliases: ["generic name"] },
    { key: "tradeName", label: "ชื่อทางการค้า", required: true, aliases: ["trade name"] },
    { key: "drugType", label: "ประเภทยา" },
    { key: "form", label: "รูปแบบยา" },
    { key: "strength", label: "ความแรง" },
    { key: "packSize", label: "ขนาดบรรจุ" },
    { key: "unit", label: "หน่วยนับ" },
    { key: "price", label: "ราคาขาย", hint: "ราคาต่อหน่วยนับ (ใช้เมื่อยังไม่มีไฟล์ราคา)" },
    { key: "usage", label: "วิธีใช้" },
    { key: "ised", label: "ISED" },
    { key: "distributor", label: "ผู้จัดจำหน่าย" },
    { key: "manufacturer", label: "ผู้ผลิต" },
    { key: "barcode", label: "รหัสบาร์โค้ด", aliases: ["barcode", "บาร์โค้ด"] },
    { key: "status", label: "สถานะ" },
  ],
  prices: [
    { key: "code", label: "No Item", required: true, aliases: ["รหัสยา", "Item No"] },
    { key: "name", label: "Description Item", aliases: ["ชื่อยา", "Description"] },
    { key: "salesType", label: "Sales Type Sales Price", aliases: ["Sales Type"] },
    { key: "salesCode", label: "Sales Code" },
    { key: "uom", label: "Unit of Measure", aliases: ["Unitof Measure", "หน่วย"], hint: "ว่าง = หน่วยนับหลักของยา" },
    { key: "minQty", label: "Minimum Quantity", aliases: ["จำนวนขั้นต่ำ"] },
    { key: "price", label: "Unit Price", required: true, aliases: ["ราคา", "ราคาขาย"] },
    { key: "startDate", label: "Starting Date", aliases: ["วันที่เริ่ม"], hint: "วว/ดด/ปป" },
    { key: "endDate", label: "Ending Date", aliases: ["วันที่สิ้นสุด"], hint: "วว/ดด/ปป" },
  ],
  stock: [
    { key: "code", label: "Item No.", required: true, aliases: ["รหัสยา", "No Item"] },
    { key: "name", label: "Description", aliases: ["ชื่อยา"] },
    { key: "section", label: "Section Code" },
    { key: "shelf", label: "Shelf Code" },
    { key: "lineId", label: "ID" },
    { key: "inventory", label: "Inventory" },
    { key: "soldNotPost", label: "Sold not post" },
    { key: "soldToday", label: "Sold Today" },
    { key: "remaining", label: "Remaining", required: true, aliases: ["คงเหลือ"], hint: "ยอดคงเหลือที่ใช้นำเข้า" },
    { key: "check", label: "Check Amount" },
  ],
}

/** the bits of a spreadsheet the importer needs (see readGrid in lib/spreadsheet) */
export interface Grid {
  fileName: string
  /** cell text, row by row */
  rows: string[][]
  /** file row number of rows[0] minus 1 */
  rowOffset: number
}

interface Located {
  header: number
  cols: Map<string, number>
  missing: ColumnSpec[]
  unknown: string[]
  score: number
}

function locate(grid: Grid, specs: ColumnSpec[]): Located {
  const lookup = new Map<string, string>()
  for (const f of specs) for (const name of [f.key, f.label, ...(f.aliases ?? [])]) lookup.set(norm(name), f.key)
  let best: Located | null = null
  const limit = Math.min(grid.rows.length, 40)
  for (let r = 0; r < limit; r++) {
    const cols = new Map<string, number>()
    const unknown: string[] = []
    grid.rows[r].forEach((h, i) => {
      if (!h) return
      const k = lookup.get(norm(h))
      if (k && !cols.has(k)) cols.set(k, i)
      else if (!k) unknown.push(h.replace(/\s+/g, " "))
    })
    if (!cols.size) continue
    const missing = specs.filter((f) => f.required && !cols.has(f.key))
    const score = cols.size - missing.length * 100
    if (!best || score > best.score) best = { header: r, cols, missing, unknown, score }
  }
  return best ?? { header: -1, cols: new Map(), missing: specs.filter((f) => f.required), unknown: [], score: -Infinity }
}

/** which kind of file this looks like (by matching header names) */
export function detectKind(grid: Grid): ImportKind | null {
  let best: { kind: ImportKind; score: number } | null = null
  for (const kind of Object.keys(COLUMNS) as ImportKind[]) {
    const l = locate(grid, COLUMNS[kind])
    if (l.missing.length) continue
    if (!best || l.cols.size > best.score) best = { kind, score: l.cols.size }
  }
  return best?.kind ?? null
}

/* ---------------------------------- plan ---------------------------------- */

export type RowStatus = "new" | "update" | "same" | "error"

export interface PlanRow {
  /** file row number */
  row: number
  code: string
  name: string
  status: RowStatus
  /** error: why the row is skipped · otherwise: warnings */
  issues: { message: string; detail?: string }[]
  /** what changes, e.g. "ยอด 3 → 5" */
  detail?: string
}

interface DrugsPayload {
  kind: "drugs"
  items: { existing: Drug | null; data: DrugFields }[]
  /** the central store (main branch) whose stock list gets every drug of the file, or null if the pharmacy has none */
  branchId: ID | null
  /** codes of every importable row (changed or not): each must be on the central store's stock list */
  codes: string[]
}
interface PricesPayload {
  kind: "prices"
  byDrug: Map<ID, PriceInput[]>
}
interface StockPayload {
  kind: "stock"
  branchId: ID
  items: { drugId: ID; qty: number; location: string | null }[]
}

export interface ImportPlan {
  kind: ImportKind
  fileName: string
  pharmacyId: ID
  rows: PlanRow[]
  /** set when the whole file cannot be imported */
  fatal: string | null
  columns: string[]
  unknownColumns: string[]
  location?: string
  reportDate?: string
  summary: { total: number; new: number; update: number; same: number; error: number; warning: number }
  /** issues grouped by message, most frequent first */
  reasons: { message: string; level: "error" | "warning"; count: number }[]
  /** extra lines for the summary */
  notes: string[]
  /** price files: sub branches whose prices will differ from the new central prices (to review) */
  reviewBranchIds?: ID[]
  payload: DrugsPayload | PricesPayload | StockPayload | null
}

type DrugFields = Omit<Drug, "id" | "pharmacyId" | "active" | "createdAt" | "updatedAt">

const DRUG_FIELD_LABELS: [keyof DrugFields, string][] = [
  ["genericName", "ชื่อยาสามัญ"],
  ["tradeName", "ชื่อทางการค้า"],
  ["drugType", "ประเภทยา"],
  ["form", "รูปแบบยา"],
  ["strength", "ความแรง"],
  ["packSize", "ขนาดบรรจุ"],
  ["unit", "หน่วยนับ"],
  ["price", "ราคาขาย"],
  ["usage", "วิธีใช้"],
  ["ised", "ISED"],
  ["distributor", "ผู้จัดจำหน่าย"],
  ["manufacturer", "ผู้ผลิต"],
  ["barcode", "บาร์โค้ด"],
  ["status", "สถานะ"],
]

interface PriceInput {
  uom: string
  minQty: number
  price: number
  startDate: string | null
  endDate: string | null
  salesType: string
  salesCode: string
}

function finish(plan: Omit<ImportPlan, "summary" | "reasons">): ImportPlan {
  const summary = { total: plan.rows.length, new: 0, update: 0, same: 0, error: 0, warning: 0 }
  const reasons = new Map<string, { message: string; level: "error" | "warning"; count: number }>()
  for (const r of plan.rows) {
    summary[r.status]++
    if (r.status !== "error" && r.issues.length) summary.warning++
    const level = r.status === "error" ? "error" : "warning"
    for (const i of r.issues) {
      const k = `${level}|${i.message}`
      const g = reasons.get(k) ?? { message: i.message, level, count: 0 }
      g.count++
      reasons.set(k, g)
    }
  }
  return {
    ...plan,
    summary,
    reasons: [...reasons.values()].sort((a, b) => (a.level === b.level ? b.count - a.count : a.level === "error" ? -1 : 1)),
  }
}

function emptyPlan(kind: ImportKind, grid: Grid, pharmacyId: ID, fatal: string, extra: Partial<ImportPlan> = {}): ImportPlan {
  return finish({ kind, fileName: grid.fileName, pharmacyId, rows: [], fatal, columns: [], unknownColumns: [], notes: [], payload: null, ...extra })
}

const KIND_NAME: Record<ImportKind, string> = { drugs: "รายการยา", prices: "ราคายา", stock: "stock ยา" }

export function planImport(db: Database, kind: ImportKind, grid: Grid, pharmacyId: ID, now = new Date()): ImportPlan {
  const loc = locate(grid, COLUMNS[kind])
  if (loc.missing.length) {
    const other = detectKind(grid)
    const hint = other && other !== kind ? ` — ไฟล์นี้ดูเหมือนไฟล์${KIND_NAME[other]}` : ""
    return emptyPlan(kind, grid, pharmacyId, `ไม่พบคอลัมน์ที่จำเป็น: ${loc.missing.map((f) => f.label).join(", ")}${hint}`)
  }
  const records: { row: number; get: (k: string) => string }[] = []
  for (let i = loc.header + 1; i < grid.rows.length; i++) {
    const line = grid.rows[i]
    if (line.every((v) => !v)) continue
    records.push({ row: grid.rowOffset + i + 1, get: (k) => clean(line[loc.cols.get(k) ?? -1]) })
  }
  const base = {
    fileName: grid.fileName,
    pharmacyId,
    columns: COLUMNS[kind].filter((f) => loc.cols.has(f.key)).map((f) => f.label),
    unknownColumns: loc.unknown,
  }
  if (!records.length) return emptyPlan(kind, grid, pharmacyId, "ไม่พบแถวข้อมูลในไฟล์", base)
  const drugs = db.drugs.filter((d) => d.pharmacyId === pharmacyId)
  const byCode = new Map(drugs.map((d) => [d.code, d]))
  if (kind === "drugs") return planDrugs(db, base, records, byCode)
  if (kind === "prices") return planPrices(db, base, records, byCode, now)
  const preamble = grid.rows.slice(0, loc.header).flat().join(" ")
  return planStock(db, base, records, byCode, preamble)
}

type Rec = { row: number; get: (k: string) => string }
type Base = Pick<ImportPlan, "fileName" | "pharmacyId" | "columns" | "unknownColumns">

function planDrugs(db: Database, base: Base, records: Rec[], byCode: Map<string, Drug>): ImportPlan {
  const rows: PlanRow[] = []
  const items: DrugsPayload["items"] = []
  const codes: string[] = []
  const seen = new Map<string, number>()
  // imported drugs go straight onto the central store's stock list (สต็อกยา)
  const main = db.branches.find((b) => b.pharmacyId === base.pharmacyId && b.type === "main") ?? null
  const stocked = new Set(main ? db.branchItems.filter((i) => i.branchId === main.id).map((i) => i.drugId) : [])
  let toStock = 0
  for (const r of records) {
    const code = r.get("code")
    const tradeName = r.get("tradeName") || r.get("genericName")
    const row: PlanRow = { row: r.row, code, name: tradeName, status: "new", issues: [] }
    rows.push(row)
    const fail = (message: string, detail?: string) => {
      row.status = "error"
      row.issues = [{ message, detail }]
    }
    if (!code) {
      fail("ไม่มีรหัสยา")
      continue
    }
    if (seen.has(code)) {
      fail("รหัสยาซ้ำในไฟล์", `ซ้ำกับแถว ${seen.get(code)}`)
      continue
    }
    seen.set(code, r.row)
    if (!tradeName) {
      fail("ไม่มีชื่อยา")
      continue
    }
    const existing = byCode.get(code) ?? null
    const rawPrice = r.get("price")
    let price = parseNum(rawPrice)
    if (price !== null && (Number.isNaN(price) || price < 0)) {
      row.issues.push({ message: "ราคาขายไม่ถูกต้อง — ไม่นำเข้าราคา", detail: rawPrice })
      price = null
    }
    const data: DrugFields = {
      code,
      genericName: r.get("genericName"),
      tradeName,
      drugType: r.get("drugType"),
      form: r.get("form"),
      strength: r.get("strength"),
      packSize: r.get("packSize"),
      unit: r.get("unit"),
      // an empty price cell keeps the current price (prices come from the price file)
      price: price ?? existing?.price ?? null,
      usage: r.get("usage"),
      ised: r.get("ised"),
      distributor: r.get("distributor"),
      manufacturer: r.get("manufacturer"),
      barcode: r.get("barcode"),
      status: r.get("status") || "NORMAL",
    }
    if (!data.unit) row.issues.push({ message: "ไม่มีหน่วยนับ" })
    if (existing) {
      const changed = DRUG_FIELD_LABELS.filter(([k]) => (existing[k] ?? "") !== (data[k] ?? "")).map(([, l]) => l)
      if (!existing.active) changed.unshift("เปิดใช้งานอีกครั้ง")
      row.status = changed.length ? "update" : "same"
      if (changed.length) row.detail = changed.slice(0, 4).join(", ") + (changed.length > 4 ? ` +${changed.length - 4}` : "")
    }
    if (row.status !== "same") items.push({ existing, data })
    codes.push(code)
    if (main && !(existing && stocked.has(existing.id))) {
      toStock++
      row.detail = row.detail ? `${row.detail} · เพิ่มเข้าสต็อกยา` : "เพิ่มเข้าสต็อกยา"
    }
  }
  const notes = main
    ? [
        toStock
          ? `เพิ่มยา ${toStock.toLocaleString()} รายการเข้าสต็อกยาของ${main.shortName} (ยอดเริ่มต้น 0 — นำเข้าไฟล์ stock ยาเพื่อเพิ่มยอด)`
          : `ยาทุกรายการในไฟล์อยู่ในสต็อกยาของ${main.shortName}แล้ว`,
      ]
    : ["ร้านนี้ยังไม่มีคลังกลาง (สาขาประเภท main) — ยาจะยังไม่ถูกเพิ่มเข้าสต็อกยา"]
  return finish({ ...base, kind: "drugs", rows, fatal: null, notes, payload: { kind: "drugs", items, branchId: main?.id ?? null, codes } })
}

function priceKey(p: { uom: string; minQty: number; startDate: string | null }) {
  return `${p.uom}|${p.minQty}|${p.startDate ?? ""}`
}

/** "15/06/22" */
const dmy = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(2, 4)}`

/** when a price row applies, as shown on the review page */
function dateRange(start: string | null, end: string | null) {
  if (start && end) return `${dmy(start)} – ${dmy(end)}`
  if (start) return `ตั้งแต่ ${dmy(start)}`
  if (end) return `ถึง ${dmy(end)}`
  return "ไม่ระบุวันที่"
}

export interface PlanPriceSummary {
  /** price in effect per unit once the file is imported, with the price in effect before it */
  current: { uom: string; price: number; before: number | null }[]
  /** units whose price in effect goes away (no row in the file applies today) */
  dropped: { uom: string; before: number }[]
  /** rows that start after today */
  future: { uom: string; price: number; startDate: string }[]
}

/** per drug of a price plan: the prices in effect before and after the import (review page) */
export function planPriceSummary(db: Database, plan: ImportPlan, now = new Date()): Map<ID, PlanPriceSummary> {
  const out = new Map<ID, PlanPriceSummary>()
  if (plan.payload?.kind !== "prices") return out
  const today = isoDay(now)
  const idx = priceIndex(db.prices)
  for (const [drugId, list] of plan.payload.byDrug) {
    const before = currentPrices(idx.get(drugId) ?? [], today)
    const after = currentPrices(list, today)
    out.set(drugId, {
      current: [...after.values()].map((p) => ({ uom: p.uom, price: p.price, before: before.get(p.uom)?.price ?? null })).sort((a, b) => a.uom.localeCompare(b.uom)),
      dropped: [...before.values()].filter((p) => !after.has(p.uom)).map((p) => ({ uom: p.uom, before: p.price })),
      future: list.filter((p) => p.startDate && p.startDate > today).map((p) => ({ uom: p.uom, price: p.price, startDate: p.startDate! })),
    })
  }
  return out
}

function planPrices(db: Database, base: Base, records: Rec[], byCode: Map<string, Drug>, now: Date): ImportPlan {
  const rows: PlanRow[] = []
  const byDrug = new Map<ID, PriceInput[]>()
  const seen = new Map<string, number>()
  const existing = priceIndex(db.prices)
  for (const r of records) {
    const code = r.get("code")
    const drug = byCode.get(code)
    const row: PlanRow = { row: r.row, code, name: drug ? drug.tradeName : r.get("name"), status: "new", issues: [] }
    rows.push(row)
    const fail = (message: string, detail?: string) => {
      row.status = "error"
      row.issues = [{ message, detail }]
    }
    if (!code) {
      fail("ไม่มีรหัสยา")
      continue
    }
    if (!drug) {
      fail("ไม่พบรหัสยาในรายการยา", "นำเข้าไฟล์ข้อมูลยาก่อน")
      continue
    }
    const rawPrice = r.get("price")
    const price = parseNum(rawPrice)
    if (price === null || Number.isNaN(price) || price < 0) {
      fail(price === null ? "ไม่มีราคา" : "ราคาไม่ถูกต้อง", rawPrice || undefined)
      continue
    }
    const startDate = parseDay(r.get("startDate"))
    const endDate = parseDay(r.get("endDate"))
    if (startDate === undefined) {
      fail("วันที่เริ่มต้นไม่ถูกต้อง", r.get("startDate"))
      continue
    }
    if (endDate === undefined) {
      fail("วันที่สิ้นสุดไม่ถูกต้อง", r.get("endDate"))
      continue
    }
    if (startDate && endDate && endDate < startDate) {
      fail("วันที่สิ้นสุดก่อนวันที่เริ่มต้น", `${r.get("startDate")} – ${r.get("endDate")}`)
      continue
    }
    const minQty = parseNum(r.get("minQty"))
    const input: PriceInput = {
      uom: r.get("uom"),
      minQty: minQty && !Number.isNaN(minQty) ? minQty : 0,
      price,
      startDate,
      endDate,
      salesType: r.get("salesType"),
      salesCode: r.get("salesCode"),
    }
    const key = `${drug.id}|${priceKey(input)}`
    if (seen.has(key)) {
      fail("ราคาซ้ำในไฟล์ (หน่วยและวันที่เริ่มเดียวกัน)", `ซ้ำกับแถว ${seen.get(key)}`)
      continue
    }
    seen.set(key, r.row)
    const list = byDrug.get(drug.id) ?? []
    list.push(input)
    byDrug.set(drug.id, list)
    const unit = input.uom || drug.unit || "หน่วย"
    const when = dateRange(startDate, endDate)
    const prior = existing.get(drug.id) ?? []
    const old = prior.find((p) => priceKey(p) === priceKey(input))
    // a new price period for a unit that already has a price counts as an update of that unit's price:
    // compare with the latest earlier period of the same unit and min qty (or the latest one if all start later)
    const sameUnit = old ? [] : prior.filter((p) => p.uom === input.uom && p.minQty === input.minQty).sort((a, b) => (b.startDate ?? "").localeCompare(a.startDate ?? ""))
    const prev = sameUnit.find((p) => (p.startDate ?? "") <= (startDate ?? "")) ?? sameUnit[0]
    if (!old && prev) {
      row.status = "update"
      row.detail = `${unit} ${prev.price !== price ? `฿${prev.price.toLocaleString()} → ฿${price.toLocaleString()}` : `฿${price.toLocaleString()} (ช่วงราคาใหม่)`} · ${when}`
    } else if (!old) {
      row.status = "new"
      row.detail = `${unit} ฿${price.toLocaleString()} · ${when}`
    } else if (old.price !== price || old.endDate !== endDate || old.salesType !== input.salesType || old.salesCode !== input.salesCode) {
      row.status = "update"
      row.detail = `${unit} ${old.price !== price ? `฿${old.price.toLocaleString()} → ฿${price.toLocaleString()}` : `฿${price.toLocaleString()} (วันสิ้นสุด/ประเภทราคาเปลี่ยน)`} · ${when}`
    } else {
      row.status = "same"
      row.detail = `${unit} ฿${price.toLocaleString()} · ${when}`
    }
  }

  // what the new lists change: removed lines, current prices, branches to review
  const today = isoDay(now)
  let removed = 0
  let changedDrugs = 0
  const changed = new Set<ID>()
  for (const [drugId, list] of byDrug) {
    const old = existing.get(drugId) ?? []
    const keys = new Set(list.map(priceKey))
    removed += old.filter((p) => !keys.has(priceKey(p))).length
    const before = currentPrices(old, today)
    const after = currentPrices(list, today)
    const differs = after.size !== before.size || [...after].some(([u, p]) => before.get(u)?.price !== p.price)
    if (differs) {
      changedDrugs++
      changed.add(drugId)
    }
  }
  const branches = branchesToReview(db, base.pharmacyId, changed)
  const notes: string[] = [`ยา ${byDrug.size.toLocaleString()} รายการในไฟล์ — ราคาของยาเหล่านี้จะถูกแทนที่ด้วยข้อมูลในไฟล์ทั้งหมด`]
  if (removed) notes.push(`ราคาเดิม ${removed.toLocaleString()} แถวที่ไม่มีในไฟล์จะถูกลบ`)
  // the branches to review are shown by the review page: the ones synced at import drop out
  notes.push(changedDrugs ? `ราคาปัจจุบันเปลี่ยน ${changedDrugs.toLocaleString()} รายการ` : "ราคาปัจจุบันไม่เปลี่ยนแปลง")
  return finish({ ...base, kind: "prices", rows, fatal: null, notes, reviewBranchIds: [...branches.keys()], payload: { kind: "prices", byDrug } })
}

function planStock(db: Database, base: Base, records: Rec[], byCode: Map<string, Drug>, preamble: string): ImportPlan {
  const location = /Location\s*:?\s*([^\s]+)/i.exec(preamble)?.[1]
  const dateRaw = /Date\s*:?\s*(\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4})/i.exec(preamble)?.[1]
  const reportDate = parseDay(dateRaw) ?? undefined
  const main = db.branches.find((b) => b.pharmacyId === base.pharmacyId && b.type === "main")
  if (!main) return emptyPlan("stock", { fileName: base.fileName, rows: [], rowOffset: 0 }, base.pharmacyId, "ร้านนี้ยังไม่มีคลังกลาง (สาขาประเภท main)", base)

  const qtyNow = new Map<ID, number>()
  for (const l of db.lots) if (l.branchId === main.id && l.qty > 0) qtyNow.set(l.drugId, (qtyNow.get(l.drugId) ?? 0) + l.qty)
  const items = new Map(db.branchItems.filter((i) => i.branchId === main.id).map((i) => [i.drugId, i]))

  const rows: PlanRow[] = []
  const out: StockPayload["items"] = []
  const seen = new Map<string, number>()
  for (const r of records) {
    const code = r.get("code")
    const drug = byCode.get(code)
    const row: PlanRow = { row: r.row, code, name: drug ? drug.tradeName : r.get("name"), status: "new", issues: [] }
    rows.push(row)
    const fail = (message: string, detail?: string) => {
      row.status = "error"
      row.issues = [{ message, detail }]
    }
    if (!code) {
      fail("ไม่มีรหัสยา")
      continue
    }
    if (seen.has(code)) {
      fail("รหัสยาซ้ำในไฟล์", `ซ้ำกับแถว ${seen.get(code)}`)
      continue
    }
    seen.set(code, r.row)
    if (!drug) {
      fail("ไม่พบรหัสยาในรายการยา", "นำเข้าไฟล์ข้อมูลยาก่อน")
      continue
    }
    const raw = r.get("remaining") || r.get("inventory")
    let qty = parseNum(raw)
    if (qty === null || Number.isNaN(qty)) {
      fail(qty === null ? "ไม่มียอดคงเหลือ" : "ยอดคงเหลือไม่ถูกต้อง", raw || undefined)
      continue
    }
    if (qty < 0) {
      row.issues.push({ message: "ยอดคงเหลือติดลบ — บันทึกเป็น 0", detail: String(qty) })
      qty = 0
    }
    const location = [r.get("section"), r.get("shelf")].filter(Boolean).join(" ") || null
    const cur = qtyNow.get(drug.id) ?? 0
    const item = items.get(drug.id)
    const locChanged = location !== null && location !== (item?.location ?? "")
    if (!item && cur === 0) row.status = "new"
    else row.status = cur !== qty || locChanged ? "update" : "same"
    row.detail = cur !== qty ? `${cur.toLocaleString()} → ${qty.toLocaleString()} ${drug.unit}` : `${qty.toLocaleString()} ${drug.unit}`
    if (locChanged && cur === qty) row.detail += ` · ตำแหน่ง ${location}`
    if (row.status !== "same") out.push({ drugId: drug.id, qty, location })
  }
  const notes = [`ยอดคงเหลือ (Remaining) จะแทนที่ยอดของ${main.shortName}`, "ยาที่ไม่มีในไฟล์คงยอดเดิม"]
  if (location) notes.unshift(`Location ในไฟล์: ${location}${reportDate ? ` · ข้อมูล ณ ${reportDate}` : ""}`)
  return finish({
    ...base,
    kind: "stock",
    rows,
    fatal: null,
    notes,
    location,
    reportDate,
    payload: { kind: "stock", branchId: main.id, items: out },
  })
}

/* ---------------------------------- apply --------------------------------- */

export interface ApplyContext {
  userId: ID
  now?: Date
  /**
   * sub branches whose prices are set to the central prices right away, for the file's drugs
   * each one carries (no review step); a drug list file also puts its drugs on their stock lists.
   * none = the central store only
   */
  branchIds?: ID[]
}

/** Write the importable rows of a plan; returns the new database and the import log (also appended to it). */
export function applyImport(db: Database, plan: ImportPlan, ctx: ApplyContext): { db: Database; log: ImportLog } {
  const now = ctx.now ?? new Date()
  const at = now.toISOString()
  let next = db
  let created = 0
  let updated = 0
  /** drugs whose central price in effect changed: sub branches get asked to review them */
  let priceChanged = new Set<ID>()
  if (plan.payload?.kind === "drugs") ({ db: next, created, updated } = applyDrugs(db, plan.pharmacyId, plan.payload, at))
  else if (plan.payload?.kind === "prices") ({ db: next, created, updated, changed: priceChanged } = applyPrices(db, plan, plan.payload, now))
  else if (plan.payload?.kind === "stock") ({ db: next, created, updated } = applyStock(db, plan, plan.payload, ctx.userId, at))
  let synced: BranchPriceSync[] = []
  if (plan.payload && ctx.branchIds?.length) {
    const drugIds = importedDrugIds(next, plan)
    // a drug list file puts its drugs on the selected branches' stock lists, as it does for the central store
    let added = new Map<ID, number>()
    if (plan.payload.kind === "drugs") [next, added] = stockAtBranches(next, plan.pharmacyId, ctx.branchIds, drugIds)
    ;[next, synced] = syncBranchPrices(next, plan.pharmacyId, ctx.branchIds, drugIds, ctx.userId, now)
    if (plan.payload.kind === "drugs") synced = synced.map((s) => ({ ...s, added: added.get(s.branchId) ?? 0 }))
  }
  // after the sync, so the selected branches are not asked to review what they already took
  const notices = [
    ...reviewNotices(next, plan.pharmacyId, priceChanged, now),
    ...synced.filter((s) => s.updated > 0 || s.added).map((s) => syncNotice(plan, s, now)),
  ]
  if (notices.length) next = { ...next, notifications: [...notices, ...next.notifications] }
  const log = logOf(plan, ctx.userId, at, { created, updated })
  if (synced.length) log.branchPrices = synced
  return { db: { ...next, importLogs: [log, ...next.importLogs] }, log }
}

export interface BranchPriceSync {
  branchId: ID
  /** price lines (drug + unit) changed at the branch */
  updated: number
  /** drug list files: drugs put on the branch's stock list */
  added?: number
}

/** put drugs on the stock lists of sub branches (no stock moved); returns the drugs added per branch */
function stockAtBranches(db: Database, pharmacyId: ID, branchIds: ID[], drugIds: Set<ID>): [Database, Map<ID, number>] {
  const counts = new Map<ID, number>()
  const extra: BranchItem[] = []
  for (const branchId of new Set(branchIds)) {
    const branch = db.branches.find((b) => b.id === branchId)
    if (!branch || branch.pharmacyId !== pharmacyId || branch.type !== "sub") continue
    const has = new Set(db.branchItems.filter((i) => i.branchId === branchId).map((i) => i.drugId))
    let n = 0
    for (const drugId of drugIds) {
      if (has.has(drugId)) continue
      extra.push({ id: uid("bi"), branchId, drugId, min: 0, max: 0, location: "" })
      n++
    }
    counts.set(branchId, n)
  }
  return [extra.length ? { ...db, branchItems: [...db.branchItems, ...extra] } : db, counts]
}

/** drugs of the plan's importable rows (changed or not) */
function importedDrugIds(db: Database, plan: ImportPlan): Set<ID> {
  const codes = new Set(plan.rows.filter((r) => r.status !== "error" && r.code).map((r) => r.code))
  return new Set(db.drugs.filter((d) => d.pharmacyId === plan.pharmacyId && codes.has(d.code)).map((d) => d.id))
}

function syncNotice(plan: ImportPlan, s: BranchPriceSync, now: Date): AppNotification {
  return {
    id: uid("ntf"),
    pharmacyId: plan.pharmacyId,
    branchId: s.branchId,
    type: "price",
    level: "info",
    title: s.added ? "คลังกลางเพิ่มยาเข้าสาขาแล้ว" : "คลังกลางอัปเดตราคาสาขาแล้ว",
    message: [
      s.added ? `เพิ่มยาเข้าสต็อก ${s.added.toLocaleString()} รายการ` : "",
      s.updated ? `ราคาตามคลังกลาง ${s.updated.toLocaleString()} รายการ` : "",
    ]
      .filter(Boolean)
      .join(" · ") + ` จากไฟล์ ${plan.fileName}`,
    link: s.added ? "/inventory" : "/prices",
    createdAt: now.toISOString(),
    readBy: [],
  }
}

/** record a file that could not be imported at all */
export function failedLog(plan: ImportPlan, userId: ID, now = new Date()): ImportLog {
  return logOf(plan, userId, now.toISOString(), { created: 0, updated: 0 })
}

function logOf(plan: ImportPlan, by: ID, at: string, counts: { created: number; updated: number }): ImportLog {
  const issues: ImportIssue[] = []
  for (const r of plan.rows) {
    for (const i of r.issues) {
      issues.push({ row: r.row, code: r.code, name: r.name, level: r.status === "error" ? "error" : "warning", message: i.message, ...(i.detail ? { detail: i.detail } : {}) })
    }
  }
  const s = plan.summary
  return {
    id: uid("imp"),
    pharmacyId: plan.pharmacyId,
    branchId: plan.payload?.kind === "stock" ? plan.payload.branchId : null,
    kind: plan.kind,
    fileName: plan.fileName,
    at,
    by,
    status: plan.fatal || (s.total > 0 && s.error === s.total) ? "failed" : s.error ? "partial" : "success",
    total: s.total,
    created: plan.fatal ? 0 : counts.created || s.new,
    updated: plan.fatal ? 0 : counts.updated || s.update,
    unchanged: s.same,
    skipped: s.error,
    issues: issues.slice(0, 5000),
    ...(plan.fatal ? { error: plan.fatal } : {}),
    ...(plan.location ? { location: plan.location } : {}),
    ...(plan.reportDate ? { reportDate: plan.reportDate } : {}),
  }
}

function applyDrugs(db: Database, pharmacyId: ID, p: DrugsPayload, at: string) {
  const patch = new Map<ID, Drug>()
  const added: Drug[] = []
  for (const { existing, data } of p.items) {
    if (existing) patch.set(existing.id, { ...existing, ...data, active: true, updatedAt: at })
    else added.push({ ...data, id: uid("drg"), pharmacyId, active: true, createdAt: at, updatedAt: at })
  }
  const drugs = [...db.drugs.map((d) => patch.get(d.id) ?? d), ...added]
  // put every drug of the file on the central store's stock list, so it shows in สต็อกยา right away
  let branchItems = db.branchItems
  if (p.branchId) {
    const branchId = p.branchId
    const byCode = new Map(drugs.filter((d) => d.pharmacyId === pharmacyId).map((d) => [d.code, d.id]))
    const has = new Set(db.branchItems.filter((i) => i.branchId === branchId).map((i) => i.drugId))
    const extra: BranchItem[] = []
    for (const code of p.codes) {
      const drugId = byCode.get(code)
      if (!drugId || has.has(drugId)) continue
      has.add(drugId)
      extra.push({ id: uid("bi"), branchId, drugId, min: 0, max: 0, location: "" })
    }
    if (extra.length) branchItems = [...db.branchItems, ...extra]
  }
  return { db: { ...db, drugs, branchItems }, created: added.length, updated: patch.size }
}

function applyPrices(db: Database, plan: ImportPlan, p: PricesPayload, now: Date) {
  const today = isoDay(now)
  const before = priceIndex(db.prices)
  const kept = db.prices.filter((x) => !p.byDrug.has(x.drugId))
  const added: DrugPrice[] = []
  const changed = new Set<ID>()
  let created = 0
  let updated = 0
  for (const [drugId, list] of p.byDrug) {
    const old = before.get(drugId) ?? []
    const oldKeys = new Map(old.map((o) => [priceKey(o), o]))
    for (const it of list) {
      const o = oldKeys.get(priceKey(it))
      if (!o) created++
      else if (o.price !== it.price || o.endDate !== it.endDate || o.salesType !== it.salesType || o.salesCode !== it.salesCode) updated++
      added.push({ id: uid("prc"), pharmacyId: plan.pharmacyId, drugId, ...it })
    }
    const a = currentPrices(old, today)
    const b = currentPrices(list, today)
    if (b.size !== a.size || [...b].some(([u, x]) => a.get(u)?.price !== x.price)) changed.add(drugId)
  }
  const prices = [...kept, ...added]
  const idx = priceIndex(prices)
  // keep Drug.price = the current base-unit price
  const drugs = db.drugs.map((d) => {
    if (!p.byDrug.has(d.id)) return d
    const cur = currentPrices(idx.get(d.id) ?? [], today).get("")
    const price = cur?.price ?? d.price
    return price === d.price ? d : { ...d, price, updatedAt: now.toISOString() }
  })
  // review notices are added by applyImport, once the selected branches have been synced
  return { db: { ...db, prices, drugs }, created, updated, changed }
}

function lotOrder(a: StockLot, b: StockLot) {
  const ea = a.expiryDate ?? "9999-12-31"
  const eb = b.expiryDate ?? "9999-12-31"
  return ea === eb ? a.receivedAt.localeCompare(b.receivedAt) : ea.localeCompare(eb)
}

function applyStock(db: Database, plan: ImportPlan, p: StockPayload, userId: ID, at: string) {
  const branchId = p.branchId
  const lotNo = `IMP-${(plan.reportDate ?? at.slice(0, 10)).replace(/-/g, "")}`
  const drugPrice = new Map(db.drugs.map((d) => [d.id, d.price ?? 0]))
  const touched = new Set(p.items.map((i) => i.drugId))
  const mine = new Map<ID, StockLot[]>()
  const others: StockLot[] = []
  for (const l of db.lots) {
    if (l.branchId === branchId && touched.has(l.drugId)) {
      // copies: the lots are changed in place below and the old database must stay untouched
      const arr = mine.get(l.drugId) ?? []
      arr.push({ ...l })
      mine.set(l.drugId, arr)
    } else others.push(l)
  }
  const txs: StockTx[] = []
  const note = `นำเข้ายอดสต็อกจากไฟล์ ${plan.fileName}`
  let created = 0
  let updated = 0
  const result: StockLot[] = []
  for (const it of p.items) {
    const lots = (mine.get(it.drugId) ?? []).filter((l) => l.qty > 0).sort(lotOrder)
    const cur = lots.reduce((s, l) => s + l.qty, 0)
    if (cur === 0 && lots.length === 0) created++
    else updated++
    let diff = it.qty - cur
    if (diff > 0) {
      const same = lots.find((l) => l.lotNo === lotNo && l.expiryDate === null)
      if (same) same.qty += diff
      else
        lots.push({ id: uid("lot"), branchId, drugId: it.drugId, lotNo, expiryDate: null, qty: diff, cost: drugPrice.get(it.drugId) ?? 0, receivedAt: at, source: "import", refId: null })
      txs.push({ id: uid("tx"), branchId, drugId: it.drugId, lotNo, type: "receive", qty: diff, note, by: userId, at })
    } else if (diff < 0) {
      for (const l of lots) {
        if (diff >= 0) break
        const t = Math.min(l.qty, -diff)
        if (!t) continue
        l.qty -= t
        diff += t
        txs.push({ id: uid("tx"), branchId, drugId: it.drugId, lotNo: l.lotNo, type: "adjust", qty: -t, note, by: userId, at })
      }
    }
    for (const l of lots) if (l.qty > 0) result.push(l)
  }
  const lots = [...others, ...result]
  // storage locations (Section + Shelf)
  const byDrug = new Map(p.items.map((i) => [i.drugId, i]))
  const has = new Set<ID>()
  const branchItems: BranchItem[] = db.branchItems.map((i) => {
    if (i.branchId !== branchId) return i
    has.add(i.drugId)
    const it = byDrug.get(i.drugId)
    return it?.location && it.location !== i.location ? { ...i, location: it.location } : i
  })
  for (const it of p.items) {
    if (!has.has(it.drugId)) branchItems.push({ id: uid("bi"), branchId, drugId: it.drugId, min: 0, max: 0, location: it.location ?? "" })
  }
  return {
    db: {
      ...db,
      lots,
      branchItems,
      transactions: [...db.transactions, ...txs],
      branches: db.branches.map((b) => (b.id === branchId ? { ...b, lastStockUpdateAt: at } : b)),
    },
    created,
    updated,
  }
}

/* --------------------------------- prices --------------------------------- */

const priceCache = new WeakMap<DrugPrice[], Map<ID, DrugPrice[]>>()
/** prices grouped by drug (memoized by array identity) */
export function priceIndex(prices: DrugPrice[]) {
  let m = priceCache.get(prices)
  if (!m) {
    m = new Map()
    for (const p of prices) {
      const arr = m.get(p.drugId)
      if (arr) arr.push(p)
      else m.set(p.drugId, [p])
    }
    priceCache.set(prices, m)
  }
  return m
}

/**
 * Price in effect on `today` per unit: among the rows of the lowest minimum quantity, the one
 * with the latest start date that has started and not ended.
 */
export function currentPrices<T extends Pick<DrugPrice, "uom" | "minQty" | "price" | "startDate" | "endDate">>(list: T[], today: string): Map<string, T> {
  const out = new Map<string, T>()
  const minQty = new Map<string, number>()
  for (const p of list) minQty.set(p.uom, Math.min(minQty.get(p.uom) ?? Infinity, p.minQty))
  for (const p of list) {
    if (p.minQty !== minQty.get(p.uom)) continue
    if (p.startDate && p.startDate > today) continue
    if (p.endDate && p.endDate < today) continue
    const cur = out.get(p.uom)
    if (!cur || (p.startDate ?? "") >= (cur.startDate ?? "")) out.set(p.uom, p)
  }
  return out
}

/** drugs a branch carries: has a stocking row or stock on hand */
export function branchDrugIds(db: Database, branchId: ID): Set<ID> {
  const ids = new Set<ID>()
  for (const i of db.branchItems) if (i.branchId === branchId) ids.add(i.drugId)
  for (const l of db.lots) if (l.branchId === branchId && l.qty > 0) ids.add(l.drugId)
  return ids
}

export interface PriceDiff {
  drug: Drug
  uom: string
  /** branch price now; null = the branch has no price for this unit yet */
  current: number | null
  /** central price in effect */
  next: number
  startDate: string | null
}

const branchPriceKey = (drugId: ID, uom: string) => `${drugId}|${uom}`

/** central prices that differ from what a branch uses — waiting for the branch to review */
export function priceDiffs(db: Database, branchId: ID, now = new Date(), only?: Set<ID>): PriceDiff[] {
  const branch = db.branches.find((b) => b.id === branchId)
  if (!branch || branch.type === "main") return []
  const today = isoDay(now)
  const idx = priceIndex(db.prices)
  const mine = new Map<string, BranchPrice>()
  for (const p of db.branchPrices) if (p.branchId === branchId) mine.set(branchPriceKey(p.drugId, p.uom), p)
  const drugs = new Map(db.drugs.map((d) => [d.id, d]))
  const out: PriceDiff[] = []
  for (const id of branchDrugIds(db, branchId)) {
    if (only && !only.has(id)) continue
    const drug = drugs.get(id)
    if (!drug || !drug.active || drug.pharmacyId !== branch.pharmacyId) continue
    for (const [uom, p] of currentPrices(idx.get(id) ?? [], today)) {
      const cur = mine.get(branchPriceKey(id, uom))
      if (cur && cur.price === p.price) continue
      out.push({ drug, uom, current: cur?.price ?? null, next: p.price, startDate: p.startDate })
    }
  }
  return out
}

/** "prices to review" notifications for the sub branches whose prices now differ among `drugIds` */
function reviewNotices(db: Database, pharmacyId: ID, drugIds: Set<ID>, now: Date): AppNotification[] {
  return [...branchesToReview(db, pharmacyId, drugIds, isoDay(now))].map(([branchId, count]) => ({
    id: uid("ntf"),
    pharmacyId,
    branchId,
    type: "price",
    level: "warning",
    title: "ราคายาจากคลังกลางมีการเปลี่ยนแปลง",
    message: `${count.toLocaleString()} รายการรอตรวจสอบก่อนอัปเดตราคาสาขา`,
    link: "/prices",
    createdAt: now.toISOString(),
    readBy: [],
  }))
}

/**
 * Central selling price per unit in effect on `day`: the price rows, or for a drug without any,
 * the drug list's ราคาขาย as the base-unit price.
 */
export function centralPricesOn(prices: DrugPrice[], drug: Pick<Drug, "id" | "price">, day: string): Map<string, number> {
  const rows = priceIndex(prices).get(drug.id) ?? []
  const out = new Map([...currentPrices(rows, day)].map(([uom, p]) => [uom, p.price]))
  if (!rows.length && drug.price !== null) out.set("", drug.price)
  return out
}

/**
 * Set central selling prices from `now` on: each changed line adds a price row starting today (it
 * takes over from the row in effect, which stays as price history; a later-dated row from a price
 * file still takes over on its date). Keeps Drug.price in step and asks the sub branches whose
 * prices now differ to review them. Returns the number of lines changed.
 */
export function setCentralPrices(db: Database, pharmacyId: ID, lines: { drugId: ID; uom: string; price: number }[], now = new Date()): [Database, number] {
  const today = isoDay(now)
  const idx = priceIndex(db.prices)
  const drugMap = new Map(db.drugs.map((d) => [d.id, d]))
  const added: DrugPrice[] = []
  const changed = new Set<ID>()
  for (const l of lines) {
    const drug = drugMap.get(l.drugId)
    if (!drug || drug.pharmacyId !== pharmacyId) continue
    if (centralPricesOn(db.prices, drug, today).get(l.uom) === l.price) continue
    const rows = (idx.get(l.drugId) ?? []).filter((r) => r.uom === l.uom)
    const minQty = rows.length ? Math.min(...rows.map((r) => r.minQty)) : 0
    const cur = currentPrices(rows, today).get(l.uom)
    added.push({
      id: uid("prc"),
      pharmacyId,
      drugId: l.drugId,
      uom: l.uom,
      minQty,
      price: l.price,
      startDate: today,
      endDate: null,
      salesType: cur?.salesType ?? rows[0]?.salesType ?? "",
      salesCode: cur?.salesCode ?? rows[0]?.salesCode ?? "",
    })
    changed.add(l.drugId)
  }
  if (!added.length) return [db, 0]
  const prices = [...db.prices, ...added]
  const nidx = priceIndex(prices)
  const drugs = db.drugs.map((d) => {
    if (!changed.has(d.id)) return d
    const price = currentPrices(nidx.get(d.id) ?? [], today).get("")?.price ?? d.price
    return price === d.price ? d : { ...d, price, updatedAt: now.toISOString() }
  })
  const next = { ...db, prices, drugs }
  return [{ ...next, notifications: [...reviewNotices(next, pharmacyId, changed, now), ...db.notifications] }, added.length]
}

/** sub branches with prices to review among `drugIds`, with the number of lines each */
function branchesToReview(db: Database, pharmacyId: ID, drugIds: Set<ID>, today = isoDay(new Date())): Map<ID, number> {
  const out = new Map<ID, number>()
  if (!drugIds.size) return out
  const now = new Date(`${today}T12:00:00`)
  for (const b of db.branches) {
    if (b.pharmacyId !== pharmacyId || b.type !== "sub" || !b.active) continue
    const n = priceDiffs(db, b.id, now, drugIds).length
    if (n) out.set(b.id, n)
  }
  return out
}

/** branch prices for drugs newly added to a branch: copy the central prices in effect */
export function seedBranchPrices(db: Database, branchId: ID, drugIds: ID[], userId: ID, now = new Date()): BranchPrice[] {
  const today = isoDay(now)
  const idx = priceIndex(db.prices)
  const have = new Set(db.branchPrices.filter((p) => p.branchId === branchId).map((p) => branchPriceKey(p.drugId, p.uom)))
  const out: BranchPrice[] = []
  for (const drugId of drugIds) {
    for (const [uom, p] of currentPrices(idx.get(drugId) ?? [], today)) {
      if (have.has(branchPriceKey(drugId, uom))) continue
      out.push({ id: uid("bp"), branchId, drugId, uom, price: p.price, updatedAt: now.toISOString(), updatedBy: userId })
    }
  }
  return out
}

/**
 * Set the prices of sub branches to the central prices in effect (as centralPricesOn gives them),
 * for the drugs among `drugIds` each branch carries. Returns the lines changed per branch.
 */
export function syncBranchPrices(
  db: Database,
  pharmacyId: ID,
  branchIds: ID[],
  drugIds: Set<ID>,
  userId: ID,
  now = new Date()
): [Database, BranchPriceSync[]] {
  const today = isoDay(now)
  const drugs = new Map(db.drugs.map((d) => [d.id, d]))
  const out: BranchPriceSync[] = []
  let next = db
  for (const branchId of new Set(branchIds)) {
    const branch = db.branches.find((b) => b.id === branchId)
    if (!branch || branch.pharmacyId !== pharmacyId || branch.type !== "sub") continue
    const mine = new Map(next.branchPrices.filter((p) => p.branchId === branchId).map((p) => [branchPriceKey(p.drugId, p.uom), p.price]))
    const lines: { drugId: ID; uom: string; price: number }[] = []
    for (const id of branchDrugIds(next, branchId)) {
      const drug = drugs.get(id)
      if (!drugIds.has(id) || !drug || !drug.active || drug.pharmacyId !== pharmacyId) continue
      for (const [uom, price] of centralPricesOn(next.prices, drug, today)) {
        if (mine.get(branchPriceKey(id, uom)) !== price) lines.push({ drugId: id, uom, price })
      }
    }
    if (lines.length) next = acceptPrices(next, branchId, lines, userId, now)
    out.push({ branchId, updated: lines.length })
  }
  return [next, out]
}

/** the branch accepts the selected central prices */
export function acceptPrices(db: Database, branchId: ID, lines: { drugId: ID; uom: string; price: number }[], userId: ID, now = new Date()): Database {
  const at = now.toISOString()
  const want = new Map(lines.map((l) => [branchPriceKey(l.drugId, l.uom), l]))
  const done = new Set<string>()
  const branchPrices = db.branchPrices.map((p) => {
    if (p.branchId !== branchId) return p
    const k = branchPriceKey(p.drugId, p.uom)
    const l = want.get(k)
    if (!l) return p
    done.add(k)
    return { ...p, price: l.price, updatedAt: at, updatedBy: userId }
  })
  for (const [k, l] of want) {
    if (!done.has(k)) branchPrices.push({ id: uid("bp"), branchId, drugId: l.drugId, uom: l.uom, price: l.price, updatedAt: at, updatedBy: userId })
  }
  return { ...db, branchPrices }
}
