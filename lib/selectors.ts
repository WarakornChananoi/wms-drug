import type { StockStatus } from "./constants"
import { drugName } from "./drug-meta"
import type {
  Branch,
  BranchItem,
  Database,
  Drug,
  ID,
  Requisition,
  StockLot,
  StockTx,
} from "./types"

export const DAY_MS = 86400000

export function daysUntil(date: string, now = new Date()) {
  const d = new Date(date.length === 10 ? `${date}T00:00:00` : date)
  const t = new Date(now)
  t.setHours(0, 0, 0, 0)
  return Math.round((d.getTime() - t.getTime()) / DAY_MS)
}

export function stockStatus(qty: number, min: number, max: number): StockStatus {
  if (qty <= 0) return "out"
  // no reorder point set (e.g. stock imported from a file): only "out" and "over" apply
  if (min <= 0) return max > 0 && qty > max * 1.25 ? "over" : "healthy"
  if (qty <= Math.max(1, Math.floor(min * 0.5))) return "critical"
  if (qty <= min) return "low"
  if (max > 0 && qty > max * 1.25) return "over"
  return "healthy"
}

/** FEFO order; lots without an expiry date go last */
export function byExpiry(a: StockLot, b: StockLot) {
  const ea = a.expiryDate ?? "9999-12-31"
  const eb = b.expiryDate ?? "9999-12-31"
  return ea === eb ? a.receivedAt.localeCompare(b.receivedAt) : ea.localeCompare(eb)
}

/** value of one unit of a drug: the central base-unit selling price */
export function unitValue(drug: Drug | undefined) {
  return drug?.price ?? 0
}

// ---------- memoized indexes (keyed by array identity) ----------
const lotIndexCache = new WeakMap<StockLot[], Map<string, StockLot[]>>()
export function lotIndex(lots: StockLot[]) {
  let idx = lotIndexCache.get(lots)
  if (!idx) {
    idx = new Map()
    for (const l of lots) {
      if (l.qty <= 0) continue
      const k = `${l.branchId}|${l.drugId}`
      const arr = idx.get(k)
      if (arr) arr.push(l)
      else idx.set(k, [l])
    }
    for (const arr of idx.values()) arr.sort(byExpiry)
    lotIndexCache.set(lots, idx)
  }
  return idx
}

export function lotsAt(db: Database, branchId: ID, drugId: ID) {
  return lotIndex(db.lots).get(`${branchId}|${drugId}`) ?? []
}

export function qtyAt(db: Database, branchId: ID, drugId: ID) {
  return lotsAt(db, branchId, drugId).reduce((s, l) => s + l.qty, 0)
}

const drugMapCache = new WeakMap<Drug[], Map<ID, Drug>>()
export function drugMap(drugs: Drug[]) {
  let m = drugMapCache.get(drugs)
  if (!m) {
    m = new Map(drugs.map((d) => [d.id, d]))
    drugMapCache.set(drugs, m)
  }
  return m
}

const branchMapCache = new WeakMap<Branch[], Map<ID, Branch>>()
export function branchMap(branches: Branch[]) {
  let m = branchMapCache.get(branches)
  if (!m) {
    m = new Map(branches.map((b) => [b.id, b]))
    branchMapCache.set(branches, m)
  }
  return m
}

export function userName(db: Database, id: ID | null | undefined) {
  if (!id) return "-"
  return db.users.find((u) => u.id === id)?.name ?? "ไม่ทราบชื่อ"
}

export function pharmacyBranches(db: Database, pharmacyId: ID | null | undefined) {
  return db.branches.filter((b) => b.pharmacyId === pharmacyId && b.active)
}

export function mainBranchOf(db: Database, pharmacyId: ID | null | undefined) {
  return db.branches.find((b) => b.pharmacyId === pharmacyId && b.type === "main")
}

// ---------- stock rows ----------
export interface StockRow {
  drug: Drug
  item: BranchItem | null
  min: number
  max: number
  qty: number
  value: number
  lots: StockLot[]
  nextExpiry: string | null
  daysToExpiry: number | null
  status: StockStatus
}

export function branchStock(db: Database, branchId: ID, now = new Date()): StockRow[] {
  const branch = branchMap(db.branches).get(branchId)
  if (!branch) return []
  const dm = drugMap(db.drugs)
  const items = db.branchItems.filter((i) => i.branchId === branchId)
  const seen = new Set<ID>()
  const rows: StockRow[] = []
  const idx = lotIndex(db.lots)
  const push = (drug: Drug, item: BranchItem | null) => {
    if (seen.has(drug.id)) return
    seen.add(drug.id)
    const lots = idx.get(`${branchId}|${drug.id}`) ?? []
    const qty = lots.reduce((s, l) => s + l.qty, 0)
    const value = lots.reduce((s, l) => s + l.qty * l.cost, 0)
    const min = item?.min ?? 0
    const max = item?.max ?? 0
    const nextExpiry = lots.find((l) => l.expiryDate)?.expiryDate ?? null
    rows.push({
      drug,
      item,
      min,
      max,
      qty,
      value,
      lots,
      nextExpiry,
      daysToExpiry: nextExpiry ? daysUntil(nextExpiry, now) : null,
      status: stockStatus(qty, min, max),
    })
  }
  for (const it of items) {
    const d = dm.get(it.drugId)
    if (d && d.active && d.pharmacyId === branch.pharmacyId) push(d, it)
  }
  // drugs that have stock but no settings row
  for (const [k, lots] of idx) {
    if (!k.startsWith(`${branchId}|`) || !lots.length) continue
    const d = dm.get(lots[0].drugId)
    if (d && d.active) push(d, null)
  }
  return rows
}

export function healthPercent(rows: StockRow[]) {
  if (!rows.length) return 100
  const ok = rows.filter((r) => r.status === "healthy" || r.status === "over").length
  return Math.round((ok / rows.length) * 100)
}

export function networkQty(db: Database, drugId: ID, pharmacyId: ID) {
  const ids = new Set(pharmacyBranches(db, pharmacyId).map((b) => b.id))
  return db.lots
    .filter((l) => l.drugId === drugId && ids.has(l.branchId))
    .reduce((s, l) => s + l.qty, 0)
}

// ---------- time series ----------
export function dayKey(d: Date) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, "0")
  const day = String(d.getDate()).padStart(2, "0")
  return `${y}-${m}-${day}`
}

export function lastNDays(n: number, now = new Date()) {
  const out: string[] = []
  const t = new Date(now)
  t.setHours(12, 0, 0, 0)
  for (let i = n - 1; i >= 0; i--) out.push(dayKey(new Date(t.getTime() - i * DAY_MS)))
  return out
}

export function txInRange(db: Database, branchIds: Set<ID>, fromMs: number, toMs = Infinity) {
  return db.transactions.filter((t) => {
    if (!branchIds.has(t.branchId)) return false
    const ms = new Date(t.at).getTime()
    return ms >= fromMs && ms <= toMs
  })
}

/** daily totals (absolute qty and value) per tx type */
export function dailySeries(
  db: Database,
  branchIds: Set<ID>,
  days: number,
  types: StockTx["type"][],
  now = new Date()
) {
  const keys = lastNDays(days, now)
  const from = new Date(`${keys[0]}T00:00:00`).getTime()
  const dm = drugMap(db.drugs)
  const base = Object.fromEntries(
    keys.map((k) => [k, Object.fromEntries(types.map((t) => [t, 0])) as Record<string, number>])
  )
  const value = Object.fromEntries(keys.map((k) => [k, 0]))
  for (const t of txInRange(db, branchIds, from)) {
    if (!types.includes(t.type)) continue
    const k = dayKey(new Date(t.at))
    if (!base[k]) continue
    base[k][t.type] += Math.abs(t.qty)
    value[k] += Math.abs(t.qty) * unitValue(dm.get(t.drugId))
  }
  return keys.map((k) => ({ date: k, ...base[k], value: Math.round(value[k]) })) as Array<
    { date: string; value: number } & Record<string, string | number>
  >
}

export interface StockHistoryPoint {
  date: string
  units: number
  value: number
  /** drugs with stock on hand */
  skus: number
  /** drugs at or under the reorder point (low + critical) */
  low: number
  out: number
}

/**
 * End-of-day stock of one branch for the last `days` days, rebuilt backwards from today's rows
 * by undoing each day's (signed) transactions. Today's point equals the rows themselves.
 * Past value is priced at today's average unit cost per drug.
 */
export function stockHistory(db: Database, branchId: ID, rows: StockRow[], days: number, now = new Date()): StockHistoryPoint[] {
  const keys = lastNDays(days, now)
  const qty = new Map<ID, number>()
  const cost = new Map<ID, number>()
  const byDrug = new Map<ID, StockRow>()
  for (const r of rows) {
    qty.set(r.drug.id, r.qty)
    cost.set(r.drug.id, r.qty > 0 ? r.value / r.qty : unitValue(r.drug))
    byDrug.set(r.drug.id, r)
  }
  const from = new Date(`${keys[0]}T00:00:00`).getTime()
  const delta = new Map<string, Map<ID, number>>()
  for (const t of txInRange(db, new Set([branchId]), from)) {
    if (!byDrug.has(t.drugId)) continue
    const k = dayKey(new Date(t.at))
    const m = delta.get(k) ?? new Map<ID, number>()
    m.set(t.drugId, (m.get(t.drugId) ?? 0) + t.qty)
    delta.set(k, m)
  }
  const out: StockHistoryPoint[] = []
  for (let i = keys.length - 1; i >= 0; i--) {
    const p: StockHistoryPoint = { date: keys[i], units: 0, value: 0, skus: 0, low: 0, out: 0 }
    for (const [id, q0] of qty) {
      const q = Math.max(0, q0)
      const r = byDrug.get(id)!
      const s = stockStatus(q, r.min, r.max)
      p.units += q
      p.value += q * (cost.get(id) ?? 0)
      if (q > 0) p.skus++
      if (s === "low" || s === "critical") p.low++
      if (s === "out") p.out++
    }
    p.value = Math.round(p.value)
    out.unshift(p)
    // step back to the end of the previous day
    for (const [id, d] of delta.get(keys[i]) ?? []) qty.set(id, (qty.get(id) ?? 0) - d)
  }
  return out
}

export type MovementPeriod = "day" | "week" | "month" | "year"

/** how many buckets each period shows */
export const MOVEMENT_SPAN: Record<MovementPeriod, number> = { day: 30, week: 12, month: 12, year: 5 }

export interface MovementPoint {
  /** bucket start, yyyy-mm-dd */
  date: string
  /** last day of the bucket (today for the current one), yyyy-mm-dd */
  end: string
  /** units on hand at the end of the bucket */
  units: number
  /** units in (by the `flow` rule) during the bucket */
  in: number
  /** units out (by the `flow` rule) during the bucket */
  out: number
}

export interface MovementOptions {
  /** only this drug */
  drugId?: ID
  /** which transactions count as in / out; default: supplier receipts in, transfers to branches out */
  flow?: (t: StockTx) => "in" | "out" | null
}

const warehouseFlow = (t: StockTx) => (t.type === "receive" ? "in" : t.type === "transfer_out" ? "out" : null)
/** every increase is in, every decrease is out */
export const signFlow = (t: StockTx) => (t.qty > 0 ? "in" : t.qty < 0 ? "out" : null)

function bucketStarts(period: MovementPeriod, count: number, now: Date) {
  const t = new Date(now)
  t.setHours(0, 0, 0, 0)
  if (period === "week") t.setDate(t.getDate() - ((t.getDay() + 6) % 7)) // monday
  if (period === "month") t.setDate(1)
  if (period === "year") t.setMonth(0, 1)
  const out: Date[] = []
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(t)
    if (period === "day") d.setDate(d.getDate() - i)
    if (period === "week") d.setDate(d.getDate() - i * 7)
    if (period === "month") d.setMonth(d.getMonth() - i)
    if (period === "year") d.setFullYear(d.getFullYear() - i)
    out.push(d)
  }
  return out
}

/**
 * Stock level of one branch at the end of each day / week / month / year, rebuilt backwards from
 * today's rows like `stockHistory`, with the units in and out inside each bucket.
 */
export function stockMovement(
  db: Database,
  branchId: ID,
  rows: StockRow[],
  period: MovementPeriod,
  { drugId, flow = warehouseFlow }: MovementOptions = {},
  now = new Date()
): MovementPoint[] {
  const starts = bucketStarts(period, MOVEMENT_SPAN[period], now)
  const nowMs = now.getTime()
  const qty = new Map<ID, number>(rows.filter((r) => !drugId || r.drug.id === drugId).map((r) => [r.drug.id, r.qty]))
  const txs = db.transactions
    .filter((t) => t.branchId === branchId && (!drugId || t.drugId === drugId))
    .map((t) => ({ t, ms: new Date(t.at).getTime() }))
    .filter((x) => x.ms >= starts[0].getTime() && x.ms <= nowMs)
    .sort((a, b) => b.ms - a.ms)
  const out: MovementPoint[] = []
  let j = 0
  for (let i = starts.length - 1; i >= 0; i--) {
    const startMs = starts[i].getTime()
    let units = 0
    for (const q of qty.values()) units += Math.max(0, q)
    const end = i === starts.length - 1 ? new Date(now) : new Date(starts[i + 1].getTime() - 1)
    const p: MovementPoint = { date: dayKey(starts[i]), end: dayKey(end), units, in: 0, out: 0 }
    // undo this bucket's transactions to step back to the end of the previous one
    for (; j < txs.length && txs[j].ms >= startMs; j++) {
      const { t } = txs[j]
      const f = flow(t)
      if (f) p[f] += Math.abs(t.qty)
      if (qty.has(t.drugId)) qty.set(t.drugId, qty.get(t.drugId)! - t.qty)
    }
    out.unshift(p)
  }
  return out
}

/** lots expiring in each of `buckets` equal slices of the next `withinDays` days (already-expired lots go in the first) */
export function expiryBuckets(daysLeft: number[], withinDays: number, buckets = 6) {
  const size = Math.max(1, Math.ceil(withinDays / buckets))
  const out = new Array<number>(buckets).fill(0)
  for (const d of daysLeft) {
    if (d > withinDays) continue
    out[Math.min(buckets - 1, Math.max(0, Math.floor(d / size)))]++
  }
  return out
}

/** sums `values` in consecutive groups of `size` (e.g. 14 days into 7 two-day bars) */
export function bucketSum(values: number[], size: number) {
  const out: number[] = []
  for (let i = 0; i < values.length; i += size) out.push(values.slice(i, i + size).reduce((s, v) => s + v, 0))
  return out
}

/** % change from `prev` to `cur`; null when there is no base to compare with */
export function pctChange(cur: number, prev: number) {
  if (!prev) return cur ? null : 0
  return ((cur - prev) / Math.abs(prev)) * 100
}

/** sum of the last half of a series against the first half, as a % change */
export function halfOverHalf(values: number[]) {
  const h = Math.floor(values.length / 2)
  const sum = (a: number[]) => a.reduce((s, v) => s + v, 0)
  return pctChange(sum(values.slice(-h)), sum(values.slice(0, h)))
}

export function topDrugs(
  db: Database,
  branchIds: Set<ID>,
  days: number,
  type: StockTx["type"],
  limit = 6,
  now = new Date()
) {
  const from = now.getTime() - days * DAY_MS
  const dm = drugMap(db.drugs)
  const sum = new Map<ID, number>()
  for (const t of txInRange(db, branchIds, from)) {
    if (t.type !== type) continue
    sum.set(t.drugId, (sum.get(t.drugId) ?? 0) + Math.abs(t.qty))
  }
  return [...sum.entries()]
    .map(([id, qty]) => ({ drug: dm.get(id)!, qty, value: qty * unitValue(dm.get(id)) }))
    .filter((x) => x.drug)
    .sort((a, b) => b.value - a.value)
    .slice(0, limit)
}

// ---------- alerts ----------
export type AlertKind =
  | "out"
  | "low"
  | "expired"
  | "expiring"
  | "req_pending"
  | "req_approved"
  | "req_shipped"
  | "stale"

export interface StockAlert {
  id: string
  kind: AlertKind
  level: "critical" | "warning" | "info"
  branchId: ID
  drugId?: ID
  title: string
  message: string
  link: string
  sortKey: number
}

export function computeAlerts(db: Database, branchIds: ID[], now = new Date()): StockAlert[] {
  const out: StockAlert[] = []
  const bm = branchMap(db.branches)
  const { expiryWarnDays, expiryCriticalDays, staleUpdateDays } = db.settings
  for (const bid of branchIds) {
    const branch = bm.get(bid)
    if (!branch) continue
    const rows = branchStock(db, bid, now)
    for (const r of rows) {
      const name = drugName(r.drug)
      if (r.status === "out") {
        out.push({ id: `out:${bid}:${r.drug.id}`, kind: "out", level: "critical", branchId: bid, drugId: r.drug.id, title: "ยาหมดสต็อก", message: `${name} หมดที่${branch.shortName}`, link: `/inventory?branch=${bid}&status=out`, sortKey: 0 })
      } else if (r.status === "critical" || r.status === "low") {
        out.push({ id: `low:${bid}:${r.drug.id}`, kind: "low", level: r.status === "critical" ? "critical" : "warning", branchId: bid, drugId: r.drug.id, title: r.status === "critical" ? "ยาใกล้หมด (วิกฤต)" : "ยาต่ำกว่าจุดสั่งซื้อ", message: `${name} เหลือ ${r.qty.toLocaleString()} ${r.drug.unit} (ขั้นต่ำ ${r.min.toLocaleString()})`, link: `/inventory?branch=${bid}&status=low`, sortKey: r.status === "critical" ? 1 : 3 })
      }
      for (const l of r.lots) {
        if (!l.expiryDate) continue
        const d = daysUntil(l.expiryDate, now)
        if (d < 0) {
          out.push({ id: `exp:${l.id}`, kind: "expired", level: "critical", branchId: bid, drugId: r.drug.id, title: "ยาหมดอายุ", message: `${name} Lot ${l.lotNo} หมดอายุแล้ว (${l.qty.toLocaleString()} ${r.drug.unit})`, link: `/inventory?branch=${bid}&status=expiring`, sortKey: 0.5 })
        } else if (d <= expiryWarnDays) {
          out.push({ id: `expg:${l.id}`, kind: "expiring", level: d <= expiryCriticalDays ? "critical" : "warning", branchId: bid, drugId: r.drug.id, title: `ยาใกล้หมดอายุใน ${d} วัน`, message: `${name} Lot ${l.lotNo} (${l.qty.toLocaleString()} ${r.drug.unit})`, link: `/inventory?branch=${bid}&status=expiring`, sortKey: d <= expiryCriticalDays ? 2 : 4 })
        }
      }
    }
    if (branch.type === "main") {
      const carries = new Set(db.branchItems.map((i) => i.branchId))
      for (const r of db.requisitions) {
        if (r.toBranchId !== bid) continue
        const from = bm.get(r.fromBranchId)?.shortName ?? ""
        if (r.status === "pending")
          out.push({ id: `rq:${r.id}`, kind: "req_pending", level: r.priority === "urgent" ? "warning" : "info", branchId: bid, title: `ใบเบิกรออนุมัติ ${r.code}`, message: `${from} ขอเบิก ${r.items.length} รายการ${r.priority === "urgent" ? " (ด่วน)" : ""}`, link: `/requisitions/${r.id}`, sortKey: 2.5 })
        if (r.status === "approved")
          out.push({ id: `rqa:${r.id}`, kind: "req_approved", level: "info", branchId: bid, title: `รอจัดส่ง ${r.code}`, message: `อนุมัติแล้ว รอจัดส่งไป${from}`, link: `/requisitions/${r.id}`, sortKey: 3.5 })
      }
      for (const b of db.branches) {
        if (b.pharmacyId !== branch.pharmacyId || b.type !== "sub" || !b.active) continue
        if (!carries.has(b.id)) continue // nothing stocked yet: nothing to update
        const days = b.lastStockUpdateAt ? -daysUntil(b.lastStockUpdateAt, now) : Infinity
        if (days >= staleUpdateDays)
          out.push({ id: `stale:${b.id}`, kind: "stale", level: "warning", branchId: bid, title: "สาขาไม่ได้อัปเดตสต็อก", message: `${b.shortName} ไม่ได้อัปเดตสต็อกมา ${Number.isFinite(days) ? `${days} วัน` : "นาน"}`, link: `/monitor?branch=${b.id}`, sortKey: 3 })
      }
    } else {
      for (const r of db.requisitions) {
        if (r.fromBranchId !== bid) continue
        if (r.status === "shipped")
          out.push({ id: `rqs:${r.id}`, kind: "req_shipped", level: "info", branchId: bid, title: `ยากำลังจัดส่ง ${r.code}`, message: "กดยืนยันรับยาเมื่อได้รับของแล้ว", link: `/requisitions/${r.id}`, sortKey: 2 })
      }
    }
  }
  return out.sort((a, b) => a.sortKey - b.sortKey)
}

// ---------- requisitions ----------
/** value of a requisition at the central selling price, using the most advanced quantity known */
export function reqValue(db: Database, r: Requisition) {
  const dm = drugMap(db.drugs)
  return r.items.reduce(
    (s, it) => s + (it.receivedQty ?? it.shippedQty ?? it.approvedQty ?? it.requestedQty) * unitValue(dm.get(it.drugId)),
    0
  )
}

/** lots that have an expiry date (stock imported from a file has none) */
export function hasExpiry(l: StockLot): l is StockLot & { expiryDate: string } {
  return l.expiryDate !== null
}
