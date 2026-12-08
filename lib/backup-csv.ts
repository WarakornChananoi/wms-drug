/**
 * Full-database backup as a single multi-section CSV file (UTF-8 with BOM, opens in Excel).
 *
 * Layout — one block per table, separated by a blank line:
 *
 *   #table,drugs
 *   id,code,tradeName,price:json,active:boolean,...
 *   d1,1100001,ANTACIL 10'S,13,true,...
 *
 * Header cells carry a type tag so the file round-trips losslessly:
 *   (none) string · :number · :boolean · :json (JSON-encoded: null, arrays, objects, mixed)
 * An empty cell means the field is absent on that record.
 * `meta` (version, seededAt), `settings` and `counters` are written as one-row tables.
 */
import type { Database } from "./types"

const TABLES = [
  "pharmacies",
  "branches",
  "drugs",
  "prices",
  "branchPrices",
  "importLogs",
  "branchItems",
  "lots",
  "transactions",
  "requisitions",
  "stockUpdates",
  "roles",
  "users",
  "notifications",
] as const satisfies readonly (keyof Database)[]

const SINGLE = ["meta", "settings", "counters"] as const

type Row = Record<string, unknown>
type ColType = "string" | "number" | "boolean" | "json"

/* ---------------------------------- export --------------------------------- */

function cell(s: string) {
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

function columnType(rows: Row[], key: string): ColType {
  let t: ColType | null = null
  for (const r of rows) {
    if (!(key in r) || r[key] === undefined) continue
    const v = r[key]
    let vt: ColType
    if (typeof v === "number" && Number.isFinite(v)) vt = "number"
    else if (typeof v === "boolean") vt = "boolean"
    else if (typeof v === "string" && v !== "") vt = "string"
    else return "json" // null, "", objects, arrays — need JSON to stay distinguishable from "absent"
    if (t && t !== vt) return "json"
    t = vt
  }
  return t ?? "string"
}

function encode(v: unknown, t: ColType) {
  if (v === undefined) return ""
  if (t === "json") return JSON.stringify(v)
  return String(v)
}

function block(name: string, rows: Row[]) {
  const keys: string[] = []
  const seen = new Set<string>()
  for (const r of rows)
    for (const k of Object.keys(r)) {
      if (!seen.has(k)) {
        seen.add(k)
        keys.push(k)
      }
    }
  const types = keys.map((k) => columnType(rows, k))
  const lines = [
    `#table,${name}`,
    keys.map((k, i) => cell(types[i] === "string" ? k : `${k}:${types[i]}`)).join(","),
    ...rows.map((r) => keys.map((k, i) => cell(encode(r[k], types[i]))).join(",")),
  ]
  return lines.join("\r\n")
}

export function databaseToCsv(db: Database): string {
  const blocks = [
    block("meta", [{ version: db.version, seededAt: db.seededAt }]),
    block("settings", [db.settings as unknown as Row]),
    block("counters", [db.counters as unknown as Row]),
    ...TABLES.map((t) => block(t, (db[t] ?? []) as unknown as Row[])),
  ]
  return "﻿" + blocks.join("\r\n\r\n") + "\r\n"
}

/* ---------------------------------- import --------------------------------- */

/** RFC 4180 parser: quoted fields, escaped quotes, CRLF/LF, newlines inside quotes */
function parseCsv(text: string): string[][] {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1)
  const rows: string[][] = []
  let row: string[] = []
  let field = ""
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"'
          i++
        } else quoted = false
      } else field += ch
    } else if (ch === '"') quoted = true
    else if (ch === ",") {
      row.push(field)
      field = ""
    }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++
      row.push(field)
      rows.push(row)
      row = []
      field = ""
    } else field += ch
  }
  if (field !== "" || row.length) {
    row.push(field)
    rows.push(row)
  }
  return rows
}

function decode(raw: string, t: ColType, where: string): unknown {
  switch (t) {
    case "string":
      return raw
    case "number": {
      const n = Number(raw)
      if (raw.trim() === "" || !Number.isFinite(n)) throw new Error(`${where}: "${raw}" ไม่ใช่ตัวเลข`)
      return n
    }
    case "boolean":
      if (/^true$/i.test(raw)) return true
      if (/^false$/i.test(raw)) return false
      throw new Error(`${where}: "${raw}" ไม่ใช่ true/false`)
    case "json":
      try {
        return JSON.parse(raw)
      } catch {
        throw new Error(`${where}: ข้อมูล JSON ไม่ถูกต้อง`)
      }
  }
}

export function csvToDatabase(text: string): Database {
  const rows = parseCsv(text)
  const tables = new Map<string, Row[]>()
  let i = 0
  while (i < rows.length) {
    const r = rows[i]
    if (r[0]?.trim() !== "#table") {
      i++
      continue
    }
    const name = (r[1] ?? "").trim()
    const header = rows[i + 1]
    if (!name || !header) throw new Error(`ตาราง "${name}" ไม่มีหัวคอลัมน์`)
    const cols = header.map((h) => {
      const m = /^(.*?):(number|boolean|json)$/.exec(h.trim())
      return m ? { key: m[1], type: m[2] as ColType } : { key: h.trim(), type: "string" as ColType }
    })
    const out: Row[] = []
    i += 2
    // data rows run until a blank line or the next #table marker
    while (i < rows.length && !(rows[i].length === 1 && rows[i][0] === "") && rows[i][0]?.trim() !== "#table") {
      const line = rows[i]
      const obj: Row = {}
      cols.forEach((c, j) => {
        const raw = line[j] ?? ""
        if (raw === "" || !c.key) return
        obj[c.key] = decode(raw, c.type, `ตาราง ${name} แถว ${out.length + 1} คอลัมน์ ${c.key}`)
      })
      out.push(obj)
      i++
    }
    tables.set(name, out)
  }

  for (const t of [...SINGLE, ...TABLES]) if (!tables.has(t)) throw new Error(`ไม่พบตาราง "${t}" ในไฟล์`)
  const one = (t: (typeof SINGLE)[number]) => {
    const r = tables.get(t)!
    if (r.length !== 1) throw new Error(`ตาราง "${t}" ต้องมี 1 แถว`)
    return r[0]
  }
  const meta = one("meta")
  const db = {
    version: meta.version,
    seededAt: meta.seededAt,
    settings: one("settings"),
    counters: one("counters"),
    ...Object.fromEntries(TABLES.map((t) => [t, tables.get(t)])),
  } as unknown as Database
  if (typeof db.version !== "number") throw new Error("ไม่พบเวอร์ชันข้อมูล")
  return db
}

/* --------------------------------- download -------------------------------- */

export function downloadText(filename: string, text: string, type: string) {
  const blob = new Blob([text], { type })
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
