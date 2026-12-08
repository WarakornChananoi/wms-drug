/**
 * Demo activity for the first pharmacy (รพ.นครธารา), run by scripts/seed-from-drug-data.mjs.
 *
 * Simulates about six weeks of work day by day through the app's own state transitions
 * (lib/actions.ts), on a simulated clock, so every record looks as if someone had used the app:
 *   • the central warehouse receives supplier lots (with lot numbers and expiry dates)
 *   • each sub-branch opens on its own date and gets its opening stock from the warehouse
 *   • branches record dispensing, count stock weekly and dispose of expired lots
 *   • branches request drugs; the warehouse approves (sometimes partly), rejects, ships;
 *     branches confirm receipt (sometimes short); some requisitions are cancelled
 *   • central price changes reach the branches, most of which review and accept them
 * A few branches stop updating near the end so the stale-update alert has something to show.
 *
 * Random choices come from the seeded generator, so the output is the same on every run.
 */

const DAY = 86400000
const HOUR = 3600000
const MIN = 60000

/** relative size of each branch: drives how many drugs it carries and how fast it uses them */
const SCALE = {
  br_udon: 1.5,
  br_roiet: 1.4,
  br_sarakham: 1.3,
  br_banphai: 1.2,
  br_kalasin: 1.2,
  br_chumphae: 1.1,
  br_phon: 1,
  br_namphong: 1,
  br_chaiyaphum: 0.9,
  br_phuwiang: 0.8,
  br_nongruea: 0.8,
  br_kranuan: 0.8,
  br_mancha: 0.7,
  br_nongsonghong: 0.7,
  br_ubolratana: 0.6,
}
/** branches more than a short drive from the warehouse: shipments arrive the next day */
const FAR = new Set(["br_udon", "br_roiet", "br_chaiyaphum", "br_kalasin", "br_sarakham", "br_phon"])
/** days before the end these branches stop recording stock updates (→ "ไม่ได้อัปเดตสต็อก" alert) */
const STOP_UPDATES = { br_phuwiang: 7, br_mancha: 4 }
/** requisition weekdays (0 = Sunday) by branch index */
const REQ_DAYS = [[1, 4], [2, 5], [3, 6]]

const FORMS = new Set([
  "ยาเม็ด", "ยาน้ำ", "ยาครีม", "ยาพ่น", "ยาหยอดตา", "ยาผง", "ยาเจล", "ยาอม", "แผ่นแปะ", "ยาขี้ผึ้ง",
  "ยาสูดดม", "ยาน้ำแขวนตะกอน", "ยาพ่นจมูก", "ยาเหน็บ", "ยาพ่นคอ", "ยาหยอดหู", "ยาเม็ดฟู่",
])
/** daily use at a branch of size 1, by unit */
const UNIT_RATE = { "เม็ด": [6, 24], "แผง": [0.8, 3.5], "ซอง": [0.6, 2.5] }
const OTHER_RATE = [0.12, 0.8]

const REQ_NOTES = ["เบิกประจำสัปดาห์", "เติมยาตามจุดสั่งซื้อ", "เบิกยาประจำรอบ", "", ""]
const URGENT_NOTES = ["ยาหมด มีผู้ป่วยรอรับยา", "ยาใกล้หมด ขอด่วน", "ยาหมดก่อนรอบเบิก ผู้ป่วยโรคเรื้อรังมารับยาเพิ่ม"]
const ITEM_NOTES = ["ผู้ป่วยเบาหวานรับยาเพิ่มขึ้น", "ช่วงนี้ผู้ป่วยไข้หวัดมาก", "ใช้ในคลินิกโรคเรื้อรัง", "สำรองสำหรับหน่วยบริการเคลื่อนที่"]
const REJECT_REASONS = [
  "ยาในคลังกลางไม่พอ รอรับของจากผู้จำหน่าย กรุณาเบิกใหม่รอบถัดไป",
  "จำนวนเบิกเกินรอบการใช้ของสาขา กรุณาปรับจำนวนแล้วส่งใหม่",
  "รายการซ้ำกับใบเบิกก่อนหน้าที่ยังไม่ได้รับของ",
]
const CANCEL_REASONS = ["ส่งซ้ำ ยกเลิกใบนี้", "ได้รับยาโอนจากสาขาใกล้เคียงแล้ว", "กรอกจำนวนผิด จะส่งใบเบิกใหม่"]
const SHORT_NOTES = ["ขวดแตกระหว่างขนส่ง 1 หน่วย แจ้งคลังกลางแล้ว", "ได้รับไม่ครบ 1 หน่วย แจ้งคลังกลางแล้ว", "กล่องบุบ 1 ชิ้น ส่งคืนคลังกลาง"]
const PARTIAL_NOTE = "อนุมัติบางรายการตามยอดคงเหลือในคลังกลาง"

/**
 * @param {object} o
 * @param {import("../lib/types").Database} o.db database after the drug list and price list were imported
 * @param {object} o.actions lib/actions.ts
 * @param {object} o.selectors lib/selectors.ts
 * @param {object} o.central lib/central.ts
 * @param {{ set(ms: number): void, get(): number }} o.clock simulated clock (Date.now / new Date())
 * @param {() => number} o.rng seeded random in [0, 1)
 * @param {number} o.T0 local midnight of the first simulated day (ms)
 * @param {number} o.DAYS number of simulated days (the last one is the day before the seed's base date)
 * @param {string} o.pharmacyId
 * @param {Map<string, number>} o.reportQty drug id → quantity on the stock report (picks the drugs in use)
 * @param {(db: object) => object} o.importStock imports the stock report on the last morning
 */
export function simulate(o) {
  const { actions: A, selectors: S, central: C, clock, rng, T0, DAYS, pharmacyId, reportQty } = o
  let db = o.db

  // ---------- helpers ----------
  const int = (a, b) => a + Math.floor(rng() * (b - a + 1))
  const range = (a, b) => a + rng() * (b - a)
  const pick = (arr) => arr[Math.floor(rng() * arr.length)]
  const chance = (p) => rng() < p
  const shuffle = (arr) => {
    const a = [...arr]
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1))
      ;[a[i], a[j]] = [a[j], a[i]]
    }
    return a
  }
  const poisson = (lam) => {
    if (lam <= 0) return 0
    if (lam > 40) return Math.max(0, Math.round(lam + Math.sqrt(lam) * (rng() + rng() + rng() - 1.5) * 2))
    const L = Math.exp(-lam)
    let k = 0
    let p = 1
    do {
      k++
      p *= rng()
    } while (p > L)
    return k - 1
  }
  const at = (day, h, m = 0) => {
    const t = T0 + day * DAY + h * HOUR + m * MIN
    clock.set(t)
    return t
  }
  const dow = (day) => new Date(T0 + day * DAY + 12 * HOUR).getDay()
  const iso = (t) => C.isoDay(new Date(t))
  const dayOf = (isoTime) => Math.floor((new Date(isoTime).getTime() - T0) / DAY)
  const lastAct = new Map()
  const act = (userId) => lastAct.set(userId, clock.get())

  const main = S.mainBranchOf(db, pharmacyId)
  const subs = db.branches.filter((b) => b.pharmacyId === pharmacyId && b.type === "sub" && b.active)
  const users = db.users.filter((u) => u.pharmacyId === pharmacyId)
  const WH_ADMIN = "usr_mainph"
  const DIRECTOR = "usr_director"
  const WH_STAFF = "usr_whstaff"
  const staffOf = new Map(subs.map((b) => [b.id, users.filter((u) => u.branchId === b.id).map((u) => u.id)]))
  const lead = (bid) => staffOf.get(bid)[0]
  const someone = (bid) => (chance(0.7) ? staffOf.get(bid)[0] : pick(staffOf.get(bid)))

  // ---------- the drugs in use ----------
  const startIso = iso(T0)
  const endIso = iso(T0 + DAYS * DAY)
  const changing = new Set(db.prices.filter((p) => p.startDate && p.startDate > startIso && p.startDate < endIso).map((p) => p.drugId))
  const cands = db.drugs.filter(
    (d) => d.pharmacyId === pharmacyId && d.active && d.price && d.genericName && FORMS.has(d.form) && reportQty.has(d.id)
  )
  const byQty = cands.filter((d) => !changing.has(d.id)).sort((a, b) => reportQty.get(b.id) - reportQty.get(a.id))
  const formulary = byQty.slice(0, 130)
  // drugs whose central price changes during the period go in among the popular ones,
  // so the branches carry them when the new price starts
  for (const d of cands.filter((d) => changing.has(d.id)).slice(0, 18)) formulary.splice(int(0, 40), 0, d)
  const rate = new Map(
    formulary.map((d, i) => {
      const [lo, hi] = UNIT_RATE[d.unit] ?? OTHER_RATE
      return [d.id, range(lo, hi) * (1.3 - (0.8 * i) / formulary.length)]
    })
  )

  // ---------- what each branch carries ----------
  /** @type {Map<string, { drug: object, demand: number, min: number, max: number, location: string }[]>} */
  const carry = new Map()
  const sections = ["A", "B", "C", "D", "E"]
  for (const b of subs) {
    const scale = SCALE[b.id] ?? 0.8
    const n = Math.round(20 + 18 * scale)
    const top = formulary.slice(0, 14)
    // the rest: random, leaning toward the more popular drugs
    const rest = formulary
      .slice(14)
      .map((d, i) => ({ d, key: (i + 10) * range(0.3, 1.7) }))
      .sort((a, b) => a.key - b.key)
      .map((x) => x.d)
    const drugs = [...top, ...rest.slice(0, n - top.length)]
    carry.set(
      b.id,
      drugs.map((drug) => {
        const demand = rate.get(drug.id) * scale * range(0.6, 1.4)
        const min = Math.max(1, Math.ceil(demand * 4))
        const max = Math.max(min + 2, Math.ceil(demand * 15))
        const sec = `${pick(sections)}${String(int(1, 6)).padStart(2, "0")}`
        return { drug, demand, min, max, location: `${sec} ${sec}/${String(int(1, 12)).padStart(2, "0")}` }
      })
    )
  }

  // the warehouse reorders below about a week of what the branches use and tops up to at least
  // the quantity the month-end stock report found (so that import reconciles without big jumps)
  const mainPar = new Map()
  for (const d of formulary) {
    let use = 0
    for (const list of carry.values()) for (const it of list) if (it.drug.id === d.id) use += it.demand
    const min = Math.ceil(use * 6) + 2
    const report = reportQty.get(d.id) ?? 0
    mainPar.set(d.id, { min, max: Math.max(min + 3, report, Math.ceil(use * 11)) })
  }

  // ---------- opening day of each branch ----------
  const openDay = new Map()
  let early = 1
  for (const b of subs) {
    let day = Math.max(dayOf(b.createdAt) + 1, early)
    if (dayOf(b.createdAt) < 0) early += chance(0.5) ? 1 : 0
    while (dow(day) === 0) day++
    openDay.set(b.id, day)
  }
  const reqDays = new Map(subs.map((b, i) => [b.id, REQ_DAYS[i % REQ_DAYS.length]]))

  // ---------- supplier deliveries to the warehouse ----------
  let poSeq = 0
  const poFor = new Map()
  const supply = (drug, qty, by, expiresIn) => {
    const t = clock.get()
    const key = `${iso(t)}|${drug.distributor}`
    if (!poFor.has(key)) poFor.set(key, `PO-${iso(t).slice(2, 4)}${iso(t).slice(5, 7)}-${String(++poSeq).padStart(4, "0")}`)
    // most lots have a long shelf life; a few arrive short-dated
    const short = chance(0.08)
    const expiry = iso(t + (expiresIn ?? (short ? int(30, 120) : int(240, 900))) * DAY)
    const lotNo = `${pick(["A", "B", "C", "K", "L", "M", "S", "T"])}${iso(t).slice(2, 4)}${iso(t).slice(5, 7)}${String(int(1, 999)).padStart(3, "0")}`
    db = A.receiveStock(
      db,
      { branchId: main.id, drugId: drug.id, lotNo, expiryDate: expiry, qty, cost: drug.price ?? 0, note: `รับจาก ${drug.distributor || "ผู้จำหน่าย"} (${poFor.get(key)})` },
      by
    )
    act(by)
  }
  const roundQty = (drug, q) => (drug.unit === "เม็ด" ? Math.ceil(q / 10) * 10 : Math.ceil(q))

  // ---------- requisition helpers ----------
  const lastEvent = (r) => r.history[r.history.length - 1]
  const openReqs = (bid) => db.requisitions.filter((r) => r.fromBranchId === bid && (r.status === "pending" || r.status === "approved" || r.status === "shipped"))
  const onOrder = (bid) => new Set(openReqs(bid).flatMap((r) => r.items.map((i) => i.drugId)))

  // ---------- price changes ----------
  const priceStarts = new Map() // iso day → drug ids whose new price starts that day
  for (const p of db.prices) {
    if (!p.startDate || p.startDate <= startIso || p.startDate >= endIso) continue
    if (!priceStarts.has(p.startDate)) priceStarts.set(p.startDate, new Set())
    priceStarts.get(p.startDate).add(p.drugId)
  }
  const accepts = [] // { day, branchId }

  // ---------- day by day ----------
  const pending = new Map(subs.map((b) => [b.id, new Map()])) // dispensed but not yet recorded
  const lastUpdate = new Map()

  // day 0: the warehouse stocks up after the drug and price lists were imported (09:00)
  at(0, 10, 30)
  for (const d of formulary) db = A.setBranchItem(db, main.id, d.id, { min: mainPar.get(d.id).min, max: mainPar.get(d.id).max, location: "" })
  formulary.forEach((d, i) => {
    at(0, 13 + Math.floor(i / 50), i % 50)
    const q = roundQty(d, mainPar.get(d.id).max * range(0.85, 1.05))
    if (chance(0.35)) {
      const first = roundQty(d, q * 0.4)
      supply(d, first, WH_STAFF)
      supply(d, Math.max(1, q - first), WH_STAFF)
    } else supply(d, q, WH_STAFF)
  })
  // a few slow movers also came with a small short-dated lot: FEFO sends it to the branches
  // first, where some of it runs out of date before it is used
  at(0, 15, 30)
  for (const d of formulary.filter((d) => !UNIT_RATE[d.unit]).slice(-30).filter(() => chance(0.3)).slice(0, 6)) {
    supply(d, int(6, 14), WH_ADMIN, int(16, 28))
  }

  for (let day = 0; day < DAYS; day++) {
    const wd = dow(day)
    const today = iso(T0 + day * DAY + 12 * HOUR)
    const last = day === DAYS - 1

    // the stock report counted at the end of the month is imported on the last morning
    if (last) {
      at(day, 8, 20)
      db = o.importStock(db)
      act(WH_ADMIN)
    }

    // 07:30 new central prices take effect
    const starting = priceStarts.get(today)
    if (starting) {
      at(day, 7, 30)
      const idx = C.priceIndex(db.prices)
      for (const id of starting) {
        const d = db.drugs.find((x) => x.id === id)
        const cur = C.currentPrices(idx.get(id) ?? [], today).get("")
        if (d && cur && cur.price !== d.price) db = A.updateDrug(db, id, { price: cur.price })
      }
      for (const b of subs) {
        if (day < openDay.get(b.id)) continue
        const n = C.priceDiffs(db, b.id, new Date(), starting).length
        if (!n) continue
        db = {
          ...db,
          notifications: [
            {
              id: A.uid("ntf"),
              pharmacyId,
              branchId: b.id,
              type: "price",
              level: "warning",
              title: "ราคายาจากคลังกลางมีการเปลี่ยนแปลง",
              message: `${n.toLocaleString()} รายการรอตรวจสอบก่อนอัปเดตราคาสาขา`,
              link: "/prices",
              createdAt: new Date().toISOString(),
              readBy: [],
            },
            ...db.notifications,
          ],
        }
        if (chance(0.85)) accepts.push({ day: day + int(1, 4), branchId: b.id })
      }
    }

    // 08:30 supplier deliveries on Monday and Thursday
    if (wd === 1 || wd === 4) {
      let i = 0
      for (const d of formulary) {
        const q = S.qtyAt(db, main.id, d.id)
        const par = mainPar.get(d.id)
        if (q >= par.min) continue
        at(day, 8, 30 + Math.min(29, i++))
        supply(d, roundQty(d, par.max - q), chance(0.6) ? WH_STAFF : WH_ADMIN)
      }
    }

    // 08:50 a branch now and then cancels a requisition it sent the day before
    for (const r of db.requisitions) {
      if (r.status !== "pending" || dayOf(r.createdAt) !== day - 1 || !chance(0.05)) continue
      at(day, 8, 50)
      const by = lead(r.fromBranchId)
      db = A.cancelRequisition(db, r.id, pick(CANCEL_REASONS), by)
      act(by)
    }

    let urgentToday = false
    // 09:00 branches send requisitions: on their weekdays, or urgently when a drug has run out
    if (wd !== 0) {
      subs.forEach((b, bi) => {
        if (day < openDay.get(b.id) + 3) return
        const ordered = onOrder(b.id)
        const rows = carry.get(b.id).map((it) => ({ ...it, qty: S.qtyAt(db, b.id, it.drug.id) })).filter((it) => !ordered.has(it.drug.id))
        // drugs already on order are left out above, so only an unanswered requisition holds the next one back
        const regular = reqDays.get(b.id).includes(wd) && !openReqs(b.id).some((r) => r.priority === "normal" && r.status === "pending")
        let items = []
        let priority = "normal"
        if (regular) {
          items = rows.filter((it) => it.qty <= it.min * 1.8 || (it.qty < it.max * 0.5 && chance(0.3)))
        } else {
          const out = rows.filter((it) => it.qty === 0)
          if (out.length && (chance(0.55) || (last && !urgentToday))) {
            priority = "urgent"
            items = rows.filter((it) => it.qty <= Math.max(1, Math.floor(it.min * 0.5)))
          }
        }
        if (!items.length) return
        at(day, 9, bi * 3 + int(0, 2))
        const by = someone(b.id)
        const [next] = A.createRequisition(
          db,
          {
            fromBranchId: b.id,
            items: items.map((it) => ({ drugId: it.drug.id, qty: roundQty(it.drug, it.max - it.qty), note: chance(0.06) ? pick(ITEM_NOTES) : undefined })),
            priority,
            note: priority === "urgent" ? pick(URGENT_NOTES) : pick(REQ_NOTES),
          },
          by
        )
        db = next
        if (priority === "urgent") urgentToday = true
        act(by)
      })
    }

    // 09:45 the warehouse ships what was approved before today
    let s = 0
    for (const r of db.requisitions) {
      if (r.status !== "approved" || dayOf(lastEvent(r).at) >= day || wd === 0) continue
      at(day, 9, 45 + Math.min(14, s++))
      db = A.shipRequisition(db, r.id, WH_STAFF)
      act(WH_STAFF)
    }

    // 10:00 branches opening today get their opening stock straight from the warehouse
    subs.forEach((b, bi) => {
      if (openDay.get(b.id) !== day) return
      at(day, 10, bi * 2)
      const list = carry.get(b.id)
      ;[db] = A.assignToBranch(
        db,
        { branchId: b.id, items: list.map((it) => ({ drugId: it.drug.id, qty: roundQty(it.drug, int(Math.ceil(it.max * 0.6), it.max)) })), note: "ยอดตั้งต้นเมื่อเปิดใช้ระบบที่สาขา" },
        WH_ADMIN
      )
      for (const it of list) db = A.setBranchItem(db, b.id, it.drug.id, { min: it.min, max: it.max, location: it.location })
      act(WH_ADMIN)
    })

    // 11:00 the warehouse reviews requisitions: earlier ones, and urgent ones from this morning
    if (wd !== 0) {
      let k = 0
      for (const r of db.requisitions) {
        if (r.status !== "pending") continue
        const created = dayOf(r.createdAt)
        if (created > day || (created === day && r.priority !== "urgent")) continue
        // the last day's requisitions are still waiting at the end
        if (last && created === day) continue
        at(day, 11, k++ * 4)
        const by = chance(0.7) ? WH_ADMIN : DIRECTOR
        if (chance(0.05) && r.priority !== "urgent") {
          db = A.rejectRequisition(db, r.id, pick(REJECT_REASONS), by)
        } else {
          const approved = {}
          let partial = false
          // now and then one line is cut back (asked for more than a normal round's use)
          const trim = chance(0.08) ? pick(r.items).drugId : null
          for (const it of r.items) {
            const have = S.qtyAt(db, main.id, it.drugId)
            let q = it.requestedQty
            if (have < q) q = have
            else if (it.drugId === trim) q = Math.ceil(q * 0.5)
            if (q !== it.requestedQty) partial = true
            approved[it.drugId] = q
          }
          db = A.approveRequisition(db, r.id, approved, partial ? PARTIAL_NOTE : chance(0.5) ? "อนุมัติตามจำนวนที่ขอ" : "", by)
        }
        act(by)
      }
    }

    // 14:00 urgent requisitions approved this morning go out the same day
    for (const r of db.requisitions) {
      if (r.status !== "approved" || r.priority !== "urgent" || dayOf(lastEvent(r).at) !== day) continue
      at(day, 14, int(0, 20))
      db = A.shipRequisition(db, r.id, WH_STAFF)
      act(WH_STAFF)
    }

    // 15:00 branches confirm what arrived
    for (const r of db.requisitions) {
      if (r.status !== "shipped") continue
      const shippedAt = new Date(lastEvent(r).at).getTime()
      const shippedDay = dayOf(lastEvent(r).at)
      const ready = FAR.has(r.fromBranchId) ? shippedDay < day : shippedDay < day || shippedAt < T0 + day * DAY + 12 * HOUR
      if (!ready || (last && shippedDay === day)) continue
      at(day, 15, int(0, 59))
      const received = {}
      let note = ""
      if (chance(0.07)) {
        const it = r.items.find((i) => (i.shippedQty ?? 0) >= 2)
        if (it) {
          received[it.drugId] = it.shippedQty - 1
          note = pick(SHORT_NOTES)
        }
      }
      const by = someone(r.fromBranchId)
      db = A.receiveRequisition(db, r.id, received, note, by)
      act(by)
    }

    // 16:00 branches accept the new central prices they have reviewed
    for (const a of accepts) {
      if (a.day !== day) continue
      at(day, 16, int(0, 50))
      const lines = C.priceDiffs(db, a.branchId, new Date()).map((d) => ({ drugId: d.drug.id, uom: d.uom, price: d.next }))
      if (!lines.length) continue
      const by = lead(a.branchId)
      db = A.acceptBranchPrices(db, a.branchId, lines, by)
      act(by)
    }

    // 16:30 Friday: the warehouse disposes of expired lots
    if (wd === 5) {
      for (const l of db.lots.filter((l) => l.branchId === main.id && l.expiryDate && l.expiryDate < today && l.qty > 0)) {
        if (!chance(0.7)) continue
        at(day, 16, 30)
        db = A.adjustLot(db, { lotId: l.id, delta: -l.qty, type: "dispose", note: "ทำลายยาหมดอายุ" }, WH_ADMIN)
        act(WH_ADMIN)
      }
    }

    // all day: branches dispense; 19:00 they record it (big branches daily, others most days)
    subs.forEach((b, bi) => {
      if (day < openDay.get(b.id) || wd === 0) return
      const acc = pending.get(b.id)
      for (const it of carry.get(b.id)) {
        const q = poisson(it.demand)
        if (q) acc.set(it.drug.id, (acc.get(it.drug.id) ?? 0) + q)
      }
      if (day === openDay.get(b.id)) return
      if (STOP_UPDATES[b.id] !== undefined && day > DAYS - 1 - STOP_UPDATES[b.id]) return
      const since = day - (lastUpdate.get(b.id) ?? openDay.get(b.id))
      if (!((SCALE[b.id] ?? 0.8) >= 1.3 || since >= 3 || (since === 2 && chance(0.6)))) return
      at(day, 19, (bi * 4 + int(0, 3)) % 60)
      const by = someone(b.id)
      const items = [...acc].map(([drugId, qty]) => ({ drugId, qty }))
      db = A.recordDispense(db, b.id, items, chance(0.15) ? "บันทึกการจ่ายยาประจำวัน" : "", by)
      acc.clear()
      lastUpdate.set(b.id, day)
      act(by)

      // Saturday evening: count part of the shelf and set aside expired lots
      if (wd !== 6) return
      at(day, 20, (bi * 3) % 60)
      const counted = shuffle(carry.get(b.id))
        .slice(0, 12)
        .map((it) => {
          const q = S.qtyAt(db, b.id, it.drug.id)
          const off = chance(0.2) ? pick([-2, -1, -1, 1]) : 0
          return { drugId: it.drug.id, counted: Math.max(0, q + off) }
        })
      db = A.recordCount(db, b.id, counted, "นับสต็อกประจำสัปดาห์", by)
      for (const l of db.lots.filter((l) => l.branchId === b.id && l.expiryDate && l.expiryDate < today && l.qty > 0)) {
        if (!chance(0.3)) continue
        db = A.adjustLot(db, { lotId: l.id, delta: -l.qty, type: "dispose", note: "ยาหมดอายุ แยกเก็บรอส่งทำลาย" }, by)
      }
    })
  }

  // the last evening: the branch with the most drugs run out (or nearly) sends an urgent
  // requisition, still waiting for the warehouse at the end
  {
    const day = DAYS - 1
    const need = subs
      .map((b) => {
        const ordered = onOrder(b.id)
        const rows = carry.get(b.id).map((it) => ({ ...it, qty: S.qtyAt(db, b.id, it.drug.id) })).filter((it) => !ordered.has(it.drug.id))
        const critical = rows.filter((it) => it.qty <= Math.max(1, Math.floor(it.min * 0.5)))
        return { b, score: critical.length + 2 * critical.filter((it) => it.qty === 0).length, items: rows.filter((it) => it.qty <= it.min) }
      })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)[0]
    if (need) {
      at(day, 20, 45)
      const by = lead(need.b.id)
      ;[db] = A.createRequisition(
        db,
        { fromBranchId: need.b.id, items: need.items.map((it) => ({ drugId: it.drug.id, qty: roundQty(it.drug, it.max - it.qty) })), priority: "urgent", note: "ยาหมดหลายรายการ ขอจัดส่งพรุ่งนี้เช้า" },
        by
      )
      act(by)
    }
  }

  // ---------- finishing touches ----------
  const end = T0 + DAYS * DAY
  // notifications older than a day and a half have been seen by the people they concern
  const adminIds = db.users.filter((u) => (u.pharmacyId === pharmacyId && !u.branchId) || u.roleId === "role_super").map((u) => u.id)
  const readers = (n) => (n.branchId === main.id ? adminIds : staffOf.get(n.branchId) ?? [])
  db = {
    ...db,
    notifications: db.notifications
      .map((n) => (new Date(n.createdAt).getTime() < end - 36 * HOUR ? { ...n, readBy: [...new Set([...n.readBy, ...readers(n)])] } : n))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    users: db.users.map((u) => {
      if (u.pharmacyId !== pharmacyId && u.roleId !== "role_super") return u
      const t = lastAct.get(u.id)
      const login = t ? t - int(5, 90) * MIN : end - int(3, 60) * HOUR
      return { ...u, lastLoginAt: new Date(Math.min(login, end - HOUR)).toISOString() }
    }),
  }
  return db
}
