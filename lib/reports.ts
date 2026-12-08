/**
 * Report builders: each returns columns, raw rows (for CSV) and a summary.
 */
import { REQ_STATUS, STOCK_STATUS, TX_TYPES, type StockStatus } from "./constants"
import { drugName } from "./drug-meta"
import {
  branchMap,
  branchStock,
  DAY_MS,
  daysUntil,
  drugMap,
  healthPercent,
  mainBranchOf,
  qtyAt,
  reqValue,
  userName,
} from "./selectors"
import type { Database, Drug, ID, ReqStatus, TxType } from "./types"

export type ReportKey = "stock" | "movement" | "expiry" | "low" | "requisitions" | "valuation" | "consumption"

export type ColKind = "text" | "num" | "baht" | "date" | "datetime" | "mono" | "pct"
export interface ReportCol {
  key: string
  label: string
  kind?: ColKind
}
export type ReportRow = Record<string, string | number | null>
export interface ReportResult {
  columns: ReportCol[]
  rows: ReportRow[]
  summary: { label: string; value: string | number; kind?: ColKind }[]
}

export interface ReportParams {
  branchIds: ID[]
  from: string // yyyy-mm-dd
  to: string // yyyy-mm-dd
  txType: TxType | "all"
  /** drug search: code, trade/generic name, drug type, barcode */
  q?: string
  /** รูปแบบยา (dosage form text) */
  form?: string
  stockStatus?: StockStatus | "all"
  expiryLevel?: ExpiryLevel | "all"
  reqStatus?: ReqStatus | "all"
  priority?: "normal" | "urgent" | "all"
}

export type ExpiryLevel = "expired" | "critical" | "watch"
export const EXPIRY_LEVELS: Record<ExpiryLevel, string> = { expired: "หมดอายุแล้ว", critical: "วิกฤต", watch: "เฝ้าระวัง" }

/** which extra filters each report understands (branch and date range are handled separately) */
export const REPORT_FILTERS: Record<ReportKey, { drug: boolean; stockStatus?: StockStatus[]; expiry?: boolean; requisition?: boolean }> = {
  stock: { drug: true, stockStatus: ["out", "critical", "low", "healthy", "over"] },
  movement: { drug: true },
  expiry: { drug: true, expiry: true },
  low: { drug: true, stockStatus: ["out", "critical", "low"] },
  requisitions: { drug: false, requisition: true },
  valuation: { drug: false },
  consumption: { drug: true },
}

function drugFilter(p: ReportParams) {
  const q = p.q?.trim().toLowerCase() ?? ""
  const form = p.form && p.form !== "all" ? p.form : null
  return (d: Drug | undefined) => {
    if (!q && !form) return true
    if (!d) return false
    if (form && d.form !== form) return false
    if (q && !`${d.code} ${d.tradeName} ${d.genericName} ${d.drugType} ${d.barcode}`.toLowerCase().includes(q)) return false
    return true
  }
}

export const REPORTS: Record<ReportKey, { title: string; description: string; usesRange: boolean }> = {
  stock: { title: "สต็อกคงเหลือ", description: "ยอดคงเหลือ ระดับ min/max และมูลค่าของยาแต่ละรายการ", usesRange: false },
  movement: { title: "การเคลื่อนไหวสต็อก", description: "รับเข้า โอน จ่าย ปรับยอด และตัดจำหน่าย ตามช่วงเวลา", usesRange: true },
  expiry: { title: "ยาใกล้หมดอายุ", description: "ล็อตที่หมดอายุแล้วหรือจะหมดอายุตามเกณฑ์ที่ตั้งไว้", usesRange: false },
  low: { title: "ยาต่ำกว่าจุดสั่งซื้อ", description: "รายการที่ควรเติมสต็อก พร้อมจำนวนแนะนำ", usesRange: false },
  requisitions: { title: "ใบเบิกยา", description: "สรุปใบเบิกระหว่างสาขากับคลังกลาง ตามช่วงเวลา", usesRange: true },
  valuation: { title: "มูลค่าคงคลัง", description: "มูลค่าสต็อก สุขภาพคลัง และความเสี่ยง แยกตามสาขา", usesRange: false },
  consumption: { title: "การใช้ยา", description: "ปริมาณการจ่ายยาและอัตราการใช้ต่อวัน ตามช่วงเวลา", usesRange: true },
}

const range = (p: ReportParams) => {
  const from = new Date(`${p.from}T00:00:00`).getTime()
  const to = new Date(`${p.to}T23:59:59.999`).getTime()
  return { from, to, days: Math.max(1, Math.round((to - from) / DAY_MS)) }
}

export function buildReport(db: Database, key: ReportKey, p: ReportParams): ReportResult {
  const bm = branchMap(db.branches)
  const dm = drugMap(db.drugs)
  const scope = new Set(p.branchIds)
  const bname = (id: ID) => bm.get(id)?.shortName ?? "-"
  const warn = db.settings.expiryWarnDays
  const drugOk = drugFilter(p)
  const statusOk = (st: StockStatus) => !p.stockStatus || p.stockStatus === "all" || p.stockStatus === st

  switch (key) {
    case "stock": {
      const rows: ReportRow[] = []
      for (const bid of p.branchIds)
        for (const r of branchStock(db, bid)) {
          if (!drugOk(r.drug) || !statusOk(r.status)) continue
          rows.push({
            branch: bname(bid),
            code: r.drug.code,
            name: drugName(r.drug),
            category: r.drug.drugType,
            unit: r.drug.unit,
            qty: r.qty,
            min: r.min,
            max: r.max,
            status: STOCK_STATUS[r.status].label,
            nextExpiry: r.nextExpiry,
            value: Math.round(r.value * 100) / 100,
          })
        }
      rows.sort((a, b) => String(a.branch).localeCompare(String(b.branch)) || String(a.code).localeCompare(String(b.code)))
      return {
        columns: [
          { key: "branch", label: "สาขา" },
          { key: "code", label: "รหัส", kind: "mono" },
          { key: "name", label: "รายการยา" },
          { key: "category", label: "ประเภทยา" },
          { key: "unit", label: "หน่วย" },
          { key: "qty", label: "คงเหลือ", kind: "num" },
          { key: "min", label: "Min", kind: "num" },
          { key: "max", label: "Max", kind: "num" },
          { key: "status", label: "สถานะ" },
          { key: "nextExpiry", label: "หมดอายุใกล้สุด", kind: "date" },
          { key: "value", label: "มูลค่า (บาท)", kind: "baht" },
        ],
        rows,
        summary: [
          { label: "จำนวนรายการ", value: rows.length, kind: "num" },
          { label: "จำนวนหน่วยรวม", value: rows.reduce((s, r) => s + Number(r.qty), 0), kind: "num" },
          { label: "มูลค่ารวม", value: rows.reduce((s, r) => s + Number(r.value), 0), kind: "baht" },
          { label: "ต่ำกว่าจุดสั่งซื้อ/หมด", value: rows.filter((r) => ["ใกล้หมด", "วิกฤต", "หมดสต็อก"].includes(String(r.status))).length, kind: "num" },
        ],
      }
    }

    case "movement": {
      const { from, to } = range(p)
      const txs = db.transactions
        .filter((t) => scope.has(t.branchId) && (p.txType === "all" || t.type === p.txType) && drugOk(dm.get(t.drugId)))
        .filter((t) => {
          const ms = new Date(t.at).getTime()
          return ms >= from && ms <= to
        })
        .sort((a, b) => b.at.localeCompare(a.at))
      const rows: ReportRow[] = txs.map((t) => {
        const d = dm.get(t.drugId)
        return {
          at: t.at,
          branch: bname(t.branchId),
          code: d?.code ?? "",
          name: d ? drugName(d) : t.drugId,
          type: TX_TYPES[t.type].label,
          lot: t.lotNo,
          qty: t.qty,
          value: Math.round(t.qty * (d?.price ?? 0) * 100) / 100,
          by: userName(db, t.by),
          note: t.note ?? "",
        }
      })
      const inQty = txs.filter((t) => t.qty > 0).reduce((s, t) => s + t.qty, 0)
      const outQty = txs.filter((t) => t.qty < 0).reduce((s, t) => s - t.qty, 0)
      return {
        columns: [
          { key: "at", label: "วันเวลา", kind: "datetime" },
          { key: "branch", label: "สาขา" },
          { key: "code", label: "รหัส", kind: "mono" },
          { key: "name", label: "รายการยา" },
          { key: "type", label: "ประเภท" },
          { key: "lot", label: "Lot", kind: "mono" },
          { key: "qty", label: "จำนวน", kind: "num" },
          { key: "value", label: "มูลค่า (บาท)", kind: "baht" },
          { key: "by", label: "ผู้บันทึก" },
          { key: "note", label: "หมายเหตุ" },
        ],
        rows,
        summary: [
          { label: "จำนวนรายการเคลื่อนไหว", value: rows.length, kind: "num" },
          { label: "รับเข้ารวม (หน่วย)", value: inQty, kind: "num" },
          { label: "จ่ายออกรวม (หน่วย)", value: outQty, kind: "num" },
          { label: "มูลค่าสุทธิ", value: rows.reduce((s, r) => s + Number(r.value), 0), kind: "baht" },
        ],
      }
    }

    case "expiry": {
      const rows: ReportRow[] = []
      for (const l of db.lots) {
        if (!scope.has(l.branchId) || l.qty <= 0) continue
        const d = dm.get(l.drugId)
        if (!d || !d.active || !drugOk(d)) continue
        if (!l.expiryDate) continue // imported stock without an expiry date
        const days = daysUntil(l.expiryDate)
        if (days > warn) continue
        const level: ExpiryLevel = days < 0 ? "expired" : days <= db.settings.expiryCriticalDays ? "critical" : "watch"
        if (p.expiryLevel && p.expiryLevel !== "all" && p.expiryLevel !== level) continue
        rows.push({
          branch: bname(l.branchId),
          code: d.code,
          name: drugName(d),
          lot: l.lotNo,
          expiry: l.expiryDate,
          days,
          status: EXPIRY_LEVELS[level],
          qty: l.qty,
          value: Math.round(l.qty * l.cost * 100) / 100,
        })
      }
      rows.sort((a, b) => Number(a.days) - Number(b.days))
      return {
        columns: [
          { key: "branch", label: "สาขา" },
          { key: "code", label: "รหัส", kind: "mono" },
          { key: "name", label: "รายการยา" },
          { key: "lot", label: "Lot", kind: "mono" },
          { key: "expiry", label: "วันหมดอายุ", kind: "date" },
          { key: "days", label: "คงเหลือ (วัน)", kind: "num" },
          { key: "status", label: "ระดับ" },
          { key: "qty", label: "จำนวน", kind: "num" },
          { key: "value", label: "มูลค่า (บาท)", kind: "baht" },
        ],
        rows,
        summary: [
          { label: "จำนวนล็อต", value: rows.length, kind: "num" },
          { label: "หมดอายุแล้ว", value: rows.filter((r) => Number(r.days) < 0).length, kind: "num" },
          { label: `ภายใน ${db.settings.expiryCriticalDays} วัน`, value: rows.filter((r) => Number(r.days) >= 0 && Number(r.days) <= db.settings.expiryCriticalDays).length, kind: "num" },
          { label: "มูลค่าความเสี่ยง", value: rows.reduce((s, r) => s + Number(r.value), 0), kind: "baht" },
        ],
      }
    }

    case "low": {
      const rows: ReportRow[] = []
      for (const bid of p.branchIds) {
        const b = bm.get(bid)
        const main = b ? mainBranchOf(db, b.pharmacyId) : undefined
        for (const r of branchStock(db, bid)) {
          if (!(r.status === "out" || r.status === "critical" || r.status === "low")) continue
          if (!drugOk(r.drug) || !statusOk(r.status)) continue
          rows.push({
            branch: bname(bid),
            code: r.drug.code,
            name: drugName(r.drug),
            unit: r.drug.unit,
            qty: r.qty,
            min: r.min,
            max: r.max,
            suggest: Math.max(0, r.max - r.qty),
            status: STOCK_STATUS[r.status].label,
            mainQty: b?.type === "sub" && main ? qtyAt(db, main.id, r.drug.id) : null,
            value: Math.round(Math.max(0, r.max - r.qty) * (r.drug.price ?? 0) * 100) / 100,
          })
        }
      }
      const order = { หมดสต็อก: 0, วิกฤต: 1, ใกล้หมด: 2 } as Record<string, number>
      rows.sort((a, b) => order[String(a.status)] - order[String(b.status)] || String(a.branch).localeCompare(String(b.branch)))
      return {
        columns: [
          { key: "branch", label: "สาขา" },
          { key: "code", label: "รหัส", kind: "mono" },
          { key: "name", label: "รายการยา" },
          { key: "unit", label: "หน่วย" },
          { key: "qty", label: "คงเหลือ", kind: "num" },
          { key: "min", label: "Min", kind: "num" },
          { key: "max", label: "Max", kind: "num" },
          { key: "suggest", label: "แนะนำเติม", kind: "num" },
          { key: "mainQty", label: "คลังกลางมี", kind: "num" },
          { key: "status", label: "สถานะ" },
          { key: "value", label: "มูลค่าที่ต้องเติม", kind: "baht" },
        ],
        rows,
        summary: [
          { label: "รายการทั้งหมด", value: rows.length, kind: "num" },
          { label: "หมดสต็อก", value: rows.filter((r) => r.status === "หมดสต็อก").length, kind: "num" },
          { label: "วิกฤต", value: rows.filter((r) => r.status === "วิกฤต").length, kind: "num" },
          { label: "มูลค่าที่ต้องเติม", value: rows.reduce((s, r) => s + Number(r.value), 0), kind: "baht" },
        ],
      }
    }

    case "requisitions": {
      const { from, to } = range(p)
      const reqs = db.requisitions
        .filter((r) => scope.has(r.fromBranchId) || scope.has(r.toBranchId))
        .filter((r) => (!p.reqStatus || p.reqStatus === "all" || r.status === p.reqStatus) && (!p.priority || p.priority === "all" || r.priority === p.priority))
        .filter((r) => {
          const ms = new Date(r.createdAt).getTime()
          return ms >= from && ms <= to
        })
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      const rows: ReportRow[] = reqs.map((r) => {
        const done = r.history.find((h) => h.status === "received")
        return {
          code: r.code,
          from: bname(r.fromBranchId),
          to: bname(r.toBranchId),
          priority: r.priority === "urgent" ? "ด่วน" : "ปกติ",
          status: REQ_STATUS[r.status].label,
          items: r.items.length,
          requested: r.items.reduce((s, i) => s + i.requestedQty, 0),
          received: r.items.reduce((s, i) => s + (i.receivedQty ?? 0), 0),
          value: Math.round(reqValue(db, r) * 100) / 100,
          createdAt: r.createdAt,
          leadHours: done ? Math.round((new Date(done.at).getTime() - new Date(r.createdAt).getTime()) / 3600000) : null,
        }
      })
      const lead = rows.filter((r) => r.leadHours !== null)
      return {
        columns: [
          { key: "code", label: "เลขที่", kind: "mono" },
          { key: "from", label: "สาขาที่ขอ" },
          { key: "to", label: "คลัง" },
          { key: "priority", label: "ความเร่งด่วน" },
          { key: "status", label: "สถานะ" },
          { key: "items", label: "รายการ", kind: "num" },
          { key: "requested", label: "จำนวนขอ", kind: "num" },
          { key: "received", label: "จำนวนรับ", kind: "num" },
          { key: "value", label: "มูลค่า (บาท)", kind: "baht" },
          { key: "createdAt", label: "วันที่สร้าง", kind: "datetime" },
          { key: "leadHours", label: "ใช้เวลา (ชม.)", kind: "num" },
        ],
        rows,
        summary: [
          { label: "จำนวนใบเบิก", value: rows.length, kind: "num" },
          { label: "รับของแล้ว", value: reqs.filter((r) => r.status === "received").length, kind: "num" },
          { label: "เวลาเฉลี่ยจนรับยา", value: lead.length ? `${Math.round(lead.reduce((s, r) => s + Number(r.leadHours), 0) / lead.length)} ชม.` : "-" },
          { label: "มูลค่ารวม", value: rows.reduce((s, r) => s + Number(r.value), 0), kind: "baht" },
        ],
      }
    }

    case "valuation": {
      const rows: ReportRow[] = p.branchIds.map((bid) => {
        const st = branchStock(db, bid)
        const b = bm.get(bid)
        const expValue = st.reduce((s, r) => s + r.lots.filter((l) => l.expiryDate !== null && daysUntil(l.expiryDate) <= warn).reduce((a, l) => a + l.qty * l.cost, 0), 0)
        return {
          branch: b?.name ?? bid,
          type: b?.type === "main" ? "คลังกลาง" : "สาขาย่อย",
          skus: st.length,
          units: st.reduce((s, r) => s + r.qty, 0),
          value: Math.round(st.reduce((s, r) => s + r.value, 0) * 100) / 100,
          health: healthPercent(st),
          low: st.filter((r) => r.status === "low" || r.status === "critical").length,
          out: st.filter((r) => r.status === "out").length,
          expValue: Math.round(expValue * 100) / 100,
        }
      })
      const total = rows.reduce((s, r) => s + Number(r.value), 0)
      return {
        columns: [
          { key: "branch", label: "สาขา" },
          { key: "type", label: "ประเภท" },
          { key: "skus", label: "รายการ", kind: "num" },
          { key: "units", label: "หน่วยรวม", kind: "num" },
          { key: "value", label: "มูลค่า (บาท)", kind: "baht" },
          { key: "health", label: "สุขภาพคลัง", kind: "pct" },
          { key: "low", label: "ใกล้หมด", kind: "num" },
          { key: "out", label: "หมด", kind: "num" },
          { key: "expValue", label: "มูลค่าใกล้หมดอายุ", kind: "baht" },
        ],
        rows,
        summary: [
          { label: "จำนวนสาขา", value: rows.length, kind: "num" },
          { label: "มูลค่าคงคลังรวม", value: total, kind: "baht" },
          { label: "มูลค่าใกล้หมดอายุ", value: rows.reduce((s, r) => s + Number(r.expValue), 0), kind: "baht" },
          { label: "สุขภาพคลังเฉลี่ย", value: rows.length ? Math.round(rows.reduce((s, r) => s + Number(r.health), 0) / rows.length) : 0, kind: "pct" },
        ],
      }
    }

    case "consumption": {
      const { from, to, days } = range(p)
      const agg = new Map<string, { bid: ID; drugId: ID; qty: number }>()
      for (const t of db.transactions) {
        if (t.type !== "dispense" || !scope.has(t.branchId) || !drugOk(dm.get(t.drugId))) continue
        const ms = new Date(t.at).getTime()
        if (ms < from || ms > to) continue
        const k = `${t.branchId}|${t.drugId}`
        const cur = agg.get(k) ?? { bid: t.branchId, drugId: t.drugId, qty: 0 }
        cur.qty += -t.qty
        agg.set(k, cur)
      }
      const rows: ReportRow[] = [...agg.values()]
        .map(({ bid, drugId, qty }) => {
          const d = dm.get(drugId)
          const perDay = qty / days
          const onHand = qtyAt(db, bid, drugId)
          return {
            branch: bname(bid),
            code: d?.code ?? "",
            name: d ? drugName(d) : drugId,
            unit: d?.unit ?? "",
            qty,
            perDay: Math.round(perDay * 10) / 10,
            value: Math.round(qty * (d?.price ?? 0) * 100) / 100,
            onHand,
            cover: perDay > 0 ? Math.floor(onHand / perDay) : null,
          }
        })
        .sort((a, b) => Number(b.value) - Number(a.value))
      return {
        columns: [
          { key: "branch", label: "สาขา" },
          { key: "code", label: "รหัส", kind: "mono" },
          { key: "name", label: "รายการยา" },
          { key: "unit", label: "หน่วย" },
          { key: "qty", label: "จ่ายรวม", kind: "num" },
          { key: "perDay", label: "เฉลี่ย/วัน", kind: "num" },
          { key: "value", label: "มูลค่า (บาท)", kind: "baht" },
          { key: "onHand", label: "คงเหลือ", kind: "num" },
          { key: "cover", label: "ใช้ได้อีก (วัน)", kind: "num" },
        ],
        rows,
        summary: [
          { label: "จำนวนรายการ", value: rows.length, kind: "num" },
          { label: "จ่ายรวม (หน่วย)", value: rows.reduce((s, r) => s + Number(r.qty), 0), kind: "num" },
          { label: "มูลค่าการใช้", value: rows.reduce((s, r) => s + Number(r.value), 0), kind: "baht" },
          { label: "ใช้ได้ < 7 วัน", value: rows.filter((r) => r.cover !== null && Number(r.cover) < 7).length, kind: "num" },
        ],
      }
    }
  }
}

function csvCell(v: string | number | null) {
  if (v === null || v === undefined) return ""
  const s = String(v)
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

function csvValue(v: string | number | null, kind?: ColKind) {
  if (v === null) return ""
  if (kind === "datetime" && typeof v === "string") {
    const d = new Date(v)
    const pad = (n: number) => String(n).padStart(2, "0")
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
  }
  return v
}

/** UTF-8 CSV with BOM so Excel shows Thai correctly */
export function downloadCsv(filename: string, result: ReportResult, meta: string[][] = []) {
  const lines = [
    ...meta.map((m) => m.map(csvCell).join(",")),
    ...(meta.length ? [""] : []),
    result.columns.map((c) => csvCell(c.label)).join(","),
    ...result.rows.map((r) => result.columns.map((c) => csvCell(csvValue(r[c.key] ?? null, c.kind))).join(",")),
  ]
  const blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" })
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
