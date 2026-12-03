/**
 * Mock data generator for the pharmacy WMS demo.
 *
 * Simulates ~45 days of activity for two fictional pharmacy networks:
 *  - "โรงพยาบาลนครธารา" (NTH): a hospital drug warehouse + satellite pharmacies in Isan
 *  - "Wellnext" (WN): a retail drugstore chain in Bangkok & vicinity with a distribution center
 * Each network has a main branch (warehouse) and sub branches that dispense,
 * report stock and requisition drugs from the main warehouse.
 *
 * Some drugs use real product photos from Wikimedia Commons (public/drugs/,
 * credits in public/drugs/CREDITS.md); the rest fall back to the generated illustration.
 *
 * Output: data/seed/*.json  (run: node scripts/generate-seed.mjs)
 * The app shifts every date in the seed so that `meta.baseDate` maps to "today".
 */
import { mkdirSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "data", "seed")
mkdirSync(OUT, { recursive: true })

// ---------- deterministic random ----------
let seed = 20261202
function rand() {
  seed |= 0
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const between = (a, b) => a + rand() * (b - a)
const int = (a, b) => Math.floor(between(a, b + 1))
const pick = (arr) => arr[Math.floor(rand() * arr.length)]
const chance = (p) => rand() < p

// ---------- dates ----------
const BASE = new Date("2026-12-02T00:00:00+07:00")
const DAYS = 45
const DAY = 86400000
function at(dayOffset, hour = 9, minute = 0) {
  // dayOffset: 0 = BASE day, negative = past
  const d = new Date(BASE.getTime() + dayOffset * DAY)
  d.setUTCHours(hour - 7, minute, 0, 0)
  return d.toISOString()
}
const dateOnly = (dayOffset) => at(dayOffset, 7).slice(0, 10)

// ---------- real product photos (public/drugs, see CREDITS.md) ----------
// keyed by generic name; drugs without an entry use the generated illustration
const DRUG_IMAGES = {
  "Adrenaline (Epinephrine)": "/drugs/adrenaline-ampoule.jpg",
  "Amlodipine": "/drugs/amlodipine-5.jpg",
  "Amoxicillin": "/drugs/amoxicillin-500.jpg",
  "Artificial Tears": "/drugs/lubricant-eye-drops.jpg",
  "Aspirin": "/drugs/aspirin-81.jpg",
  "Atorvastatin": "/drugs/atorvastatin-40.jpg",
  "Azithromycin": "/drugs/azithromycin-250.jpg",
  "Calcium Carbonate": "/drugs/calcium.jpg",
  "Cetirizine": "/drugs/cetirizine-10.jpg",
  "Clotrimazole Cream": "/drugs/clotrimazole-cream.jpg",
  "Dexamethasone": "/drugs/dexamethasone-ampoule.jpg",
  "Dextromethorphan Syrup": "/drugs/cough-syrup.jpg",
  "Diclofenac Gel": "/drugs/diclofenac-gel.jpg",
  "Enoxaparin Sodium": "/drugs/enoxaparin.jpg",
  "Fish Oil": "/drugs/fish-oil.jpg",
  "Fluoxetine": "/drugs/fluoxetine.jpg",
  "Hydrocortisone Cream": "/drugs/hydrocortisone-cream.jpg",
  "Ibuprofen": "/drugs/ibuprofen.jpg",
  "Insulin Glargine": "/drugs/insulin-pen.jpg",
  "Insulin Regular (RI)": "/drugs/insulin-regular-vial.jpg",
  "Levothyroxine": "/drugs/levothyroxine-100.jpg",
  "Loratadine": "/drugs/loratadine-10.jpg",
  "Losartan Potassium": "/drugs/losartan.jpg",
  "Metformin HCl": "/drugs/metformin-500.jpg",
  "Morphine Sulfate": "/drugs/morphine-ampoule.jpg",
  "Nicotine Transdermal Patch": "/drugs/nicotine-patch.jpg",
  "Normal Saline (NSS 0.9%)": "/drugs/saline-iv-bag.jpg",
  "Omeprazole": "/drugs/omeprazole-20.jpg",
  "Oral Rehydration Salt (ORS)": "/drugs/ors-sachet.jpg",
  "Paracetamol": "/drugs/paracetamol-500.jpg",
  "Salbutamol MDI": "/drugs/salbutamol-inhaler.jpg",
  "Simvastatin": "/drugs/simvastatin.jpg",
  "Vitamin C": "/drugs/vitamin-c.jpg",
  "Warfarin Sodium": "/drugs/warfarin.jpg",
}

// ---------- roles (shared by every pharmacy) ----------
const ALL = [
  "dashboard.view", "monitor.view", "drug.view", "drug.create", "drug.edit", "drug.delete",
  "inventory.view", "inventory.receive", "inventory.adjust", "inventory.update",
  "requisition.view", "requisition.create", "requisition.approve", "requisition.ship", "requisition.receive",
  "alert.view", "report.view", "report.export", "branch.manage", "pharmacy.manage", "user.manage", "role.manage", "settings.manage",
]
const roles = [
  { id: "role_super", name: "ผู้ดูแลระบบ", description: "จัดการทุกร้านยา ทุกสาขา และตั้งค่าระบบทั้งหมด", scope: "system", permissions: ALL, builtIn: true, color: "#3b5de0" },
  { id: "role_admin", name: "ผู้บริหารร้านยา", description: "จัดการข้อมูลทุกสาขาภายในร้านยา ผู้ใช้ และสิทธิ์", scope: "pharmacy", permissions: ALL.filter((p) => p !== "pharmacy.manage"), builtIn: true, color: "#8b5cf6" },
  { id: "role_main_ph", name: "เภสัชกรคลังหลัก", description: "ดูแลคลังยาหลัก เพิ่ม/แก้ไขรายการยา อนุมัติใบเบิก", scope: "branch", permissions: ["dashboard.view", "monitor.view", "drug.view", "drug.create", "drug.edit", "drug.delete", "inventory.view", "inventory.receive", "inventory.adjust", "requisition.view", "requisition.approve", "requisition.ship", "alert.view", "report.view", "report.export"], builtIn: true, color: "#0ea5e9" },
  { id: "role_wh_staff", name: "เจ้าหน้าที่คลัง", description: "รับยาเข้าคลังและจัดส่งยาตามใบเบิกที่อนุมัติแล้ว", scope: "branch", permissions: ["dashboard.view", "drug.view", "inventory.view", "inventory.receive", "requisition.view", "requisition.ship", "alert.view"], builtIn: true, color: "#14b8a6" },
  { id: "role_branch_ph", name: "เภสัชกรสาขา", description: "ดูแลสต็อกสาขา สร้างใบเบิก รับยา และอัปเดตสต็อก", scope: "branch", permissions: ["dashboard.view", "drug.view", "inventory.view", "inventory.update", "inventory.adjust", "requisition.view", "requisition.create", "requisition.receive", "alert.view", "report.view", "report.export"], builtIn: true, color: "#22c55e" },
  { id: "role_branch_staff", name: "เจ้าหน้าที่สาขา", description: "บันทึกการจ่ายยา นับสต็อก และรับยาเข้าสาขา", scope: "branch", permissions: ["dashboard.view", "drug.view", "inventory.view", "inventory.update", "requisition.view", "requisition.create", "requisition.receive", "alert.view"], builtIn: true, color: "#f59e0b" },
  { id: "role_auditor", name: "ผู้ตรวจสอบ", description: "ดูข้อมูลและรายงานได้อย่างเดียว", scope: "pharmacy", permissions: ["dashboard.view", "monitor.view", "drug.view", "inventory.view", "requisition.view", "alert.view", "report.view", "report.export"], builtIn: true, color: "#64748b" },
]
const avatarColors = ["#3b5de0", "#8b5cf6", "#0ea5e9", "#14b8a6", "#22c55e", "#f59e0b", "#ef4444", "#ec4899"]

// sample logos for a few demo branches (files in public/logos); the rest show the default icon
const BRANCH_LOGOS = {
  br_main: "/logos/sample-warehouse.svg",
  br_banphai: "/logos/sample-green-cross.svg",
  br_chumphae: "/logos/sample-mortar.svg",
  br_wn_dc: "/logos/sample-pill-bottle.svg",
  br_wn_siam: "/logos/sample-capsule.svg",
}

// ---------- output collections (all pharmacies) ----------
const pharmacies = []
const branches = []
const drugs = []
const users = []
const lots = []
const transactions = []
const branchItems = []
const requisitions = []
const stockUpdates = []
const notifications = []
let lotSeq = 1
let txSeq = 1
let reqSeq = 1
const letters = "ABCDEFGHJKLMNPRSTUVWXYZ"

// ---------- stock primitives (keyed by branch, so they work across pharmacies) ----------
const lotIndex = new Map() // `${branchId}|${drugId}` -> lots
const itemIndex = new Map() // `${branchId}|${drugId}` -> branch item

function newLotNo(drug) {
  return `${drug.code.slice(2)}${letters[int(0, letters.length - 1)]}${String(int(1000, 9999))}`
}
function tx(branchId, drugId, lotNo, type, qty, day, by, refId = null, note = undefined, hour = int(8, 18)) {
  transactions.push({
    id: `tx_${String(txSeq++).padStart(6, "0")}`,
    branchId, drugId, lotNo, type, qty, ...(refId ? { refId } : {}), ...(note ? { note } : {}),
    by, at: at(day, hour, int(0, 59)),
  })
}
const lotsOf = (branchId, drugId) =>
  (lotIndex.get(`${branchId}|${drugId}`) ?? []).filter((l) => l.qty > 0).sort((a, b) => a.expiryDate.localeCompare(b.expiryDate))
const qtyOf = (branchId, drugId) => lotsOf(branchId, drugId).reduce((s, l) => s + l.qty, 0)

function addLot(branchId, drug, qty, expiryDay, day, source, refId = null, lotNo = null) {
  const l = {
    id: `lot_${String(lotSeq++).padStart(5, "0")}`,
    branchId, drugId: drug.id, lotNo: lotNo ?? newLotNo(drug), expiryDate: dateOnly(expiryDay),
    qty, cost: drug.cost, receivedAt: at(day, int(8, 11)), source, refId,
  }
  lots.push(l)
  const key = `${branchId}|${drug.id}`
  if (!lotIndex.has(key)) lotIndex.set(key, [])
  lotIndex.get(key).push(l)
  return l
}
/** consume FEFO, returns [{lot, qty}] */
function consume(branchId, drugId, qty) {
  const out = []
  let left = qty
  for (const l of lotsOf(branchId, drugId)) {
    if (left <= 0) break
    const take = Math.min(l.qty, left)
    l.qty -= take
    left -= take
    out.push({ lot: l, qty: take })
  }
  return out
}
function addBranchItem(item) {
  const bi = { id: `bi_${branchItems.length + 1}`, ...item }
  branchItems.push(bi)
  itemIndex.set(`${item.branchId}|${item.drugId}`, bi)
}
const itemOf = (branchId, drugId) => itemIndex.get(`${branchId}|${drugId}`)

/**
 * Build master data for one pharmacy network and simulate its stock activity.
 * The order of random calls is kept stable so each network's data is reproducible.
 */
function simulatePharmacy(cfg) {
  const PHARMACY_ID = cfg.pharmacy.id
  const since = cfg.since
  pharmacies.push({ ...cfg.pharmacy, active: true, createdAt: at(since) })

  // ----- branches
  const myBranches = cfg.branches.map((b, i) => ({
    id: b.id,
    pharmacyId: PHARMACY_ID,
    code: b.code,
    name: b.name,
    shortName: b.shortName,
    type: b.type,
    address: `${b.type === "main" ? cfg.mainStreet : `${int(10, 299)} ${cfg.subStreet(b)}`} ${cfg.districtPrefix(b)}${b.district} ${cfg.provincePrefix(b)}${b.province}`,
    district: b.district,
    province: b.province,
    lat: b.lat,
    lng: b.lng,
    phone: `${cfg.phonePrefix}-${String(100 + i * 37).padStart(3, "0")}-${String(int(1000, 9999))}`,
    manager: b.manager,
    openHours: b.type === "main" ? cfg.mainHours : cfg.subHours,
    logo: BRANCH_LOGOS[b.id] ?? null,
    active: true,
    createdAt: b.openDay != null ? at(b.openDay - 14) : at(since + 20 + i * 10),
    lastStockUpdateAt: null,
  }))
  branches.push(...myBranches)
  const MAIN = myBranches[0]
  const SUBS = myBranches.slice(1)
  const sizeOf = Object.fromEntries(cfg.branches.map((b) => [b.id, b.size]))
  const START = -(cfg.days ?? DAYS)
  // recently opened branches start trading on openDay (default: the whole simulated period)
  const openOf = Object.fromEntries(cfg.branches.map((b) => [b.id, Math.max(START, b.openDay ?? START)]))
  const shortNameOf = (id) => myBranches.find((b) => b.id === id).shortName

  // ----- drugs
  const myDrugs = cfg.drugs.map((d, i) => {
    const [code, genericName, thaiName, category, form, strength, unit, packSize, packUnit, cost, price, usage, storage, highAlert, controlled, color] = d
    return {
      id: `${cfg.drugIdPrefix}${String(i + 1).padStart(3, "0")}`,
      pharmacyId: PHARMACY_ID,
      code,
      genericName,
      thaiName,
      category,
      form,
      strength,
      unit,
      packSize,
      packUnit,
      cost,
      price,
      reorderPoint: Math.max(2, Math.round(usage * 7)),
      maxStock: Math.max(6, Math.round(usage * 21)),
      storage,
      highAlert: !!highAlert,
      controlled: !!controlled,
      manufacturer: cfg.manufacturers[i % cfg.manufacturers.length],
      barcode: `885${String(cfg.barcodeBase + i * 7919).slice(0, 10)}`,
      color,
      image: DRUG_IMAGES[genericName] ?? null,
      description: `${thaiName} ${genericName} ${strength}`,
      active: true,
      createdAt: at(since + 40 + i),
      updatedAt: at(-120 + (i % 40)),
      _usage: usage,
    }
  })
  drugs.push(...myDrugs)
  const drugById = Object.fromEntries(myDrugs.map((d) => [d.id, d]))
  const drugRef = (x) => (typeof x === "number" ? myDrugs[x] : myDrugs.find((d) => d.code === x))

  // ----- users
  const firstUser = users.length
  const myUsers = cfg.users.map(([id, name, email, title, roleId, pharmacyId, branchId], i) => ({
    id, name, email, password: "demo1234", title, roleId, pharmacyId, branchId,
    phone: `08${int(1, 9)}-${int(100, 999)}-${int(1000, 9999)}`,
    avatarColor: avatarColors[(firstUser + i) % avatarColors.length],
    active: true,
    createdAt: at(since + 100 + i),
    lastLoginAt: at(-int(0, 6), int(8, 17), int(0, 59)),
  }))
  users.push(...myUsers)
  const readers = users.filter((u) => u.pharmacyId === PHARMACY_ID || u.pharmacyId === null).map((u) => u.id)
  const branchUser = Object.fromEntries(myUsers.filter((u) => u.branchId).map((u) => [u.branchId, u.id]))
  branchUser[MAIN.id] = cfg.mainUser
  const pharmacistOf = (bid) => branchUser[bid]

  // ----- stock simulation
  const myReqs = []

  // sub-branch assortments
  const assortment = {}
  for (const b of SUBS) {
    const s = sizeOf[b.id]
    assortment[b.id] = myDrugs.filter((d) => {
      if (d.controlled && s < 1) return false
      if (d.form === "iv" && s < 0.8) return false
      return d._usage > 10 || chance(0.55 + s * 0.25)
    })
  }
  // main settings
  for (const d of myDrugs) {
    const network = SUBS.reduce((s, b) => s + (assortment[b.id].includes(d) ? d._usage * sizeOf[b.id] : 0), 0)
    const min = Math.max(5, Math.round(network * 12))
    const max = Math.max(20, Math.round(network * 40))
    const idx = myDrugs.indexOf(d)
    addBranchItem({ branchId: MAIN.id, drugId: d.id, min, max, location: `${"ABCDEFGH"[Math.floor(idx / 10)]}-${String((idx % 10) + 1).padStart(2, "0")}-${int(1, 4)}` })
    // initial main lots
    const n = int(2, 3)
    let total = Math.round(max * between(0.55, 0.85))
    for (let k = 0; k < n; k++) {
      const q = k === n - 1 ? total : Math.round(total * between(0.3, 0.5))
      total -= q
      addLot(MAIN.id, d, q, START + int(120, 720), START - int(5, 60), "supplier")
      tx(MAIN.id, d.id, lots[lots.length - 1].lotNo, "receive", q, START - int(1, 5), cfg.whUser, null, "ยอดยกมา")
    }
  }
  for (const b of SUBS) {
    const s = sizeOf[b.id]
    for (const d of assortment[b.id]) {
      const min = Math.max(2, Math.round(d._usage * 7 * s))
      const max = Math.max(min + 4, Math.round(d._usage * 21 * s))
      addBranchItem({ branchId: b.id, drugId: d.id, min, max, location: `ช่อง ${int(1, 30)}` })
      const q = Math.round(between(min * 1.2, max * 0.95))
      const open = openOf[b.id]
      const l = addLot(b.id, d, q, open + int(60, 540), open - int(3, 20), "transfer")
      tx(b.id, d.id, l.lotNo, "transfer_in", q, open - 1, branchUser[b.id], null, open > START ? "สต็อกเปิดสาขา" : "ยอดยกมา")
    }
  }

  // make a few lots expire soon / already expired (for alert demo)
  function forceExpiry(branchId, drug, expiryDay) {
    const d = drugRef(drug)
    const l = lots.find((x) => x.branchId === branchId && x.drugId === d.id && x.qty > 0)
    if (l) l.expiryDate = dateOnly(expiryDay)
  }

  const pendingReceipts = [] // main supplier orders in transit

  function createRequisition(b, day, items, priority = "normal") {
    const code = `RQ-${at(day).slice(2, 4)}${at(day).slice(5, 7)}-${String(reqSeq).padStart(4, "0")}`
    const r = {
      id: `req_${String(reqSeq++).padStart(4, "0")}`,
      code, pharmacyId: PHARMACY_ID, fromBranchId: b.id, toBranchId: MAIN.id, priority, status: "pending",
      items: items.map(({ drug, qty }) => ({ drugId: drug.id, requestedQty: qty })),
      note: priority === "urgent" ? "ยาใกล้หมด ขอจัดส่งด่วน" : "เบิกยาตามรอบ",
      createdBy: pharmacistOf(b.id),
      createdAt: at(day, int(9, 11), int(0, 59)),
      updatedAt: at(day, 11),
      history: [{ status: "created", at: at(day, 10), by: pharmacistOf(b.id), note: "ส่งคำขอเบิกยา" }],
      _schedule: { approve: day + (chance(0.6) ? 0 : 1), ship: null, receive: null },
    }
    r._schedule.ship = r._schedule.approve + (chance(0.5) ? 0 : 1)
    r._schedule.receive = r._schedule.ship + 1
    requisitions.push(r)
    myReqs.push(r)
    return r
  }

  function notify(branchId, type, level, title, message, link, day, read = true) {
    notifications.push({
      id: `ntf_${String(notifications.length + 1).padStart(4, "0")}`,
      pharmacyId: PHARMACY_ID, branchId, type, level, title, message, link,
      createdAt: at(day, int(8, 18), int(0, 59)),
      readBy: read ? readers : [],
    })
  }

  // reorder cycle: each sub checks every 4 days (staggered)
  const cycleOffset = Object.fromEntries(SUBS.map((b, i) => [b.id, i % 4]))
  const staleBranch = cfg.staleBranch

  for (let day = START; day <= 0; day++) {
    const isToday = day === 0
    // --- main: receive supplier orders that arrived
    for (const po of pendingReceipts.filter((p) => p.arrive === day)) {
      const l = addLot(MAIN.id, po.drug, po.qty, day + int(300, 900), day, "supplier")
      tx(MAIN.id, po.drug.id, l.lotNo, "receive", po.qty, day, cfg.whUser, po.ref, `รับจากผู้จำหน่าย ${po.drug.manufacturer}`)
    }
    // --- main: purchase check weekly
    if ((day - START) % 7 === 2 && !isToday) {
      for (const d of myDrugs) {
        const it = itemOf(MAIN.id, d.id)
        const q = qtyOf(MAIN.id, d.id)
        const incoming = pendingReceipts.some((p) => p.drug === d && p.arrive > day)
        if (q <= it.min && !incoming) {
          const qty = Math.ceil((it.max - q) / d.packSize) * d.packSize || d.packSize
          pendingReceipts.push({ drug: d, qty, arrive: day + int(3, 6), ref: `PO-${String(int(10000, 99999))}` })
        }
      }
    }

    // --- requisition lifecycle
    for (const r of myReqs) {
      const s = r._schedule
      if (r.status === "pending" && s.approve <= day && !isToday) {
        r.items.forEach((it) => {
          const avail = qtyOf(MAIN.id, it.drugId)
          it.approvedQty = Math.min(it.requestedQty, avail)
        })
        r.status = "approved"
        r.history.push({ status: "approved", at: at(day, 13), by: cfg.mainUser, note: "อนุมัติตามคำขอ" })
        r.updatedAt = at(day, 13)
      }
      if (r.status === "approved" && s.ship <= day && !(isToday && chance(0.5))) {
        r.items.forEach((it) => {
          const parts = consume(MAIN.id, it.drugId, it.approvedQty ?? 0)
          it.lots = parts.map((p) => ({ lotNo: p.lot.lotNo, expiryDate: p.lot.expiryDate, qty: p.qty, cost: p.lot.cost }))
          it.shippedQty = parts.reduce((x, p) => x + p.qty, 0)
          parts.forEach((p) => tx(MAIN.id, it.drugId, p.lot.lotNo, "transfer_out", -p.qty, day, cfg.whUser, r.id, `จัดส่งไป ${shortNameOf(r.fromBranchId)}`, 15))
        })
        r.status = "shipped"
        r.history.push({ status: "shipped", at: at(day, 15, 30), by: cfg.whUser, note: cfg.shipNote })
        r.updatedAt = at(day, 15, 30)
      }
      if (r.status === "shipped" && s.receive <= day && !isToday) {
        const b = myBranches.find((x) => x.id === r.fromBranchId)
        r.items.forEach((it) => {
          it.receivedQty = it.shippedQty
          const d = drugById[it.drugId]
          ;(it.lots ?? []).forEach((pl) => {
            const l = addLot(b.id, d, pl.qty, 0, day, "transfer", r.id, pl.lotNo)
            l.expiryDate = pl.expiryDate
            tx(b.id, d.id, pl.lotNo, "transfer_in", pl.qty, day, pharmacistOf(b.id), r.id, cfg.receiveNote, 10)
          })
        })
        r.status = "received"
        r.history.push({ status: "received", at: at(day, 10, 15), by: pharmacistOf(b.id), note: "ได้รับยาครบถ้วน" })
        r.updatedAt = at(day, 10, 15)
      }
    }

    // --- sub branches: dispense & stock updates & reorder
    for (const b of SUBS) {
      if (day < openOf[b.id]) continue
      const s = sizeOf[b.id]
      const weekend = new Date(at(day)).getUTCDay() === 0
      const updateEvery = 3 // every branch posts its dispensing every 3 days (keeps the seed small)
      const stale = b.id === staleBranch && day > -5
      const isUpdateDay = !stale && ((day - START) % updateEvery === 0 || isToday)
      if (isUpdateDay && !isToday) {
        // dispense accumulated since last update
        const items = []
        for (const d of assortment[b.id]) {
          const expected = d._usage * s * updateEvery * (weekend ? cfg.weekendFactor : 1)
          let q = Math.round(expected * between(0.55, 1.45))
          if (q <= 0) continue
          const avail = qtyOf(b.id, d.id)
          q = Math.min(q, avail)
          if (q <= 0) continue
          const parts = consume(b.id, d.id, q)
          tx(b.id, d.id, parts[0].lot.lotNo, "dispense", -q, day, pharmacistOf(b.id), null, undefined, 18)
          items.push({ drugId: d.id, systemQty: avail, qty: q })
        }
        const id = `su_${String(stockUpdates.length + 1).padStart(4, "0")}`
        stockUpdates.push({ id, pharmacyId: PHARMACY_ID, branchId: b.id, type: "dispense", at: at(day, 18, int(0, 40)), by: pharmacistOf(b.id), items, note: cfg.dispenseNote })
        b.lastStockUpdateAt = at(day, 18, 45)
      }
      // reorder check
      if ((day - START) % 4 === cycleOffset[b.id] || (isToday && chance(0.6))) {
        if (b.id === staleBranch && day > -5) continue
        const open = myReqs.some((r) => r.fromBranchId === b.id && ["pending", "approved", "shipped"].includes(r.status))
        if (open) continue
        const need = []
        for (const d of assortment[b.id]) {
          const it = itemOf(b.id, d.id)
          const q = qtyOf(b.id, d.id)
          if (q <= it.min * 1.15) need.push({ drug: d, qty: Math.max(1, it.max - q) })
        }
        if (need.length) {
          const urgent = need.some(({ drug }) => qtyOf(b.id, drug.id) === 0)
          const r = createRequisition(b, day, need.slice(0, 12), urgent ? "urgent" : "normal")
          if (day > -3) notify(MAIN.id, "requisition", urgent ? "warning" : "info", `ใบเบิกใหม่ ${r.code}`, `${b.shortName} ขอเบิกยา ${r.items.length} รายการ`, `/requisitions/${r.id}`, day, day < -1)
        }
      }
    }
  }

  // demo-specific stock conditions at the end of simulation
  function drain(branchId, drug, leave) {
    const d = drugRef(drug)
    const q = qtyOf(branchId, d.id)
    if (q <= leave) return
    const parts = consume(branchId, d.id, q - leave)
    parts.forEach((p) => tx(branchId, d.id, p.lot.lotNo, "dispense", -p.qty, 0, pharmacistOf(branchId), null, undefined, 9))
  }
  const ctx = { MAIN, SUBS, drug: drugRef, at, createRequisition, pharmacistOf, drain, forceExpiry, notify }
  cfg.scenario(ctx)

  // make sure each workflow state is represented: approve the oldest pending requisition
  {
    const pending = myReqs.filter((r) => r.status === "pending").sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    if (pending.length > 2) {
      const r = pending[0]
      r.items.forEach((it) => (it.approvedQty = Math.min(it.requestedQty, qtyOf(MAIN.id, it.drugId))))
      r.status = "approved"
      r.history.push({ status: "approved", at: at(0, 9, 20), by: cfg.mainUser, note: "อนุมัติ รอจัดส่งรอบบ่าย" })
      r.updatedAt = at(0, 9, 20)
    }
  }

  // latest notifications (unread) for demo
  cfg.headlines(ctx)
  for (const r of myReqs.filter((r) => r.status === "shipped")) {
    notify(r.fromBranchId, "requisition", "info", `ใบเบิก ${r.code} อยู่ระหว่างจัดส่ง`, `${cfg.mainLabel}จัดส่งยาแล้ว กรุณากดรับเมื่อได้รับของ`, `/requisitions/${r.id}`, 0, false)
  }
  for (const r of myReqs.filter((r) => r.status === "approved")) {
    notify(r.fromBranchId, "requisition", "success", `ใบเบิก ${r.code} ได้รับการอนุมัติ`, `${cfg.mainLabel}อนุมัติใบเบิกแล้ว รอจัดส่ง`, `/requisitions/${r.id}`, 0, false)
  }

  // keep item detail only for the 3 latest updates of each branch (storage budget)
  for (const b of SUBS) {
    const mine = stockUpdates.filter((u) => u.branchId === b.id).sort((x, y) => y.at.localeCompare(x.at))
    mine.forEach((u, i) => {
      u.itemCount = u.items.length
      u.totalQty = u.items.reduce((s, it) => s + it.qty, 0)
      if (i >= 3) u.items = []
    })
  }
}

// =====================================================================
// 1) โรงพยาบาลนครธารา — hospital drug warehouse + satellite pharmacies (Isan)
// =====================================================================
const NTH = "ph_nth"
simulatePharmacy({
  pharmacy: {
    id: NTH,
    code: "NTH",
    name: "โรงพยาบาลนครธารา",
    shortName: "รพ.นครธารา",
    description: "เครือข่ายห้องยาและคลังเวชภัณฑ์ โรงพยาบาลนครธารา (ข้อมูลสมมติสำหรับสาธิต)",
    address: "99 ถนนมิตรภาพ ต.ในเมือง อ.เมือง จ.ขอนแก่น 40000",
    phone: "043-000-999",
    email: "pharmacy@nth.demo",
    color: "#3b5de0",
    logo: "/logos/nakhon-thara.svg",
  },
  since: -400,
  mainStreet: "99 ถนนมิตรภาพ",
  subStreet: () => `หมู่ ${int(1, 12)}`,
  districtPrefix: () => "อ.",
  provincePrefix: () => "จ.",
  phonePrefix: "043",
  mainHours: "ทุกวัน 24 ชั่วโมง",
  subHours: "จ.-ส. 08:00-20:00",
  drugIdPrefix: "drg_",
  barcodeBase: 1000000000,
  mainLabel: "คลังกลาง",
  mainUser: "usr_mainph",
  whUser: "usr_whstaff",
  staleBranch: "br_phuwiang",
  weekendFactor: 0.5,
  shipNote: "จัดส่งด้วยรถขนส่งเวชภัณฑ์",
  receiveNote: "รับยาจากคลังกลาง",
  dispenseNote: "บันทึกการจ่ายยาประจำวัน",
  branches: [
    { id: "br_main", code: "NTH-WH", name: "คลังเวชภัณฑ์กลาง รพ.นครธารา", shortName: "คลังกลาง", type: "main", district: "เมืองขอนแก่น", province: "ขอนแก่น", lat: 16.4322, lng: 102.8236, manager: "ภก.ธนวัฒน์ แก้วมณี", size: 0 },
    { id: "br_banphai", code: "NTH-BP", name: "ห้องยา รพ.นครธารา สาขาบ้านไผ่", shortName: "บ้านไผ่", type: "sub", district: "บ้านไผ่", province: "ขอนแก่น", lat: 16.0601, lng: 102.7312, manager: "ภญ.ปิยะนุช ทองดี", size: 1.25 },
    { id: "br_chumphae", code: "NTH-CP", name: "ห้องยา รพ.นครธารา สาขาชุมแพ", shortName: "ชุมแพ", type: "sub", district: "ชุมแพ", province: "ขอนแก่น", lat: 16.5446, lng: 102.0996, manager: "ภก.อนุชา พรหมมา", size: 1.1 },
    { id: "br_namphong", code: "NTH-NP", name: "ศูนย์สุขภาพนครธารา น้ำพอง", shortName: "น้ำพอง", type: "sub", district: "น้ำพอง", province: "ขอนแก่น", lat: 16.7036, lng: 102.8565, manager: "ภญ.ดารุณี มีสุข", size: 0.75 },
    { id: "br_phon", code: "NTH-PL", name: "ห้องยา รพ.นครธารา สาขาพล", shortName: "พล", type: "sub", district: "พล", province: "ขอนแก่น", lat: 15.8124, lng: 102.5996, manager: "ภก.วีระพงษ์ ศรีวงศ์", size: 0.9 },
    { id: "br_phuwiang", code: "NTH-PW", name: "คลินิกเวชกรรมนครธารา ภูเวียง", shortName: "ภูเวียง", type: "sub", district: "ภูเวียง", province: "ขอนแก่น", lat: 16.6556, lng: 102.3729, manager: "ภญ.สุภาพร คำแก้ว", size: 0.6 },
    { id: "br_sarakham", code: "NTH-MK", name: "ห้องยา รพ.นครธารา สาขามหาสารคาม", shortName: "มหาสารคาม", type: "sub", district: "เมืองมหาสารคาม", province: "มหาสารคาม", lat: 16.1848, lng: 103.3006, manager: "ภก.ณัฐพล บุญมา", size: 1.15 },
    { id: "br_kalasin", code: "NTH-KS", name: "ศูนย์สุขภาพนครธารา กาฬสินธุ์", shortName: "กาฬสินธุ์", type: "sub", district: "เมืองกาฬสินธุ์", province: "กาฬสินธุ์", lat: 16.4335, lng: 103.5062, manager: "ภญ.อรอุมา จันทร์เพ็ญ", size: 0.8 },
    { id: "br_nongruea", code: "NTH-NR", name: "ห้องยา รพ.นครธารา สาขาหนองเรือ", shortName: "หนองเรือ", type: "sub", district: "หนองเรือ", province: "ขอนแก่น", lat: 16.4916, lng: 102.4331, manager: "ภก.สิทธิชัย ภูมิสวัสดิ์", size: 0.85, openDay: -40 },
    { id: "br_kranuan", code: "NTH-KN", name: "ห้องยา รพ.นครธารา สาขากระนวน", shortName: "กระนวน", type: "sub", district: "กระนวน", province: "ขอนแก่น", lat: 16.7071, lng: 103.0811, manager: "ภญ.จิราพร แสนทวี", size: 0.9, openDay: -34 },
    { id: "br_mancha", code: "NTH-MC", name: "คลินิกเวชกรรมนครธารา มัญจาคีรี", shortName: "มัญจาคีรี", type: "sub", district: "มัญจาคีรี", province: "ขอนแก่น", lat: 16.131, lng: 102.537, manager: "ภก.ชัยวัฒน์ นามวงษ์", size: 0.6, openDay: -14 },
    { id: "br_nongsonghong", code: "NTH-NS", name: "ศูนย์สุขภาพนครธารา หนองสองห้อง", shortName: "หนองสองห้อง", type: "sub", district: "หนองสองห้อง", province: "ขอนแก่น", lat: 15.729, lng: 102.789, manager: "ภญ.มณีรัตน์ ศรีภูมิ", size: 0.7, openDay: -10 },
    { id: "br_ubolratana", code: "NTH-UR", name: "คลินิกเวชกรรมนครธารา อุบลรัตน์", shortName: "อุบลรัตน์", type: "sub", district: "อุบลรัตน์", province: "ขอนแก่น", lat: 16.756, lng: 102.618, manager: "ภก.พงศกร ชาญเชี่ยว", size: 0.55, openDay: -6 },
    { id: "br_roiet", code: "NTH-RE", name: "ห้องยา รพ.นครธารา สาขาร้อยเอ็ด", shortName: "ร้อยเอ็ด", type: "sub", district: "เมืองร้อยเอ็ด", province: "ร้อยเอ็ด", lat: 16.0538, lng: 103.652, manager: "ภญ.กัญญารัตน์ พลศรี", size: 1.05, openDay: -28 },
    { id: "br_udon", code: "NTH-UD", name: "ห้องยา รพ.นครธารา สาขาอุดรธานี", shortName: "อุดรธานี", type: "sub", district: "เมืองอุดรธานี", province: "อุดรธานี", lat: 17.4138, lng: 102.7872, manager: "ภก.ศักดิ์ดา วิเศษศรี", size: 1.2, openDay: -24 },
    { id: "br_chaiyaphum", code: "NTH-CY", name: "ศูนย์สุขภาพนครธารา ชัยภูมิ", shortName: "ชัยภูมิ", type: "sub", district: "เมืองชัยภูมิ", province: "ชัยภูมิ", lat: 15.8068, lng: 102.0315, manager: "ภญ.สุนิสา บุญประเสริฐ", size: 0.8, openDay: -19 },
  ],
  manufacturers: ["ธาราฟาร์มาซูติคอล", "สยามเภสัชเคมี", "เมดิแลบ (ประเทศไทย)", "อีสานเภสัชกรรม", "ไบโอนิวทริก้า", "เอเชียเมดิคอลซัพพลาย"],
  // prettier-ignore
  drugs: [
    // code, generic, thai, category, form, strength, unit, packSize, packUnit, cost, price, usage/day, storage, highAlert, controlled, color
    ["D-0001","Paracetamol","ยาแก้ปวด ลดไข้","analgesic","tablet","500 mg","เม็ด",1000,"กระปุก",0.18,1,60,"room",0,0,"#60a5fa"],
    ["D-0002","Ibuprofen","ยาแก้ปวด ลดการอักเสบ","analgesic","tablet","400 mg","เม็ด",500,"กระปุก",0.45,2,18,"room",0,0,"#f472b6"],
    ["D-0003","Tramadol HCl","ยาแก้ปวดระดับปานกลาง-รุนแรง","analgesic","capsule","50 mg","แคปซูล",100,"กล่อง",1.2,5,6,"controlled",0,1,"#a78bfa"],
    ["D-0004","Metformin HCl","ยาลดระดับน้ำตาลในเลือด","antidiabetic","tablet","500 mg","เม็ด",1000,"กระปุก",0.35,1.5,55,"room",0,0,"#f8fafc"],
    ["D-0005","Glipizide","ยาเบาหวานกลุ่มซัลโฟนิลยูเรีย","antidiabetic","tablet","5 mg","เม็ด",500,"กระปุก",0.4,2,16,"room",0,0,"#93c5fd"],
    ["D-0006","Insulin Regular (RI)","อินซูลินออกฤทธิ์สั้น","antidiabetic","injection","100 IU/mL 10 mL","ขวด",1,"ขวด",180,320,1.2,"cold",1,0,"#fbbf24"],
    ["D-0007","Insulin Glargine","อินซูลินออกฤทธิ์ยาว","antidiabetic","pen","100 IU/mL 3 mL","ปากกา",5,"กล่อง",420,690,0.8,"cold",1,0,"#a78bfa"],
    ["D-0008","Amlodipine","ยาลดความดันโลหิต","cardiovascular","tablet","5 mg","เม็ด",1000,"กระปุก",0.22,1,48,"room",0,0,"#fde68a"],
    ["D-0009","Enalapril Maleate","ยาลดความดันกลุ่ม ACEI","cardiovascular","tablet","5 mg","เม็ด",500,"กระปุก",0.3,1,30,"room",0,0,"#fca5a5"],
    ["D-0010","Losartan Potassium","ยาลดความดันกลุ่ม ARB","cardiovascular","tablet","50 mg","เม็ด",500,"กระปุก",0.75,3,26,"room",0,0,"#c4b5fd"],
    ["D-0011","Atenolol","ยาลดความดันกลุ่ม Beta-blocker","cardiovascular","tablet","50 mg","เม็ด",500,"กระปุก",0.28,1,14,"room",0,0,"#e2e8f0"],
    ["D-0012","Furosemide","ยาขับปัสสาวะ","cardiovascular","tablet","40 mg","เม็ด",500,"กระปุก",0.2,1,12,"room",0,0,"#f1f5f9"],
    ["D-0013","Simvastatin","ยาลดไขมันในเลือด","lipid","tablet","20 mg","เม็ด",500,"กระปุก",0.3,1.5,36,"room",0,0,"#fda4af"],
    ["D-0014","Atorvastatin","ยาลดไขมันในเลือด","lipid","tablet","40 mg","เม็ด",300,"กล่อง",1.1,4,20,"room",0,0,"#fcd34d"],
    ["D-0015","Warfarin Sodium","ยาต้านการแข็งตัวของเลือด","anticoagulant","tablet","3 mg","เม็ด",100,"กล่อง",0.95,3,6,"room",1,0,"#60a5fa"],
    ["D-0016","Aspirin","ยาต้านเกล็ดเลือด","anticoagulant","tablet","81 mg","เม็ด",1000,"กระปุก",0.12,0.5,40,"room",0,0,"#fef3c7"],
    ["D-0017","Enoxaparin Sodium","ยาต้านการแข็งตัวของเลือดชนิดฉีด","anticoagulant","injection","40 mg/0.4 mL","หลอด",10,"กล่อง",95,180,1.1,"room",1,0,"#38bdf8"],
    ["D-0018","Amoxicillin","ยาปฏิชีวนะกลุ่มเพนิซิลลิน","antibiotic","capsule","500 mg","แคปซูล",500,"กระปุก",0.95,3,34,"room",0,0,"#f87171"],
    ["D-0019","Dicloxacillin","ยาปฏิชีวนะสำหรับการติดเชื้อผิวหนัง","antibiotic","capsule","250 mg","แคปซูล",500,"กระปุก",0.85,3,14,"room",0,0,"#34d399"],
    ["D-0020","Amoxicillin Dry Syrup","ยาปฏิชีวนะชนิดน้ำสำหรับเด็ก","antibiotic","syrup","125 mg/5 mL 60 mL","ขวด",1,"ขวด",14,35,5,"room",0,0,"#fb923c"],
    ["D-0021","Ceftriaxone","ยาปฏิชีวนะชนิดฉีด","antibiotic","injection","1 g","ขวด",50,"กล่อง",28,85,4,"room",0,0,"#e5e7eb"],
    ["D-0022","Azithromycin","ยาปฏิชีวนะกลุ่มแมคโครไลด์","antibiotic","tablet","250 mg","เม็ด",100,"กล่อง",4.5,12,7,"room",0,0,"#bae6fd"],
    ["D-0023","Omeprazole","ยาลดกรดในกระเพาะอาหาร","gastro","capsule","20 mg","แคปซูล",500,"กระปุก",0.5,2,38,"room",0,0,"#c084fc"],
    ["D-0024","Domperidone","ยาแก้คลื่นไส้อาเจียน","gastro","tablet","10 mg","เม็ด",500,"กระปุก",0.25,1,16,"room",0,0,"#fef9c3"],
    ["D-0025","Aluminium-Magnesium Hydroxide","ยาลดกรดชนิดน้ำ (Alum milk)","gastro","syrup","240 mL","ขวด",1,"ขวด",12,30,6,"room",0,0,"#e0f2fe"],
    ["D-0026","Oral Rehydration Salt (ORS)","ผงเกลือแร่ทดแทนการเสียน้ำ","gastro","sachet","3.7 g","ซอง",50,"กล่อง",1.8,5,22,"room",0,0,"#fb923c"],
    ["D-0027","Bisacodyl","ยาระบายชนิดเหน็บ","gastro","suppository","10 mg","แท่ง",50,"กล่อง",2.5,8,3,"room",0,0,"#fde68a"],
    ["D-0028","Ondansetron","ยาป้องกันอาเจียนชนิดฉีด","gastro","injection","4 mg/2 mL","หลอด",10,"กล่อง",9,30,2.5,"room",0,0,"#a5b4fc"],
    ["D-0029","Salbutamol MDI","ยาพ่นขยายหลอดลม","respiratory","inhaler","100 mcg x 200 doses","หลอด",1,"หลอด",65,150,3,"room",0,0,"#60a5fa"],
    ["D-0030","Budesonide/Formoterol","ยาพ่นควบคุมอาการหอบหืด","respiratory","inhaler","160/4.5 mcg x 120 doses","หลอด",1,"หลอด",420,780,1.2,"room",0,0,"#f87171"],
    ["D-0031","Dextromethorphan Syrup","ยาบรรเทาอาการไอ","respiratory","syrup","15 mg/5 mL 60 mL","ขวด",1,"ขวด",9,25,8,"room",0,0,"#f43f5e"],
    ["D-0032","Cetirizine","ยาแก้แพ้ ลดน้ำมูก","antihistamine","tablet","10 mg","เม็ด",500,"กระปุก",0.2,1,30,"room",0,0,"#e0e7ff"],
    ["D-0033","Chlorpheniramine","ยาแก้แพ้ชนิดง่วง","antihistamine","tablet","4 mg","เม็ด",1000,"กระปุก",0.06,0.5,28,"room",0,0,"#fde047"],
    ["D-0034","Paracetamol Syrup","ยาลดไข้ชนิดน้ำสำหรับเด็ก","analgesic","syrup","120 mg/5 mL 60 mL","ขวด",1,"ขวด",8,20,10,"room",0,0,"#f87171"],
    ["D-0035","Paracetamol Suppository","ยาลดไข้ชนิดเหน็บสำหรับเด็ก","analgesic","suppository","125 mg","แท่ง",50,"กล่อง",3,9,2,"room",0,0,"#fecaca"],
    ["D-0036","Morphine Sulfate","ยาระงับปวดรุนแรง (ยาเสพติดให้โทษ ป.2)","analgesic","injection","10 mg/mL","หลอด",10,"กล่อง",22,60,0.8,"controlled",1,1,"#e2e8f0"],
    ["D-0037","Fentanyl Transdermal","แผ่นแปะระงับปวดรุนแรง","analgesic","patch","25 mcg/h","แผ่น",5,"กล่อง",210,450,0.3,"controlled",1,1,"#fdba74"],
    ["D-0038","Adrenaline (Epinephrine)","ยาฉุกเฉินภาวะแพ้รุนแรง/หัวใจหยุดเต้น","emergency","injection","1 mg/mL","หลอด",10,"กล่อง",12,40,0.6,"room",1,0,"#fcd34d"],
    ["D-0039","Dexamethasone","ยาสเตียรอยด์ชนิดฉีด","emergency","injection","4 mg/mL","หลอด",10,"กล่อง",5,20,2.2,"room",0,0,"#c7d2fe"],
    ["D-0040","Prednisolone","ยาสเตียรอยด์ชนิดรับประทาน","hormone","tablet","5 mg","เม็ด",1000,"กระปุก",0.15,1,20,"room",0,0,"#fbcfe8"],
    ["D-0041","Levothyroxine","ฮอร์โมนไทรอยด์","hormone","tablet","100 mcg","เม็ด",100,"กล่อง",0.9,3,9,"room",0,0,"#ddd6fe"],
    ["D-0042","Lorazepam","ยานอนหลับ คลายกังวล (วัตถุออกฤทธิ์ฯ)","cns","tablet","1 mg","เม็ด",100,"กล่อง",0.7,3,5,"controlled",0,1,"#f9a8d4"],
    ["D-0043","Fluoxetine","ยาต้านซึมเศร้า","cns","capsule","20 mg","แคปซูล",100,"กล่อง",0.85,4,8,"room",0,0,"#86efac"],
    ["D-0044","Folic Acid","วิตามินบำรุงเลือด","vitamin","tablet","5 mg","เม็ด",1000,"กระปุก",0.05,0.5,30,"room",0,0,"#fde68a"],
    ["D-0045","Ferrous Fumarate","ยาบำรุงเลือด ธาตุเหล็ก","vitamin","tablet","200 mg","เม็ด",1000,"กระปุก",0.1,0.5,32,"room",0,0,"#b45309"],
    ["D-0046","Vitamin B1-6-12","วิตามินบีรวม","vitamin","tablet","100/100/0.1 mg","เม็ด",500,"กระปุก",0.35,1.5,24,"room",0,0,"#f472b6"],
    ["D-0047","Triamcinolone Cream","ยาทาสเตียรอยด์ลดการอักเสบผิวหนัง","derm","cream","0.1% 5 g","หลอด",1,"หลอด",6,20,6,"room",0,0,"#38bdf8"],
    ["D-0048","Clotrimazole Cream","ยาทาฆ่าเชื้อรา","derm","cream","1% 15 g","หลอด",1,"หลอด",9,30,5,"room",0,0,"#34d399"],
    ["D-0049","Silver Sulfadiazine Cream","ยาทาแผลไฟไหม้","derm","cream","1% 25 g","หลอด",1,"หลอด",28,70,1.5,"room",0,0,"#94a3b8"],
    ["D-0050","Chloramphenicol Eye Drops","ยาหยอดตาฆ่าเชื้อ","eye","drops","0.5% 5 mL","ขวด",1,"ขวด",12,35,4,"cold",0,0,"#f87171"],
    ["D-0051","Artificial Tears","น้ำตาเทียม","eye","drops","10 mL","ขวด",1,"ขวด",25,60,5,"room",0,0,"#7dd3fc"],
    ["D-0052","Normal Saline (NSS 0.9%)","สารน้ำทางหลอดเลือดดำ","fluid","iv","1000 mL","ถุง",10,"ลัง",22,45,7,"room",0,0,"#38bdf8"],
    ["D-0053","5% Dextrose in NSS/2","สารน้ำทางหลอดเลือดดำ","fluid","iv","1000 mL","ถุง",10,"ลัง",25,50,4,"room",0,0,"#818cf8"],
    ["D-0054","Lactated Ringer's Solution","สารน้ำทางหลอดเลือดดำ","fluid","iv","1000 mL","ถุง",10,"ลัง",26,55,3,"room",0,0,"#2dd4bf"],
  ],
  users: [
    ["usr_admin", "ผู้ดูแลระบบ (Demo)", "admin@nth.demo", "System Administrator", "role_super", null, null],
    ["usr_director", "ภญ.วรรณา ศรีสุข", "director@nth.demo", "หัวหน้ากลุ่มงานเภสัชกรรม", "role_admin", NTH, null],
    ["usr_mainph", "ภก.ธนวัฒน์ แก้วมณี", "warehouse@nth.demo", "เภสัชกรผู้ดูแลคลังเวชภัณฑ์", "role_main_ph", NTH, "br_main"],
    ["usr_whstaff", "นายสมชาย ใจดี", "staff@nth.demo", "เจ้าพนักงานเภสัชกรรม (คลัง)", "role_wh_staff", NTH, "br_main"],
    ["usr_bp_banphai", "ภญ.ปิยะนุช ทองดี", "banphai@nth.demo", "เภสัชกรประจำสาขาบ้านไผ่", "role_branch_ph", NTH, "br_banphai"],
    ["usr_bp_chumphae", "ภก.อนุชา พรหมมา", "chumphae@nth.demo", "เภสัชกรประจำสาขาชุมแพ", "role_branch_ph", NTH, "br_chumphae"],
    ["usr_bp_namphong", "ภญ.ดารุณี มีสุข", "namphong@nth.demo", "เภสัชกรประจำศูนย์น้ำพอง", "role_branch_ph", NTH, "br_namphong"],
    ["usr_bs_namphong", "นางสาวกนกพร สายบุญ", "np.staff@nth.demo", "เจ้าพนักงานเภสัชกรรม", "role_branch_staff", NTH, "br_namphong"],
    ["usr_bp_phon", "ภก.วีระพงษ์ ศรีวงศ์", "phon@nth.demo", "เภสัชกรประจำสาขาพล", "role_branch_ph", NTH, "br_phon"],
    ["usr_bp_phuwiang", "ภญ.สุภาพร คำแก้ว", "phuwiang@nth.demo", "เภสัชกรประจำคลินิกภูเวียง", "role_branch_ph", NTH, "br_phuwiang"],
    ["usr_bp_sarakham", "ภก.ณัฐพล บุญมา", "sarakham@nth.demo", "เภสัชกรประจำสาขามหาสารคาม", "role_branch_ph", NTH, "br_sarakham"],
    ["usr_bp_kalasin", "ภญ.อรอุมา จันทร์เพ็ญ", "kalasin@nth.demo", "เภสัชกรประจำศูนย์กาฬสินธุ์", "role_branch_ph", NTH, "br_kalasin"],
    ["usr_bp_nongruea", "ภก.สิทธิชัย ภูมิสวัสดิ์", "nongruea@nth.demo", "เภสัชกรประจำสาขาหนองเรือ", "role_branch_ph", NTH, "br_nongruea"],
    ["usr_bp_kranuan", "ภญ.จิราพร แสนทวี", "kranuan@nth.demo", "เภสัชกรประจำสาขากระนวน", "role_branch_ph", NTH, "br_kranuan"],
    ["usr_bp_mancha", "ภก.ชัยวัฒน์ นามวงษ์", "mancha@nth.demo", "เภสัชกรประจำคลินิกมัญจาคีรี", "role_branch_ph", NTH, "br_mancha"],
    ["usr_bp_nongsonghong", "ภญ.มณีรัตน์ ศรีภูมิ", "nongsonghong@nth.demo", "เภสัชกรประจำศูนย์หนองสองห้อง", "role_branch_ph", NTH, "br_nongsonghong"],
    ["usr_bp_ubolratana", "ภก.พงศกร ชาญเชี่ยว", "ubolratana@nth.demo", "เภสัชกรประจำคลินิกอุบลรัตน์", "role_branch_ph", NTH, "br_ubolratana"],
    ["usr_bp_roiet", "ภญ.กัญญารัตน์ พลศรี", "roiet@nth.demo", "เภสัชกรประจำสาขาร้อยเอ็ด", "role_branch_ph", NTH, "br_roiet"],
    ["usr_bs_roiet", "นายวิทยา คำมูล", "re.staff@nth.demo", "เจ้าพนักงานเภสัชกรรม", "role_branch_staff", NTH, "br_roiet"],
    ["usr_bp_udon", "ภก.ศักดิ์ดา วิเศษศรี", "udon@nth.demo", "เภสัชกรประจำสาขาอุดรธานี", "role_branch_ph", NTH, "br_udon"],
    ["usr_bs_udon", "นางสาวพรทิพย์ ศรีจันทร์", "ud.staff@nth.demo", "เจ้าพนักงานเภสัชกรรม", "role_branch_staff", NTH, "br_udon"],
    ["usr_bp_chaiyaphum", "ภญ.สุนิสา บุญประเสริฐ", "chaiyaphum@nth.demo", "เภสัชกรประจำศูนย์ชัยภูมิ", "role_branch_ph", NTH, "br_chaiyaphum"],
    ["usr_auditor", "นายประเสริฐ วงศ์ใหญ่", "audit@nth.demo", "ผู้ตรวจสอบภายใน", "role_auditor", NTH, null],
  ],
  scenario({ SUBS, MAIN, drug, at, createRequisition, pharmacistOf, drain, forceExpiry }) {
    // a rejected and a cancelled requisition for variety
    const b = SUBS[1]
    const r = createRequisition(b, -9, [{ drug: drug(36), qty: 10 }, { drug: drug(2), qty: 100 }])
    r.status = "rejected"
    r.items.forEach((i) => (i.approvedQty = 0))
    r.history.push({ status: "rejected", at: at(-9, 14), by: "usr_mainph", note: "ยาควบคุมพิเศษ ต้องแนบใบสั่งแพทย์ประกอบการเบิก" })
    r.updatedAt = at(-9, 14)
    const b2 = SUBS[4]
    const r2 = createRequisition(b2, -15, [{ drug: drug(5), qty: 4 }])
    r2.status = "cancelled"
    r2.history.push({ status: "cancelled", at: at(-15, 12), by: pharmacistOf(b2.id), note: "สร้างซ้ำ ยกเลิกรายการ" })
    r2.updatedAt = at(-15, 12)

    drain("br_namphong", 3, 0) // Metformin out of stock
    drain("br_phon", 17, 3) // Amoxicillin critically low
    drain("br_kalasin", 28, 0) // Salbutamol out
    drain("br_chumphae", 7, 12) // Amlodipine low
    drain("br_phuwiang", 0, 40) // Paracetamol low
    drain(MAIN.id, 29, 2) // Budesonide/Formoterol low at main
    forceExpiry("br_banphai", 49, -4) // chloramphenicol eye drop expired
    forceExpiry("br_sarakham", 19, 12) // amoxicillin syrup expiring soon
    forceExpiry("br_chumphae", 46, 21)
    forceExpiry("br_kalasin", 33, 45)
    forceExpiry(MAIN.id, 5, 26) // insulin at main expiring
    forceExpiry(MAIN.id, 21, 70)
  },
  headlines({ MAIN, notify }) {
    notify(MAIN.id, "update", "info", "บ้านไผ่ อัปเดตสต็อกแล้ว", "บันทึกการจ่ายยาประจำวัน", "/monitor", 0, false)
    notify(MAIN.id, "stock", "warning", "ยาในคลังกลางใกล้หมด", "Budesonide/Formoterol เหลือต่ำกว่าจุดสั่งซื้อ", "/inventory?status=low", 0, false)
    notify("br_namphong", "stock", "critical", "ยาหมดสต็อก", "Metformin HCl 500 mg หมดสต็อกที่ศูนย์น้ำพอง", "/inventory?status=out", 0, false)
  },
})

// =====================================================================
// 2) Wellnext — retail drugstore chain, Bangkok & vicinity
// =====================================================================
const WN = "ph_wellnext"
simulatePharmacy({
  pharmacy: {
    id: WN,
    code: "WN",
    name: "Wellnext Pharmacy",
    shortName: "Wellnext",
    description: "เครือข่ายร้านยาคุณภาพ Wellnext ในกรุงเทพฯ และปริมณฑล พร้อมศูนย์กระจายสินค้า (ข้อมูลสมมติสำหรับสาธิต)",
    address: "88/8 ถนนบางนา-ตราด แขวงบางนาใต้ เขตบางนา กรุงเทพฯ 10260",
    phone: "02-000-8888",
    email: "hello@wellnext.demo",
    color: "#0d9488",
    logo: "/logos/wellnext.svg",
  },
  since: -260,
  days: 30, // shorter simulated history keeps the browser-storage footprint small
  mainStreet: "88/8 ถนนบางนา-ตราด",
  subStreet: (b) => b.street,
  districtPrefix: (b) => (b.province === "กรุงเทพฯ" ? "เขต" : "อ."),
  provincePrefix: (b) => (b.province === "กรุงเทพฯ" ? "" : "จ."),
  phonePrefix: "02",
  mainHours: "จ.-ส. 06:00-22:00",
  subHours: "ทุกวัน 08:00-22:00",
  drugIdPrefix: "drg_wn_",
  barcodeBase: 2000000000,
  mainLabel: "ศูนย์กระจายสินค้า",
  mainUser: "usr_wn_mainph",
  whUser: "usr_wn_whstaff",
  staleBranch: "br_wn_rangsit",
  weekendFactor: 1.2, // retail stores are busier on Sundays
  shipNote: "จัดส่งด้วยรถควบคุมอุณหภูมิ Wellnext Logistics",
  receiveNote: "รับสินค้าจากศูนย์กระจายสินค้า",
  dispenseNote: "สรุปยอดขายและจ่ายยาประจำวัน",
  branches: [
    { id: "br_wn_dc", code: "WN-DC", name: "ศูนย์กระจายสินค้า Wellnext บางนา", shortName: "DC บางนา", type: "main", district: "บางนา", province: "กรุงเทพฯ", lat: 13.6683, lng: 100.6345, manager: "ภก.กิตติพัฒน์ วงศ์สวัสดิ์", size: 0 },
    { id: "br_wn_siam", code: "WN-SM", name: "Wellnext สยามสแควร์", shortName: "สยาม", type: "sub", district: "ปทุมวัน", province: "กรุงเทพฯ", street: "ถนนพระราม 1", lat: 13.7454, lng: 100.5341, manager: "ภญ.ณิชาภัทร ศรีสวัสดิ์", size: 1.3 },
    { id: "br_wn_ari", code: "WN-AR", name: "Wellnext อารีย์", shortName: "อารีย์", type: "sub", district: "พญาไท", province: "กรุงเทพฯ", street: "ถนนพหลโยธิน", lat: 13.7797, lng: 100.5446, manager: "ภก.ภูริวัฒน์ ทองประเสริฐ", size: 1.0 },
    { id: "br_wn_thonglor", code: "WN-TL", name: "Wellnext ทองหล่อ", shortName: "ทองหล่อ", type: "sub", district: "วัฒนา", province: "กรุงเทพฯ", street: "ถนนสุขุมวิท 55", lat: 13.732, lng: 100.5818, manager: "ภญ.พิมพ์ลภัส อินทรวงศ์", size: 1.1 },
    { id: "br_wn_ngamwong", code: "WN-NW", name: "Wellnext งามวงศ์วาน", shortName: "งามวงศ์วาน", type: "sub", district: "เมืองนนทบุรี", province: "นนทบุรี", street: "ถนนงามวงศ์วาน", lat: 13.8577, lng: 100.542, manager: "ภก.ศุภกร แสงทอง", size: 0.9 },
    { id: "br_wn_bangkae", code: "WN-BK", name: "Wellnext บางแค", shortName: "บางแค", type: "sub", district: "บางแค", province: "กรุงเทพฯ", street: "ถนนเพชรเกษม", lat: 13.7136, lng: 100.4084, manager: "ภญ.รัชนีกร บุญเรือง", size: 0.8 },
    { id: "br_wn_rangsit", code: "WN-RS", name: "Wellnext รังสิต", shortName: "รังสิต", type: "sub", district: "ธัญบุรี", province: "ปทุมธานี", street: "ถนนรังสิต-นครนายก", lat: 13.9877, lng: 100.617, manager: "ภก.ธนากร จิตรมั่น", size: 0.7 },
    { id: "br_wn_silom", code: "WN-SL", name: "Wellnext สีลม", shortName: "สีลม", type: "sub", district: "บางรัก", province: "กรุงเทพฯ", street: "ถนนสีลม", lat: 13.7262, lng: 100.5297, manager: "ภญ.ธิดารัตน์ เลิศวิไล", size: 1.2, openDay: -27 },
    { id: "br_wn_ladprao", code: "WN-LP", name: "Wellnext ลาดพร้าว", shortName: "ลาดพร้าว", type: "sub", district: "จตุจักร", province: "กรุงเทพฯ", street: "ถนนลาดพร้าว", lat: 13.816, lng: 100.561, manager: "ภก.อภิสิทธิ์ ชัยมงคล", size: 1.0, openDay: -23 },
    { id: "br_wn_onnut", code: "WN-ON", name: "Wellnext อ่อนนุช", shortName: "อ่อนนุช", type: "sub", district: "สวนหลวง", province: "กรุงเทพฯ", street: "ถนนอ่อนนุช", lat: 13.7055, lng: 100.601, manager: "ภญ.วรางคณา สุขเจริญ", size: 0.8, openDay: -15 },
    { id: "br_wn_ratchada", code: "WN-RC", name: "Wellnext รัชดา", shortName: "รัชดา", type: "sub", district: "ห้วยขวาง", province: "กรุงเทพฯ", street: "ถนนรัชดาภิเษก", lat: 13.766, lng: 100.574, manager: "ภก.เกียรติศักดิ์ ปัญญาดี", size: 0.95, openDay: -19 },
    { id: "br_wn_pinklao", code: "WN-PK", name: "Wellnext ปิ่นเกล้า", shortName: "ปิ่นเกล้า", type: "sub", district: "บางกอกน้อย", province: "กรุงเทพฯ", street: "ถนนบรมราชชนนี", lat: 13.778, lng: 100.476, manager: "ภญ.ศิริพร มหาวงศ์", size: 0.85, openDay: -12 },
    { id: "br_wn_minburi", code: "WN-MB", name: "Wellnext มีนบุรี", shortName: "มีนบุรี", type: "sub", district: "มีนบุรี", province: "กรุงเทพฯ", street: "ถนนรามอินทรา", lat: 13.813, lng: 100.73, manager: "ภก.ปฏิภาณ ทองคำ", size: 0.65, openDay: -7 },
    { id: "br_wn_pakkret", code: "WN-PG", name: "Wellnext ปากเกร็ด", shortName: "ปากเกร็ด", type: "sub", district: "ปากเกร็ด", province: "นนทบุรี", street: "ถนนแจ้งวัฒนะ", lat: 13.903, lng: 100.527, manager: "ภญ.นภัสสร วงศ์ไทย", size: 0.75, openDay: -9 },
    { id: "br_wn_samutprakan", code: "WN-SP", name: "Wellnext สมุทรปราการ", shortName: "สมุทรปราการ", type: "sub", district: "เมืองสมุทรปราการ", province: "สมุทรปราการ", street: "ถนนสุขุมวิท", lat: 13.599, lng: 100.597, manager: "ภก.ธีรวัฒน์ แก้วกาญจนา", size: 0.7, openDay: -4 },
  ],
  manufacturers: ["เวลเน็กซ์ ฟาร์มา", "กรุงเทพเภสัชภัณฑ์", "ไทยเฮลท์แคร์ แล็บ", "แปซิฟิก เมดิซีน", "สุขภาพดี ฟาร์มาซูติคอล", "โกลบอลเฮลท์ (ประเทศไทย)"],
  // prettier-ignore
  drugs: [
    // code, generic, thai, category, form, strength, unit, packSize, packUnit, cost, price, usage/day, storage, highAlert, controlled, color
    ["W-0001","Paracetamol","ยาแก้ปวด ลดไข้","analgesic","tablet","500 mg","เม็ด",100,"กล่อง",0.25,1.5,80,"room",0,0,"#60a5fa"],
    ["W-0002","Ibuprofen","ยาแก้ปวด ลดการอักเสบ","analgesic","tablet","400 mg","เม็ด",100,"กล่อง",0.6,3,24,"room",0,0,"#f472b6"],
    ["W-0003","Naproxen","ยาแก้ปวดกล้ามเนื้อ ปวดประจำเดือน","analgesic","tablet","250 mg","เม็ด",100,"กล่อง",0.9,4,10,"room",0,0,"#93c5fd"],
    ["W-0004","Mefenamic Acid","ยาบรรเทาปวดประจำเดือน","analgesic","capsule","500 mg","แคปซูล",100,"กล่อง",0.8,4,12,"room",0,0,"#facc15"],
    ["W-0005","Diclofenac Gel","เจลทาบรรเทาปวดกล้ามเนื้อ","analgesic","cream","1% 30 g","หลอด",1,"หลอด",38,95,6,"room",0,0,"#2dd4bf"],
    ["W-0006","Paracetamol Syrup","ยาลดไข้ชนิดน้ำสำหรับเด็ก","analgesic","syrup","120 mg/5 mL 60 mL","ขวด",1,"ขวด",9,25,9,"room",0,0,"#f87171"],
    ["W-0007","Cetirizine","ยาแก้แพ้ ลดน้ำมูก","antihistamine","tablet","10 mg","เม็ด",100,"กล่อง",0.3,2,30,"room",0,0,"#e0e7ff"],
    ["W-0008","Loratadine","ยาแก้แพ้ชนิดไม่ง่วง","antihistamine","tablet","10 mg","เม็ด",100,"กล่อง",0.35,2,22,"room",0,0,"#bfdbfe"],
    ["W-0009","Fexofenadine","ยาแก้แพ้ แพ้อากาศ","antihistamine","tablet","180 mg","เม็ด",30,"กล่อง",3.5,12,9,"room",0,0,"#fbcfe8"],
    ["W-0010","Chlorpheniramine","ยาแก้แพ้ชนิดง่วง","antihistamine","tablet","4 mg","เม็ด",500,"กระปุก",0.08,0.75,18,"room",0,0,"#fde047"],
    ["W-0011","Bromhexine","ยาละลายเสมหะ","respiratory","tablet","8 mg","เม็ด",100,"กล่อง",0.4,2,16,"room",0,0,"#e2e8f0"],
    ["W-0012","Dextromethorphan Syrup","ยาบรรเทาอาการไอ","respiratory","syrup","15 mg/5 mL 60 mL","ขวด",1,"ขวด",11,35,10,"room",0,0,"#f43f5e"],
    ["W-0013","Guaifenesin Syrup","ยาขับเสมหะชนิดน้ำ","respiratory","syrup","100 mg/5 mL 120 mL","ขวด",1,"ขวด",18,55,7,"room",0,0,"#fb923c"],
    ["W-0014","Salbutamol MDI","ยาพ่นขยายหลอดลม","respiratory","inhaler","100 mcg x 200 doses","หลอด",1,"หลอด",70,165,2.5,"room",0,0,"#60a5fa"],
    ["W-0015","Montelukast","ยาป้องกันหอบหืดและภูมิแพ้","respiratory","tablet","10 mg","เม็ด",30,"กล่อง",4,15,5,"room",0,0,"#fcd34d"],
    ["W-0016","Omeprazole","ยาลดกรดในกระเพาะอาหาร","gastro","capsule","20 mg","แคปซูล",100,"กล่อง",0.6,3,26,"room",0,0,"#c084fc"],
    ["W-0017","Simethicone","ยาขับลม ลดท้องอืด","gastro","tablet","80 mg","เม็ด",100,"กล่อง",0.5,2.5,14,"room",0,0,"#bbf7d0"],
    ["W-0018","Loperamide","ยาบรรเทาอาการท้องเสีย","gastro","capsule","2 mg","แคปซูล",100,"กล่อง",0.45,3,9,"room",0,0,"#86efac"],
    ["W-0019","Oral Rehydration Salt (ORS)","ผงเกลือแร่ทดแทนการเสียน้ำ","gastro","sachet","3.7 g","ซอง",50,"กล่อง",2,6,24,"room",0,0,"#fb923c"],
    ["W-0020","Aluminium-Magnesium Hydroxide","ยาลดกรดชนิดน้ำ (Alum milk)","gastro","syrup","240 mL","ขวด",1,"ขวด",14,38,6,"room",0,0,"#e0f2fe"],
    ["W-0021","Hyoscine Butylbromide","ยาบรรเทาปวดเกร็งท้อง","gastro","tablet","10 mg","เม็ด",100,"กล่อง",0.7,3,8,"room",0,0,"#fef3c7"],
    ["W-0022","Domperidone","ยาแก้คลื่นไส้อาเจียน","gastro","tablet","10 mg","เม็ด",100,"กล่อง",0.3,1.5,10,"room",0,0,"#fef9c3"],
    ["W-0023","Amoxicillin","ยาปฏิชีวนะกลุ่มเพนิซิลลิน","antibiotic","capsule","500 mg","แคปซูล",100,"กล่อง",1.1,4,20,"room",0,0,"#f87171"],
    ["W-0024","Azithromycin","ยาปฏิชีวนะกลุ่มแมคโครไลด์","antibiotic","tablet","250 mg","เม็ด",30,"กล่อง",5,15,5,"room",0,0,"#bae6fd"],
    ["W-0025","Norfloxacin","ยาปฏิชีวนะรักษาการติดเชื้อทางเดินปัสสาวะ","antibiotic","tablet","400 mg","เม็ด",100,"กล่อง",1.2,5,6,"room",0,0,"#e5e7eb"],
    ["W-0026","Amlodipine","ยาลดความดันโลหิต","cardiovascular","tablet","5 mg","เม็ด",100,"กล่อง",0.3,2,28,"room",0,0,"#fde68a"],
    ["W-0027","Losartan Potassium","ยาลดความดันกลุ่ม ARB","cardiovascular","tablet","50 mg","เม็ด",100,"กล่อง",0.9,4,18,"room",0,0,"#c4b5fd"],
    ["W-0028","Metformin HCl","ยาลดระดับน้ำตาลในเลือด","antidiabetic","tablet","500 mg","เม็ด",100,"กล่อง",0.4,2,30,"room",0,0,"#f8fafc"],
    ["W-0029","Insulin Glargine","อินซูลินออกฤทธิ์ยาว","antidiabetic","pen","100 IU/mL 3 mL","ปากกา",5,"กล่อง",450,750,0.6,"cold",1,0,"#a78bfa"],
    ["W-0030","Simvastatin","ยาลดไขมันในเลือด","lipid","tablet","20 mg","เม็ด",100,"กล่อง",0.4,2,20,"room",0,0,"#fda4af"],
    ["W-0031","Atorvastatin","ยาลดไขมันในเลือด","lipid","tablet","20 mg","เม็ด",30,"กล่อง",1.3,5,14,"room",0,0,"#fcd34d"],
    ["W-0032","Aspirin","ยาต้านเกล็ดเลือด","anticoagulant","tablet","81 mg","เม็ด",100,"กล่อง",0.15,1,18,"room",0,0,"#fef3c7"],
    ["W-0033","Levothyroxine","ฮอร์โมนไทรอยด์","hormone","tablet","50 mcg","เม็ด",100,"กล่อง",1,3.5,6,"room",0,0,"#ddd6fe"],
    ["W-0034","Prednisolone","ยาสเตียรอยด์ชนิดรับประทาน","hormone","tablet","5 mg","เม็ด",100,"กล่อง",0.2,1.5,8,"room",0,0,"#fbcfe8"],
    ["W-0035","Vitamin C","วิตามินซีเสริมภูมิคุ้มกัน","vitamin","tablet","1000 mg","เม็ด",30,"หลอด",2.5,8,26,"room",0,0,"#fb923c"],
    ["W-0036","Vitamin B Complex","วิตามินบีรวม","vitamin","tablet","B1/B6/B12","เม็ด",100,"กระปุก",0.5,2.5,16,"room",0,0,"#f472b6"],
    ["W-0037","Calcium Carbonate","แคลเซียมเสริมกระดูก","vitamin","tablet","1250 mg","เม็ด",60,"กระปุก",1.5,5,14,"room",0,0,"#f1f5f9"],
    ["W-0038","Fish Oil","น้ำมันปลา โอเมก้า-3","vitamin","capsule","1000 mg","แคปซูล",100,"กระปุก",2.2,7,12,"room",0,0,"#fbbf24"],
    ["W-0039","Ferrous Fumarate","ยาบำรุงเลือด ธาตุเหล็ก","vitamin","tablet","200 mg","เม็ด",100,"กล่อง",0.2,1,10,"room",0,0,"#b45309"],
    ["W-0040","Folic Acid","วิตามินบำรุงเลือด","vitamin","tablet","5 mg","เม็ด",100,"กล่อง",0.1,1,8,"room",0,0,"#fde68a"],
    ["W-0041","Clotrimazole Cream","ยาทาฆ่าเชื้อรา","derm","cream","1% 15 g","หลอด",1,"หลอด",12,45,6,"room",0,0,"#34d399"],
    ["W-0042","Hydrocortisone Cream","ยาทาลดผื่นคัน แมลงกัด","derm","cream","1% 15 g","หลอด",1,"หลอด",15,55,5,"room",0,0,"#a5f3fc"],
    ["W-0043","Mupirocin Ointment","ยาทาฆ่าเชื้อแบคทีเรียที่ผิวหนัง","derm","cream","2% 5 g","หลอด",1,"หลอด",45,120,3,"room",0,0,"#fca5a5"],
    ["W-0044","Artificial Tears","น้ำตาเทียม","eye","drops","10 mL","ขวด",1,"ขวด",28,75,7,"room",0,0,"#7dd3fc"],
    ["W-0045","Chloramphenicol Eye Drops","ยาหยอดตาฆ่าเชื้อ","eye","drops","0.5% 5 mL","ขวด",1,"ขวด",14,45,3,"cold",0,0,"#f87171"],
    ["W-0046","Nicotine Transdermal Patch","แผ่นแปะช่วยเลิกบุหรี่","cns","patch","14 mg/24 h","แผ่น",7,"กล่อง",60,140,1.5,"room",0,0,"#cbd5e1"],
  ],
  users: [
    ["usr_wn_director", "ภญ.ชนิดา รุ่งเรืองกิจ", "director@wellnext.demo", "ผู้อำนวยการฝ่ายเภสัชกรรม Wellnext", "role_admin", WN, null],
    ["usr_wn_mainph", "ภก.กิตติพัฒน์ วงศ์สวัสดิ์", "dc@wellnext.demo", "เภสัชกรผู้จัดการศูนย์กระจายสินค้า", "role_main_ph", WN, "br_wn_dc"],
    ["usr_wn_whstaff", "นายธีรภัทร มั่นคง", "dc.staff@wellnext.demo", "เจ้าหน้าที่คลังสินค้า", "role_wh_staff", WN, "br_wn_dc"],
    ["usr_wn_bp_siam", "ภญ.ณิชาภัทร ศรีสวัสดิ์", "siam@wellnext.demo", "เภสัชกรผู้จัดการสาขาสยาม", "role_branch_ph", WN, "br_wn_siam"],
    ["usr_wn_bs_siam", "นางสาวปาณิสรา ใจงาม", "siam.staff@wellnext.demo", "ผู้ช่วยเภสัชกร", "role_branch_staff", WN, "br_wn_siam"],
    ["usr_wn_bp_ari", "ภก.ภูริวัฒน์ ทองประเสริฐ", "ari@wellnext.demo", "เภสัชกรผู้จัดการสาขาอารีย์", "role_branch_ph", WN, "br_wn_ari"],
    ["usr_wn_bp_thonglor", "ภญ.พิมพ์ลภัส อินทรวงศ์", "thonglor@wellnext.demo", "เภสัชกรผู้จัดการสาขาทองหล่อ", "role_branch_ph", WN, "br_wn_thonglor"],
    ["usr_wn_bp_ngamwong", "ภก.ศุภกร แสงทอง", "ngamwong@wellnext.demo", "เภสัชกรผู้จัดการสาขางามวงศ์วาน", "role_branch_ph", WN, "br_wn_ngamwong"],
    ["usr_wn_bp_bangkae", "ภญ.รัชนีกร บุญเรือง", "bangkae@wellnext.demo", "เภสัชกรผู้จัดการสาขาบางแค", "role_branch_ph", WN, "br_wn_bangkae"],
    ["usr_wn_bp_rangsit", "ภก.ธนากร จิตรมั่น", "rangsit@wellnext.demo", "เภสัชกรผู้จัดการสาขารังสิต", "role_branch_ph", WN, "br_wn_rangsit"],
    ["usr_wn_bp_silom", "ภญ.ธิดารัตน์ เลิศวิไล", "silom@wellnext.demo", "เภสัชกรผู้จัดการสาขาสีลม", "role_branch_ph", WN, "br_wn_silom"],
    ["usr_wn_bs_silom", "นายณัฐวุฒิ พรมดี", "silom.staff@wellnext.demo", "ผู้ช่วยเภสัชกร", "role_branch_staff", WN, "br_wn_silom"],
    ["usr_wn_bp_ladprao", "ภก.อภิสิทธิ์ ชัยมงคล", "ladprao@wellnext.demo", "เภสัชกรผู้จัดการสาขาลาดพร้าว", "role_branch_ph", WN, "br_wn_ladprao"],
    ["usr_wn_bp_onnut", "ภญ.วรางคณา สุขเจริญ", "onnut@wellnext.demo", "เภสัชกรผู้จัดการสาขาอ่อนนุช", "role_branch_ph", WN, "br_wn_onnut"],
    ["usr_wn_bp_ratchada", "ภก.เกียรติศักดิ์ ปัญญาดี", "ratchada@wellnext.demo", "เภสัชกรผู้จัดการสาขารัชดา", "role_branch_ph", WN, "br_wn_ratchada"],
    ["usr_wn_bp_pinklao", "ภญ.ศิริพร มหาวงศ์", "pinklao@wellnext.demo", "เภสัชกรผู้จัดการสาขาปิ่นเกล้า", "role_branch_ph", WN, "br_wn_pinklao"],
    ["usr_wn_bp_minburi", "ภก.ปฏิภาณ ทองคำ", "minburi@wellnext.demo", "เภสัชกรผู้จัดการสาขามีนบุรี", "role_branch_ph", WN, "br_wn_minburi"],
    ["usr_wn_bp_pakkret", "ภญ.นภัสสร วงศ์ไทย", "pakkret@wellnext.demo", "เภสัชกรผู้จัดการสาขาปากเกร็ด", "role_branch_ph", WN, "br_wn_pakkret"],
    ["usr_wn_bp_samutprakan", "ภก.ธีรวัฒน์ แก้วกาญจนา", "samutprakan@wellnext.demo", "เภสัชกรผู้จัดการสาขาสมุทรปราการ", "role_branch_ph", WN, "br_wn_samutprakan"],
    ["usr_wn_auditor", "นางสาวอรนุช เพชรรัตน์", "audit@wellnext.demo", "ผู้ตรวจสอบคุณภาพ", "role_auditor", WN, null],
  ],
  scenario({ SUBS, MAIN, drug, at, createRequisition, pharmacistOf, drain, forceExpiry }) {
    const b = SUBS[2] // thonglor
    const r = createRequisition(b, -11, [{ drug: drug("W-0024"), qty: 120 }, { drug: drug("W-0025"), qty: 200 }])
    r.status = "rejected"
    r.items.forEach((i) => (i.approvedQty = 0))
    r.history.push({ status: "rejected", at: at(-11, 14), by: "usr_wn_mainph", note: "จำนวนยาปฏิชีวนะเกินยอดขายเฉลี่ย กรุณาระบุเหตุผลประกอบ" })
    r.updatedAt = at(-11, 14)
    const b2 = SUBS[3] // ngamwong
    const r2 = createRequisition(b2, -6, [{ drug: drug("W-0029"), qty: 5 }])
    r2.status = "cancelled"
    r2.history.push({ status: "cancelled", at: at(-6, 12), by: pharmacistOf(b2.id), note: "ลูกค้ายกเลิกการสั่งจอง" })
    r2.updatedAt = at(-6, 12)

    drain("br_wn_bangkae", "W-0007", 0) // Cetirizine out of stock
    drain("br_wn_siam", "W-0001", 30) // Paracetamol low (busy store)
    drain("br_wn_ngamwong", "W-0019", 0) // ORS out
    drain("br_wn_thonglor", "W-0035", 6) // Vitamin C low
    drain("br_wn_ari", "W-0014", 0) // Salbutamol out
    drain(MAIN.id, "W-0029", 2) // Insulin glargine low at DC
    forceExpiry("br_wn_ari", "W-0044", -6) // artificial tears expired
    forceExpiry("br_wn_siam", "W-0006", 10) // paracetamol syrup expiring soon
    forceExpiry("br_wn_thonglor", "W-0038", 24)
    forceExpiry("br_wn_ngamwong", "W-0045", 40)
    forceExpiry(MAIN.id, "W-0013", 28)
    forceExpiry(MAIN.id, "W-0043", 75)
  },
  headlines({ MAIN, notify }) {
    notify(MAIN.id, "update", "info", "สยาม อัปเดตสต็อกแล้ว", "สรุปยอดขายและจ่ายยาประจำวัน", "/monitor", 0, false)
    notify(MAIN.id, "stock", "warning", "สินค้าใน DC ใกล้หมด", "Insulin Glargine เหลือต่ำกว่าจุดสั่งซื้อ", "/inventory?status=low", 0, false)
    notify("br_wn_bangkae", "stock", "critical", "ยาหมดสต็อก", "Cetirizine 10 mg หมดสต็อกที่สาขาบางแค", "/inventory?status=out", 0, false)
    notify("br_wn_ari", "stock", "critical", "ยาหมดอายุ", "Artificial Tears มีล็อตหมดอายุที่สาขาอารีย์ กรุณาคัดแยก", "/alerts", 0, false)
  },
})

// ---------- cleanup & write ----------
// only the last HISTORY_DAYS of activity are written, to keep the seed (and the first load)
// small (dashboards and charts look back at most 30 days)
const HISTORY_DAYS = 30
const CUTOFF = at(-HISTORY_DAYS, 0)
const cleanDrugs = drugs.map(({ _usage, ...d }) => d)
// a requisition is kept while it was still active inside the window, so every kept transaction's refId resolves
const cleanReqs = requisitions
  .filter((r) => r.updatedAt >= CUTOFF)
  .map(({ _schedule, ...r }) => r)
  .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
const liveLots = lots.filter((l) => l.qty > 0)
const recentTx = transactions.filter((t) => t.at >= CUTOFF).sort((a, b) => a.at.localeCompare(b.at))
const recentUpdates = stockUpdates.filter((u) => u.at >= CUTOFF)
notifications.sort((a, b) => b.createdAt.localeCompare(a.createdAt))

const meta = {
  version: 5,
  baseDate: BASE.toISOString(),
  generatedBy: "scripts/generate-seed.mjs",
  note: "ข้อมูลสมมติทั้งหมดสำหรับการสาธิตระบบ (fictional demo data)",
  settings: { expiryWarnDays: 90, expiryCriticalDays: 30, staleUpdateDays: 3 },
  counters: { requisition: reqSeq, lot: lotSeq },
}

const files = {
  "meta.json": meta,
  "pharmacies.json": pharmacies,
  "branches.json": branches,
  "drugs.json": cleanDrugs,
  "branch-items.json": branchItems,
  "lots.json": liveLots,
  "transactions.json": recentTx,
  "requisitions.json": cleanReqs,
  "stock-updates.json": recentUpdates,
  "roles.json": roles,
  "users.json": users,
  "notifications.json": notifications,
}
let total = 0
for (const [name, data] of Object.entries(files)) {
  const json = JSON.stringify(data, null, name === "transactions.json" || name === "stock-updates.json" || name === "lots.json" ? 0 : 2)
  total += JSON.stringify(data).length
  writeFileSync(join(OUT, name), json + "\n")
  console.log(name.padEnd(22), String(Array.isArray(data) ? data.length : "-").padStart(6), `${(json.length / 1024).toFixed(1)} KB`)
}
console.log("total", `${(total / 1024).toFixed(1)} KB`)
for (const p of pharmacies) {
  const rs = cleanReqs.filter((r) => r.pharmacyId === p.id)
  console.log(p.code, "requisition status:", Object.entries(rs.reduce((m, r) => ((m[r.status] = (m[r.status] || 0) + 1), m), {})))
}
