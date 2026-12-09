/**
 * Pure state transitions. Each function takes the current database and
 * returns a new one (never mutates the input), so they can be passed to
 * `useDB.getState().commit(...)`.
 */
import { acceptPrices, priceDiffs, seedBranchPrices, setCentralPrices } from "./central"
import { lotsAt, mainBranchOf, qtyAt } from "./selectors"
import type {
  AppNotification,
  Branch,
  BranchItem,
  Database,
  Drug,
  ID,
  NotificationLevel,
  Pharmacy,
  PriceSchedule,
  PriceScheduleLine,
  ReqItem,
  Requisition,
  Role,
  Settings,
  StockLot,
  StockTx,
  User,
} from "./types"

export function uid(prefix: string) {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`
}

const nowIso = () => new Date().toISOString()

function makeTx(t: Omit<StockTx, "id" | "at"> & { at?: string }): StockTx {
  return { id: uid("tx"), at: t.at ?? nowIso(), ...t }
}

function notification(
  db: Database,
  branchId: ID,
  n: { type: AppNotification["type"]; level: NotificationLevel; title: string; message: string; link?: string },
  by?: ID
): AppNotification {
  const branch = db.branches.find((b) => b.id === branchId)
  return {
    id: uid("ntf"),
    pharmacyId: branch?.pharmacyId ?? "",
    branchId,
    createdAt: nowIso(),
    readBy: by ? [by] : [],
    ...n,
  }
}

/** FEFO consumption — returns updated lots and the parts taken */
function consumeLots(lots: StockLot[], db: Database, branchId: ID, drugId: ID, qty: number) {
  const order = lotsAt(db, branchId, drugId).map((l) => l.id)
  const take = new Map<ID, number>()
  let left = qty
  for (const id of order) {
    if (left <= 0) break
    const l = lots.find((x) => x.id === id)!
    const t = Math.min(l.qty, left)
    take.set(id, t)
    left -= t
  }
  const parts: { lot: StockLot; qty: number }[] = []
  const next = lots.map((l) => {
    const t = take.get(l.id)
    if (!t) return l
    parts.push({ lot: l, qty: t })
    return { ...l, qty: l.qty - t }
  })
  return { lots: next.filter((l) => l.qty > 0), parts, shortage: Math.max(0, left) }
}

function ensureItem(items: BranchItem[], branch: Branch, drug: Drug): BranchItem[] {
  if (items.some((i) => i.branchId === branch.id && i.drugId === drug.id)) return items
  // no reorder point in the drug list: set per branch on the stock page
  return [...items, { id: uid("bi"), branchId: branch.id, drugId: drug.id, min: 0, max: 0, location: "" }]
}

// ---------------------------------------------------------------------------
// Drugs
// ---------------------------------------------------------------------------

export type DrugInput = Omit<Drug, "id" | "createdAt" | "updatedAt" | "active" | "pharmacyId">

export function addDrug(
  db: Database,
  pharmacyId: ID,
  input: DrugInput,
  initial: { lotNo: string; expiryDate: string | null; qty: number } | null,
  userId: ID
): [Database, Drug] {
  const drug: Drug = { ...input, id: uid("drg"), pharmacyId, active: true, createdAt: nowIso(), updatedAt: nowIso() }
  let next: Database = { ...db, drugs: [...db.drugs, drug] }
  const main = mainBranchOf(db, pharmacyId)
  if (main) {
    next = { ...next, branchItems: ensureItem(next.branchItems, main, drug) }
    if (initial && initial.qty > 0) {
      next = receiveStock(next, { branchId: main.id, drugId: drug.id, lotNo: initial.lotNo, expiryDate: initial.expiryDate, qty: initial.qty, cost: drug.price ?? 0, note: "ยอดเริ่มต้น" }, userId)
    }
  }
  return [next, drug]
}

export function updateDrug(db: Database, id: ID, patch: Partial<Drug>): Database {
  return {
    ...db,
    drugs: db.drugs.map((d) => (d.id === id ? { ...d, ...patch, updatedAt: nowIso() } : d)),
  }
}

/** soft delete: keeps history/reports intact */
export function deleteDrug(db: Database, id: ID): Database {
  return updateDrug(db, id, { active: false })
}

// ---------------------------------------------------------------------------
// Stock
// ---------------------------------------------------------------------------

export function receiveStock(
  db: Database,
  input: { branchId: ID; drugId: ID; lotNo: string; expiryDate: string | null; qty: number; cost: number; note?: string },
  userId: ID
): Database {
  const branch = db.branches.find((b) => b.id === input.branchId)!
  const drug = db.drugs.find((d) => d.id === input.drugId)!
  const existing = db.lots.find(
    (l) => l.branchId === input.branchId && l.drugId === input.drugId && l.lotNo === input.lotNo && l.expiryDate === input.expiryDate
  )
  const lots = existing
    ? db.lots.map((l) => (l === existing ? { ...l, qty: l.qty + input.qty } : l))
    : [
        ...db.lots,
        {
          id: uid("lot"),
          branchId: input.branchId,
          drugId: input.drugId,
          lotNo: input.lotNo,
          expiryDate: input.expiryDate,
          qty: input.qty,
          cost: input.cost,
          receivedAt: nowIso(),
          source: "supplier" as const,
        },
      ]
  return {
    ...db,
    lots,
    branchItems: ensureItem(db.branchItems, branch, drug),
    transactions: [
      ...db.transactions,
      makeTx({ branchId: input.branchId, drugId: input.drugId, lotNo: input.lotNo, type: "receive", qty: input.qty, note: input.note, by: userId }),
    ],
  }
}

export function adjustLot(
  db: Database,
  input: { lotId: ID; delta: number; type: "adjust" | "dispose"; note: string },
  userId: ID
): Database {
  const lot = db.lots.find((l) => l.id === input.lotId)
  if (!lot || input.delta === 0) return db
  const delta = Math.max(-lot.qty, input.delta)
  return {
    ...db,
    lots: db.lots.map((l) => (l.id === lot.id ? { ...l, qty: l.qty + delta } : l)).filter((l) => l.qty > 0),
    transactions: [
      ...db.transactions,
      makeTx({ branchId: lot.branchId, drugId: lot.drugId, lotNo: lot.lotNo, type: input.type, qty: delta, note: input.note, by: userId }),
    ],
  }
}

export function setBranchItem(
  db: Database,
  branchId: ID,
  drugId: ID,
  patch: { min: number; max: number; location: string }
): Database {
  const exists = db.branchItems.some((i) => i.branchId === branchId && i.drugId === drugId)
  return {
    ...db,
    branchItems: exists
      ? db.branchItems.map((i) => (i.branchId === branchId && i.drugId === drugId ? { ...i, ...patch } : i))
      : [...db.branchItems, { id: uid("bi"), branchId, drugId, ...patch }],
  }
}

/** Sub-branch stock update: record dispensed quantities (FEFO) */
export function recordDispense(
  db: Database,
  branchId: ID,
  items: { drugId: ID; qty: number }[],
  note: string,
  userId: ID
): Database {
  let lots = db.lots
  const txs: StockTx[] = []
  const recorded: { drugId: ID; systemQty: number; qty: number }[] = []
  for (const it of items) {
    if (it.qty <= 0) continue
    const systemQty = qtyAt({ ...db, lots }, branchId, it.drugId)
    const r = consumeLots(lots, { ...db, lots }, branchId, it.drugId, it.qty)
    lots = r.lots
    const taken = it.qty - r.shortage
    if (taken <= 0) continue
    r.parts.forEach((p) =>
      txs.push(makeTx({ branchId, drugId: it.drugId, lotNo: p.lot.lotNo, type: "dispense", qty: -p.qty, by: userId, note: note || undefined }))
    )
    recorded.push({ drugId: it.drugId, systemQty, qty: taken })
  }
  return finishStockUpdate(db, branchId, "dispense", lots, txs, recorded, note, userId)
}

/** Sub-branch stock update: physical count — differences become adjustments */
export function recordCount(
  db: Database,
  branchId: ID,
  items: { drugId: ID; counted: number }[],
  note: string,
  userId: ID
): Database {
  let lots = db.lots
  const txs: StockTx[] = []
  const recorded: { drugId: ID; systemQty: number; qty: number }[] = []
  for (const it of items) {
    const cur = { ...db, lots }
    const systemQty = qtyAt(cur, branchId, it.drugId)
    recorded.push({ drugId: it.drugId, systemQty, qty: it.counted })
    const diff = it.counted - systemQty
    if (diff === 0) continue
    if (diff < 0) {
      const r = consumeLots(lots, cur, branchId, it.drugId, -diff)
      lots = r.lots
      r.parts.forEach((p) =>
        txs.push(makeTx({ branchId, drugId: it.drugId, lotNo: p.lot.lotNo, type: "adjust", qty: -p.qty, by: userId, note: "ปรับยอดจากการนับสต็อก" }))
      )
    } else {
      const latest = [...lotsAt(cur, branchId, it.drugId)].pop()
      if (latest) {
        lots = lots.map((l) => (l.id === latest.id ? { ...l, qty: l.qty + diff } : l))
        txs.push(makeTx({ branchId, drugId: it.drugId, lotNo: latest.lotNo, type: "adjust", qty: diff, by: userId, note: "ปรับยอดจากการนับสต็อก" }))
      } else {
        const drug = db.drugs.find((d) => d.id === it.drugId)!
        const expiry = new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10)
        const lotNo = `ADJ-${Date.now().toString(36).toUpperCase().slice(-5)}`
        lots = [...lots, { id: uid("lot"), branchId, drugId: it.drugId, lotNo, expiryDate: expiry, qty: diff, cost: drug.price ?? 0, receivedAt: nowIso(), source: "adjust" }]
        txs.push(makeTx({ branchId, drugId: it.drugId, lotNo, type: "adjust", qty: diff, by: userId, note: "พบยาเกินจากการนับสต็อก" }))
      }
    }
  }
  return finishStockUpdate(db, branchId, "count", lots, txs, recorded, note, userId)
}

function finishStockUpdate(
  db: Database,
  branchId: ID,
  type: "dispense" | "count",
  lots: StockLot[],
  txs: StockTx[],
  items: { drugId: ID; systemQty: number; qty: number }[],
  note: string,
  userId: ID
): Database {
  const branch = db.branches.find((b) => b.id === branchId)!
  const main = mainBranchOf(db, branch.pharmacyId)
  const at = nowIso()
  const notifications = [...db.notifications]
  if (main) {
    notifications.unshift(
      notification(db, main.id, {
        type: "update",
        level: "info",
        title: `${branch.shortName} อัปเดตสต็อกแล้ว`,
        message: type === "dispense" ? `บันทึกการจ่ายยา ${items.length} รายการ` : `นับสต็อก ${items.length} รายการ (ปรับยอด ${txs.length} รายการ)`,
        link: `/monitor?branch=${branchId}`,
      }, userId)
    )
  }
  return {
    ...db,
    lots,
    transactions: [...db.transactions, ...txs],
    branches: db.branches.map((b) => (b.id === branchId ? { ...b, lastStockUpdateAt: at } : b)),
    stockUpdates: [
      ...db.stockUpdates,
      {
        id: uid("su"),
        pharmacyId: branch.pharmacyId,
        branchId,
        type,
        at,
        by: userId,
        items,
        itemCount: items.length,
        totalQty: items.reduce((s, i) => s + i.qty, 0),
        note: note || undefined,
      },
    ],
    notifications,
  }
}

// ---------------------------------------------------------------------------
// Central warehouse → branch (no requisition)
// ---------------------------------------------------------------------------

export interface AssignResult {
  /** drugs newly registered at the branch */
  added: number
  /** units moved from the central warehouse */
  moved: number
  /** drugs that got less than asked for (not enough central stock) */
  short: { drugId: ID; asked: number; moved: number }[]
}

/**
 * The central warehouse adds drugs to a branch directly: each drug is registered at the branch
 * (with the central prices in effect), and when a quantity is given it is moved from the central
 * stock lot by lot (FEFO), like a requisition that skips approval and shipping.
 */
export function assignToBranch(
  db: Database,
  input: { branchId: ID; items: { drugId: ID; qty: number }[]; note?: string },
  userId: ID
): [Database, AssignResult] {
  const branch = db.branches.find((b) => b.id === input.branchId)!
  const main = mainBranchOf(db, branch.pharmacyId)
  const dm = new Map(db.drugs.map((d) => [d.id, d]))
  const at = nowIso()
  const ref = `AS-${Date.now().toString(36).toUpperCase()}`
  let lots = db.lots
  let branchItems = db.branchItems
  const txs: StockTx[] = []
  const newDrugs: ID[] = []
  const result: AssignResult = { added: 0, moved: 0, short: [] }
  const had = new Set(db.branchItems.filter((i) => i.branchId === branch.id).map((i) => i.drugId))
  for (const it of input.items) {
    const drug = dm.get(it.drugId)
    if (!drug) continue
    if (!had.has(drug.id)) {
      branchItems = ensureItem(branchItems, branch, drug)
      newDrugs.push(drug.id)
      result.added++
    }
    if (!main || it.qty <= 0) continue
    const r = consumeLots(lots, { ...db, lots }, main.id, drug.id, it.qty)
    lots = r.lots
    const moved = it.qty - r.shortage
    if (r.shortage > 0) result.short.push({ drugId: drug.id, asked: it.qty, moved })
    result.moved += moved
    for (const p of r.parts) {
      txs.push(makeTx({ branchId: main.id, drugId: drug.id, lotNo: p.lot.lotNo, type: "transfer_out", qty: -p.qty, refId: ref, note: `เพิ่มเข้า ${branch.shortName} (ไม่ผ่านใบเบิก)`, by: userId, at }))
      txs.push(makeTx({ branchId: branch.id, drugId: drug.id, lotNo: p.lot.lotNo, type: "transfer_in", qty: p.qty, refId: ref, note: "รับจากคลังกลาง (ไม่ผ่านใบเบิก)", by: userId, at }))
      const same = lots.find((l) => l.branchId === branch.id && l.drugId === drug.id && l.lotNo === p.lot.lotNo && l.expiryDate === p.lot.expiryDate)
      lots = same
        ? lots.map((l) => (l === same ? { ...l, qty: l.qty + p.qty } : l))
        : [...lots, { id: uid("lot"), branchId: branch.id, drugId: drug.id, lotNo: p.lot.lotNo, expiryDate: p.lot.expiryDate, qty: p.qty, cost: p.lot.cost, receivedAt: at, source: "transfer" as const, refId: ref }]
    }
  }
  const prices = seedBranchPrices(db, branch.id, newDrugs, userId)
  const parts = [result.added && `ยาใหม่ ${result.added} รายการ`, result.moved && `โอนยา ${result.moved.toLocaleString()} หน่วย`].filter(Boolean)
  const next: Database = {
    ...db,
    lots,
    branchItems,
    branchPrices: [...db.branchPrices, ...prices],
    transactions: [...db.transactions, ...txs],
    notifications: parts.length
      ? [
          notification(db, branch.id, {
            type: "stock",
            level: "info",
            title: "คลังกลางเพิ่มยาเข้าสาขา",
            message: `${parts.join(" · ")}${input.note ? ` — ${input.note}` : ""}`,
            link: "/inventory",
          }, userId),
          ...db.notifications,
        ]
      : db.notifications,
  }
  return [next, result]
}

/** A branch accepts the central prices it has reviewed. */
export function acceptBranchPrices(db: Database, branchId: ID, lines: { drugId: ID; uom: string; price: number }[], userId: ID): Database {
  return acceptPrices(db, branchId, lines, userId)
}

const lineKey = (l: { drugId: ID; uom: string }) => `${l.drugId}|${l.uom}`
const sameMinute = (a: string, b: string) => Math.floor(new Date(a).getTime() / 60000) === Math.floor(new Date(b).getTime() / 60000)

/**
 * Save a scheduled price update (create, or edit when `id` is given). Schedules are kept per branch
 * and date/time: saving at a time the branch already has a schedule for merges the lines into it
 * (the new prices win), and an edited schedule moved onto it is folded in.
 */
export function savePriceSchedule(
  db: Database,
  input: { id?: ID | null; branchId: ID; runAt: string; lines: PriceScheduleLine[]; note?: string; merge?: boolean },
  userId: ID
): [Database, PriceSchedule] {
  const list = db.priceSchedules ?? []
  const at = nowIso()
  const editing = input.id ? list.find((s) => s.id === input.id && s.status === "pending") : undefined
  const into =
    input.merge === false
      ? undefined
      : list.find((s) => s.status === "pending" && s.branchId === input.branchId && s.id !== editing?.id && sameMinute(s.runAt, input.runAt))
  const byKey = new Map<string, PriceScheduleLine>()
  for (const l of into?.lines ?? []) byKey.set(lineKey(l), l)
  for (const l of input.lines) byKey.set(lineKey(l), { drugId: l.drugId, uom: l.uom, price: l.price })
  const lines = [...byKey.values()]
  const drugIds = [...new Set([...(into && !into.lines ? into.drugIds : []), ...lines.map((l) => l.drugId)])]
  const note = input.note?.trim() || undefined

  if (into) {
    const s: PriceSchedule = { ...into, lines, drugIds, note: note ?? into.note, updatedAt: at, updatedBy: userId }
    const priceSchedules = list.filter((x) => x.id !== editing?.id).map((x) => (x.id === into.id ? s : x))
    return [{ ...db, priceSchedules }, s]
  }
  if (editing) {
    const s: PriceSchedule = { ...editing, runAt: input.runAt, lines, drugIds, note, updatedAt: at, updatedBy: userId }
    return [{ ...db, priceSchedules: list.map((x) => (x.id === s.id ? s : x)) }, s]
  }
  const s: PriceSchedule = {
    id: uid("ps"),
    branchId: input.branchId,
    drugIds,
    lines,
    runAt: input.runAt,
    note,
    status: "pending",
    createdAt: at,
    createdBy: userId,
    doneAt: null,
  }
  return [{ ...db, priceSchedules: [...list, s] }, s]
}

export function cancelPriceSchedule(db: Database, id: ID): Database {
  const list = db.priceSchedules ?? []
  if (!list.some((s) => s.id === id && s.status === "pending")) return db
  return { ...db, priceSchedules: list.map((s) => (s.id === id ? { ...s, status: "cancelled" as const, doneAt: nowIso() } : s)) }
}

/** pending schedules whose time has come, earliest first */
export function duePriceSchedules(db: Database, now = new Date()): PriceSchedule[] {
  const t = now.getTime()
  return (db.priceSchedules ?? []).filter((s) => s.status === "pending" && new Date(s.runAt).getTime() <= t).sort((a, b) => a.runAt.localeCompare(b.runAt))
}

/**
 * Set a schedule's prices; returns the finished schedule and a notification. A main branch's
 * schedule sets the central prices (the sub branches then review them); schedules saved for a sub
 * branch by earlier versions set that branch's prices.
 */
function applySchedule(db: Database, s: PriceSchedule, now: Date, userId: ID, early: boolean): [Database, PriceSchedule, AppNotification] {
  const branch = db.branches.find((b) => b.id === s.branchId)
  let next: Database
  let changed: number
  if (branch?.type === "main") {
    ;[next, changed] = setCentralPrices(db, branch.pharmacyId, s.lines ?? [], now)
  } else {
    ;[next, changed] = applyBranchSchedule(db, s, now, userId)
  }
  const done: PriceSchedule = { ...s, status: "done", doneAt: now.toISOString(), applied: changed }
  const items = s.lines?.length ?? s.drugIds.length
  const central = branch?.type === "main"
  const note = notification(next, s.branchId, {
    type: "price",
    level: changed ? "success" : "info",
    title: early ? "อัปเดตราคาที่ตั้งไว้ทันที" : "อัปเดตราคาตามเวลาที่ตั้งไว้",
    message: changed
      ? `เปลี่ยนราคา${central ? "คลังกลาง" : "ขาย"} ${changed.toLocaleString()} จาก ${items.toLocaleString()} รายการที่ตั้งไว้${central ? " — สาขาย่อยจะได้รับแจ้งให้ตรวจสอบราคา" : ""}`
      : `ราคา ${items.toLocaleString()} รายการที่ตั้งไว้ตรงกับราคาปัจจุบันอยู่แล้ว`,
    link: "/inventory",
  })
  return [next, done, note]
}

function applyBranchSchedule(db: Database, s: PriceSchedule, now: Date, userId: ID): [Database, number] {
  let lines: PriceScheduleLine[]
  if (s.lines) {
    const mine = new Map<string, number>()
    for (const p of db.branchPrices) if (p.branchId === s.branchId) mine.set(lineKey(p), p.price)
    lines = s.lines.filter((l) => mine.get(lineKey(l)) !== l.price)
  } else {
    lines = priceDiffs(db, s.branchId, now, new Set(s.drugIds)).map((d) => ({ drugId: d.drug.id, uom: d.uom, price: d.next }))
  }
  return [lines.length ? acceptPrices(db, s.branchId, lines, userId, now) : db, lines.length]
}

function finishSchedules(db: Database, finished: PriceSchedule[], notes: AppNotification[]): Database {
  const byId = new Map(finished.map((s) => [s.id, s]))
  const priceSchedules = (db.priceSchedules ?? []).map((s) => byId.get(s.id) ?? s)
  return { ...db, priceSchedules, notifications: [...notes.reverse(), ...db.notifications] }
}

/** Run the schedules that are due (prices are set by the user who saved the schedule). */
export function runDuePriceSchedules(db: Database, now = new Date()): [Database, PriceSchedule[]] {
  const due = duePriceSchedules(db, now)
  if (!due.length) return [db, []]
  let next = db
  const finished: PriceSchedule[] = []
  const notes: AppNotification[] = []
  for (const s of due) {
    const [d, done, n] = applySchedule(next, s, now, s.updatedBy ?? s.createdBy, false)
    next = d
    finished.push(done)
    notes.push(n)
  }
  return [finishSchedules(next, finished, notes), finished]
}

/** Run a pending schedule now, before its time. */
export function runPriceScheduleNow(db: Database, id: ID, userId: ID, now = new Date()): [Database, PriceSchedule | null] {
  const s = (db.priceSchedules ?? []).find((x) => x.id === id && x.status === "pending")
  if (!s) return [db, null]
  const [next, done, note] = applySchedule(db, s, now, userId, true)
  return [finishSchedules(next, [done], [note]), done]
}

// ---------------------------------------------------------------------------
// Requisitions
// ---------------------------------------------------------------------------

function reqCode(db: Database) {
  const d = new Date()
  const yy = String(d.getFullYear()).slice(2)
  const mm = String(d.getMonth() + 1).padStart(2, "0")
  return `RQ-${yy}${mm}-${String(db.counters.requisition).padStart(4, "0")}`
}

function patchReq(db: Database, id: ID, fn: (r: Requisition) => Requisition): Database {
  return { ...db, requisitions: db.requisitions.map((r) => (r.id === id ? fn(r) : r)) }
}

export function createRequisition(
  db: Database,
  input: { fromBranchId: ID; items: { drugId: ID; qty: number; note?: string }[]; priority: "normal" | "urgent"; note: string },
  userId: ID
): [Database, Requisition] {
  const from = db.branches.find((b) => b.id === input.fromBranchId)!
  const main = mainBranchOf(db, from.pharmacyId)!
  const at = nowIso()
  const listed = new Set(db.branchItems.filter((i) => i.branchId === from.id).map((i) => i.drugId))
  const req: Requisition = {
    id: uid("req"),
    code: reqCode(db),
    pharmacyId: from.pharmacyId,
    fromBranchId: from.id,
    toBranchId: main.id,
    priority: input.priority,
    status: "pending",
    items: input.items
      .filter((i) => i.qty > 0)
      .map((i) => {
        const offList = !listed.has(i.drugId)
        if (offList && !i.note?.trim()) throw new Error("ยานอกรายการของสาขาต้องระบุเหตุผล")
        return { drugId: i.drugId, requestedQty: i.qty, note: i.note?.trim() || undefined, offList }
      }),
    note: input.note || undefined,
    createdBy: userId,
    createdAt: at,
    updatedAt: at,
    history: [{ status: "created", at, by: userId, note: "ส่งคำขอเบิกยา" }],
  }
  const next: Database = {
    ...db,
    requisitions: [req, ...db.requisitions],
    counters: { ...db.counters, requisition: db.counters.requisition + 1 },
    notifications: [
      notification(db, main.id, {
        type: "requisition",
        level: input.priority === "urgent" ? "warning" : "info",
        title: `ใบเบิกใหม่ ${req.code}${input.priority === "urgent" ? " (ด่วน)" : ""}`,
        message: `${from.shortName} ขอเบิกยา ${req.items.length} รายการ${offCount(req) ? ` (นอกรายการสาขา ${offCount(req)})` : ""}`,
        link: `/requisitions/${req.id}`,
      }, userId),
      ...db.notifications,
    ],
  }
  return [next, req]
}

const offCount = (r: Requisition) => r.items.filter((i) => i.offList).length

/**
 * Central approves. `listAdds`: off-list drugs to add to the requesting branch's
 * drug list, with their reorder point (min) and max stock.
 */
export function approveRequisition(
  db: Database,
  id: ID,
  approved: Record<ID, number>,
  note: string,
  userId: ID,
  listAdds: Record<ID, { min: number; max: number }> = {}
): Database {
  const req = db.requisitions.find((r) => r.id === id)!
  const at = nowIso()
  let withList = db
  const added = new Set<ID>()
  for (const it of req.items) {
    const add = listAdds[it.drugId]
    if (!it.offList || !add) continue
    const cur = db.branchItems.find((i) => i.branchId === req.fromBranchId && i.drugId === it.drugId)
    withList = setBranchItem(withList, req.fromBranchId, it.drugId, { min: Math.max(0, add.min), max: Math.max(0, add.max), location: cur?.location ?? "" })
    added.add(it.drugId)
  }
  const next = patchReq(withList, id, (r) => ({
    ...r,
    status: "approved",
    updatedAt: at,
    items: r.items.map((it) => ({ ...it, approvedQty: Math.max(0, approved[it.drugId] ?? it.requestedQty), ...(added.has(it.drugId) && { addedToList: true }) })),
    history: [...r.history, { status: "approved", at, by: userId, note: [note || "อนุมัติใบเบิก", added.size && `เพิ่มยาเข้ารายการสาขา ${added.size} รายการ`].filter(Boolean).join(" · ") }],
  }))
  return {
    ...next,
    notifications: [
      notification(db, req.fromBranchId, { type: "requisition", level: "success", title: `ใบเบิก ${req.code} ได้รับการอนุมัติ`, message: "คลังกลางอนุมัติแล้ว รอจัดส่ง", link: `/requisitions/${id}` }, userId),
      ...next.notifications,
    ],
  }
}

export function rejectRequisition(db: Database, id: ID, reason: string, userId: ID): Database {
  const req = db.requisitions.find((r) => r.id === id)!
  const at = nowIso()
  const next = patchReq(db, id, (r) => ({
    ...r,
    status: "rejected",
    updatedAt: at,
    items: r.items.map((it) => ({ ...it, approvedQty: 0 })),
    history: [...r.history, { status: "rejected", at, by: userId, note: reason || "ไม่อนุมัติ" }],
  }))
  return {
    ...next,
    notifications: [
      notification(db, req.fromBranchId, { type: "requisition", level: "critical", title: `ใบเบิก ${req.code} ไม่ได้รับการอนุมัติ`, message: reason || "ติดต่อคลังกลางเพื่อสอบถาม", link: `/requisitions/${id}` }, userId),
      ...next.notifications,
    ],
  }
}

export function cancelRequisition(db: Database, id: ID, reason: string, userId: ID): Database {
  const at = nowIso()
  return patchReq(db, id, (r) => ({
    ...r,
    status: "cancelled",
    updatedAt: at,
    history: [...r.history, { status: "cancelled", at, by: userId, note: reason || "ยกเลิกใบเบิก" }],
  }))
}

/** Main warehouse ships approved quantities using FEFO lot allocation */
export function shipRequisition(db: Database, id: ID, userId: ID): Database {
  const req = db.requisitions.find((r) => r.id === id)!
  const from = db.branches.find((b) => b.id === req.fromBranchId)!
  let lots = db.lots
  const txs: StockTx[] = []
  const items: ReqItem[] = req.items.map((it) => {
    const want = it.approvedQty ?? 0
    if (want <= 0) return { ...it, shippedQty: 0, lots: [] }
    const r = consumeLots(lots, { ...db, lots }, req.toBranchId, it.drugId, want)
    lots = r.lots
    r.parts.forEach((p) =>
      txs.push(makeTx({ branchId: req.toBranchId, drugId: it.drugId, lotNo: p.lot.lotNo, type: "transfer_out", qty: -p.qty, refId: req.id, note: `จัดส่งไป ${from.shortName}`, by: userId }))
    )
    return {
      ...it,
      shippedQty: want - r.shortage,
      lots: r.parts.map((p) => ({ lotNo: p.lot.lotNo, expiryDate: p.lot.expiryDate, qty: p.qty, cost: p.lot.cost })),
    }
  })
  const at = nowIso()
  const next = patchReq({ ...db, lots, transactions: [...db.transactions, ...txs] }, id, (r) => ({
    ...r,
    status: "shipped",
    items,
    updatedAt: at,
    history: [...r.history, { status: "shipped", at, by: userId, note: "จัดส่งยาออกจากคลังกลาง" }],
  }))
  return {
    ...next,
    notifications: [
      notification(db, req.fromBranchId, { type: "requisition", level: "info", title: `ใบเบิก ${req.code} อยู่ระหว่างจัดส่ง`, message: "กรุณากดยืนยันรับยาเมื่อได้รับของ", link: `/requisitions/${id}` }, userId),
      ...next.notifications,
    ],
  }
}

/** Sub-branch confirms receipt; stock is added lot by lot */
export function receiveRequisition(db: Database, id: ID, received: Record<ID, number>, note: string, userId: ID): Database {
  const req = db.requisitions.find((r) => r.id === id)!
  const branch = db.branches.find((b) => b.id === req.fromBranchId)!
  const at = nowIso()
  let lots = [...db.lots]
  let branchItems = db.branchItems
  const txs: StockTx[] = []
  let discrepancy = false
  const items = req.items.map((it) => {
    const shipped = it.shippedQty ?? 0
    const got = Math.min(shipped, Math.max(0, received[it.drugId] ?? shipped))
    if (got !== shipped) discrepancy = true
    let left = got
    // off-list drugs join the branch's list only when central approved that (see approveRequisition)
    const drug = db.drugs.find((d) => d.id === it.drugId)
    if (drug && !it.offList) branchItems = ensureItem(branchItems, branch, drug)
    for (const pl of it.lots ?? []) {
      if (left <= 0) break
      const q = Math.min(pl.qty, left)
      left -= q
      const existing = lots.find((l) => l.branchId === branch.id && l.drugId === it.drugId && l.lotNo === pl.lotNo)
      if (existing) lots = lots.map((l) => (l === existing ? { ...l, qty: l.qty + q } : l))
      else
        lots.push({ id: uid("lot"), branchId: branch.id, drugId: it.drugId, lotNo: pl.lotNo, expiryDate: pl.expiryDate, qty: q, cost: pl.cost, receivedAt: at, source: "transfer", refId: req.id })
      txs.push(makeTx({ branchId: branch.id, drugId: it.drugId, lotNo: pl.lotNo, type: "transfer_in", qty: q, refId: req.id, note: "รับยาจากคลังกลาง", by: userId }))
    }
    return { ...it, receivedQty: got }
  })
  const next = patchReq({ ...db, lots, branchItems, transactions: [...db.transactions, ...txs] }, id, (r) => ({
    ...r,
    status: "received",
    items,
    updatedAt: at,
    history: [...r.history, { status: "received", at, by: userId, note: note || (discrepancy ? "ได้รับยาไม่ครบตามจำนวนที่จัดส่ง" : "ได้รับยาครบถ้วน") }],
  }))
  return {
    ...next,
    notifications: [
      notification(db, req.toBranchId, {
        type: "requisition",
        level: discrepancy ? "warning" : "success",
        title: `${branch.shortName} รับยาแล้ว (${req.code})`,
        message: discrepancy ? "พบจำนวนรับไม่ตรงกับที่จัดส่ง" : "ได้รับยาครบถ้วน",
        link: `/requisitions/${id}`,
      }, userId),
      ...next.notifications,
    ],
  }
}

// ---------------------------------------------------------------------------
// Organization: pharmacies, branches, users, roles
// ---------------------------------------------------------------------------

export function createPharmacy(
  db: Database,
  input: Omit<Pharmacy, "id" | "createdAt" | "active">,
  main: Omit<Branch, "id" | "pharmacyId" | "createdAt" | "active" | "type" | "lastStockUpdateAt">
): [Database, Pharmacy] {
  const ph: Pharmacy = { ...input, id: uid("ph"), active: true, createdAt: nowIso() }
  const branch: Branch = { ...main, id: uid("br"), pharmacyId: ph.id, type: "main", active: true, createdAt: nowIso(), lastStockUpdateAt: null }
  return [{ ...db, pharmacies: [...db.pharmacies, ph], branches: [...db.branches, branch] }, ph]
}

export function updatePharmacy(db: Database, id: ID, patch: Partial<Pharmacy>): Database {
  return { ...db, pharmacies: db.pharmacies.map((p) => (p.id === id ? { ...p, ...patch } : p)) }
}

export function upsertBranch(db: Database, input: Branch): Database {
  const exists = db.branches.some((b) => b.id === input.id)
  return {
    ...db,
    branches: exists ? db.branches.map((b) => (b.id === input.id ? input : b)) : [...db.branches, input],
  }
}

export function upsertUser(db: Database, input: User): Database {
  const exists = db.users.some((u) => u.id === input.id)
  return { ...db, users: exists ? db.users.map((u) => (u.id === input.id ? input : u)) : [...db.users, input] }
}

export function deleteUser(db: Database, id: ID): Database {
  return { ...db, users: db.users.filter((u) => u.id !== id) }
}

export function upsertRole(db: Database, input: Role): Database {
  const exists = db.roles.some((r) => r.id === input.id)
  return { ...db, roles: exists ? db.roles.map((r) => (r.id === input.id ? input : r)) : [...db.roles, input] }
}

export function deleteRole(db: Database, id: ID): Database {
  if (db.users.some((u) => u.roleId === id)) return db
  return { ...db, roles: db.roles.filter((r) => r.id !== id) }
}

export function touchLogin(db: Database, userId: ID): Database {
  return { ...db, users: db.users.map((u) => (u.id === userId ? { ...u, lastLoginAt: nowIso() } : u)) }
}

// ---------------------------------------------------------------------------
// Notifications & settings
// ---------------------------------------------------------------------------

export function markRead(db: Database, ids: ID[], userId: ID): Database {
  const set = new Set(ids)
  return {
    ...db,
    notifications: db.notifications.map((n) =>
      set.has(n.id) && !n.readBy.includes(userId) ? { ...n, readBy: [...n.readBy, userId] } : n
    ),
  }
}

export function updateSettings(db: Database, patch: Partial<Settings>): Database {
  return { ...db, settings: { ...db.settings, ...patch } }
}
