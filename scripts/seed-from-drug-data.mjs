/**
 * Builds the seed data (data/seed/*.json) from the real source files, through the same code the
 * app uses (lib/central.ts for imports, lib/actions.ts for everything else), so the seed looks
 * exactly as if people had used the app:
 *
 *   node scripts/seed-from-drug-data.mjs [folder]      (default: ../drug-data next to the repo)
 *
 * The folder must hold one file of each kind; they are recognized by name:
 *   *_list.xlsx  → drug list · *_price.xlsx → price list · *_stock.xlsx → stock count
 * (.csv works too). Organization data (pharmacies, branches, users, roles) is kept from data/seed;
 * drugs, stock, prices and all activity are rebuilt for the first pharmacy (รพ.นครธารา):
 *
 *   day 0 (6 weeks before the seed's base date): the drug list and price list are imported,
 *   then scripts/seed-demo-activity.mjs plays out the weeks that follow (supplier deliveries,
 *   branch openings, dispensing, counts, requisitions, price reviews), and on the last morning
 *   the stock report is imported to reconcile the central warehouse.
 *
 * Time runs on a simulated clock and random numbers come from a fixed seed, so every run gives
 * the same output.
 */
process.env.TZ = "Asia/Bangkok"

import { readdirSync, readFileSync, writeFileSync } from "node:fs"
import { registerHooks } from "node:module"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import * as XLSX from "xlsx"

// lib/*.ts import each other without extensions (as the Next.js bundler allows): add ".ts"
registerHooks({
  resolve(specifier, context, next) {
    if (/^\.\.?\//.test(specifier) && !/\.[a-z]+$/i.test(specifier)) {
      try {
        return next(`${specifier}.ts`, context)
      } catch {
        // not a .ts file: resolve as written
      }
    }
    return next(specifier, context)
  },
})

// ---------- simulated clock and seeded random ----------
const RealDate = Date
let NOW = RealDate.now()
class SimDate extends RealDate {
  constructor(...args) {
    if (args.length === 0) super(NOW)
    else super(...args)
  }
  static now() {
    return NOW
  }
}
globalThis.Date = SimDate
const clock = { set: (ms) => (NOW = ms), get: () => NOW }

function mulberry32(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const rng = mulberry32(20261201)
Math.random = rng

const central = await import("../lib/central.ts")
const actions = await import("../lib/actions.ts")
const selectors = await import("../lib/selectors.ts")
const { gridFromWorkbook } = await import("../lib/spreadsheet.ts")
const { simulate } = await import("./seed-demo-activity.mjs")

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..")
const OUT = join(ROOT, "data", "seed")
const SRC = resolve(process.argv[2] ?? join(ROOT, "..", "drug-data"))
const VERSION = 9

const readJson = (name) => JSON.parse(readFileSync(join(OUT, name), "utf8"))
const writeJson = (name, value) => writeFileSync(join(OUT, name), JSON.stringify(value) + "\n")

const meta = readJson("meta.json")
const pharmacies = readJson("pharmacies.json")
const branches = readJson("branches.json")
const roles = readJson("roles.json")
// last-login times of the first pharmacy's users are rebuilt by the simulation
const users = readJson("users.json")

const pharmacy = pharmacies[0]
// the central warehouse admin of the first pharmacy
const importer = users.find((u) => u.id === "usr_mainph") ?? users.find((u) => u.pharmacyId === pharmacy.id && u.roleId === "role_admin") ?? users[0]

const DAY = 86400000
const DAYS = 42
const BASE = new RealDate(meta.baseDate).getTime() // local midnight of "today" in the seed
const T0 = BASE - DAYS * DAY

let db = {
  version: VERSION,
  seededAt: meta.baseDate,
  pharmacies,
  branches: branches.map((b) => ({ ...b, lastStockUpdateAt: null })),
  drugs: [],
  prices: [],
  branchPrices: [],
  importLogs: [],
  branchItems: [],
  lots: [],
  transactions: [],
  requisitions: [],
  stockUpdates: [],
  roles,
  users,
  notifications: [],
  settings: meta.settings,
  counters: { requisition: 1, lot: 1 },
}

const files = readdirSync(SRC)
const grids = {}
for (const [kind, suffix] of [["drugs", "list"], ["prices", "price"], ["stock", "stock"]]) {
  const name = files.find((n) => new RegExp(`_${suffix}\\.(xlsx|xls|csv)$`, "i").test(n))
  if (!name) throw new Error(`no *_${suffix}.xlsx file in ${SRC}`)
  const buf = readFileSync(join(SRC, name))
  const wb = /\.csv$/i.test(name) ? XLSX.read(buf.toString("utf8"), { type: "string", raw: true }) : XLSX.read(buf, { type: "buffer", cellNF: true })
  grids[kind] = gridFromWorkbook(wb, name)
}

function runImport(kind) {
  const now = new Date()
  const plan = central.planImport(db, kind, grids[kind], pharmacy.id, now)
  if (plan.fatal) throw new Error(`${grids[kind].fileName ?? kind}: ${plan.fatal}`)
  db = central.applyImport(db, plan, { userId: importer.id, now }).db
  const s = plan.summary
  console.log(`${kind.padEnd(6)} ${plan.fileName}: ${s.total} rows · new ${s.new} · update ${s.update} · same ${s.same} · skipped ${s.error} · warnings ${s.warning}`)
  for (const r of plan.reasons) console.log(`         ${r.level === "error" ? "skip" : "warn"} ${r.count} × ${r.message}`)
}

// day 0, 09:00: the drug list, then the price list
clock.set(T0 + 9 * 3600000)
runImport("drugs")
clock.set(T0 + 9 * 3600000 + 10 * 60000)
runImport("prices")

// the quantities on the stock report decide which drugs the branches use
const stockPlan = central.planImport(db, "stock", grids.stock, pharmacy.id, new Date())
const reportQty = new Map(stockPlan.payload.items.map((i) => [i.drugId, i.qty]))

db = simulate({
  db,
  actions,
  selectors,
  central,
  clock,
  rng,
  T0,
  DAYS,
  pharmacyId: pharmacy.id,
  reportQty,
  importStock: (current) => {
    db = current
    runImport("stock")
    return db
  },
})

// ---------- summary ----------
const count = (arr, f) => arr.reduce((m, x) => ((m[f(x)] = (m[f(x)] ?? 0) + 1), m), {})
console.log("requisitions", count(db.requisitions, (r) => r.status))
console.log("transactions", count(db.transactions, (t) => t.type))
console.log(`stock updates ${db.stockUpdates.length} · notifications ${db.notifications.length} · lots ${db.lots.length} · branch prices ${db.branchPrices.length}`)

writeJson("roles.json", roles)
writeJson("users.json", db.users)
writeJson("branches.json", db.branches)
writeJson("drugs.json", db.drugs)
writeJson("prices.json", db.prices)
writeJson("branch-prices.json", db.branchPrices)
writeJson("import-logs.json", db.importLogs)
writeJson("branch-items.json", db.branchItems)
writeJson("lots.json", db.lots)
writeJson("transactions.json", db.transactions)
writeJson("requisitions.json", db.requisitions)
writeJson("stock-updates.json", db.stockUpdates)
writeJson("notifications.json", db.notifications)
writeJson("meta.json", {
  ...meta,
  version: VERSION,
  baseDate: meta.baseDate,
  generatedBy: "scripts/seed-from-drug-data.mjs",
  note: "รายการยา ราคา และ stock จากไฟล์ใน drug-data; ความเคลื่อนไหว 6 สัปดาห์ของ รพ.นครธารา (รับยา เปิดสาขา จ่ายยา นับสต็อก ใบเบิก ราคา) จำลองผ่าน lib/actions.ts; ข้อมูลองค์กร (ร้าน สาขา ผู้ใช้) เป็นข้อมูลสมมติ",
  counters: db.counters,
})
console.log(`seed written to ${OUT}`)
