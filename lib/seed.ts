import type { Database } from "./types"

export const DB_VERSION = 9

const ISO_DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

function shiftValue<T>(value: T, deltaMs: number): T {
  if (typeof value === "string") {
    if (ISO_DATETIME.test(value)) {
      return new Date(new Date(value).getTime() + deltaMs).toISOString() as T
    }
    if (ISO_DATE.test(value)) {
      const d = new Date(`${value}T00:00:00Z`)
      return new Date(d.getTime() + deltaMs).toISOString().slice(0, 10) as T
    }
    return value
  }
  if (Array.isArray(value)) return value.map((v) => shiftValue(v, deltaMs)) as T
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value)) out[k] = shiftValue(v, deltaMs)
    return out as T
  }
  return value
}

/**
 * Build a fresh database from the JSON seed files.
 * All dates are shifted so the seed's `baseDate` becomes today,
 * keeping the demo data (expiry, recent activity) always current.
 */
export async function createSeedDatabase(now = new Date()): Promise<Database> {
  // Loaded lazily so the large JSON files are only fetched when seeding.
  const [
    meta,
    pharmacies,
    branches,
    drugs,
    prices,
    branchPrices,
    importLogs,
    branchItems,
    lots,
    transactions,
    requisitions,
    stockUpdates,
    roles,
    users,
    notifications,
  ] = await Promise.all([
    import("@/data/seed/meta.json").then((m) => m.default),
    import("@/data/seed/pharmacies.json").then((m) => m.default),
    import("@/data/seed/branches.json").then((m) => m.default),
    import("@/data/seed/drugs.json").then((m) => m.default),
    import("@/data/seed/prices.json").then((m) => m.default),
    import("@/data/seed/branch-prices.json").then((m) => m.default),
    import("@/data/seed/import-logs.json").then((m) => m.default),
    import("@/data/seed/branch-items.json").then((m) => m.default),
    import("@/data/seed/lots.json").then((m) => m.default),
    import("@/data/seed/transactions.json").then((m) => m.default),
    import("@/data/seed/requisitions.json").then((m) => m.default),
    import("@/data/seed/stock-updates.json").then((m) => m.default),
    import("@/data/seed/roles.json").then((m) => m.default),
    import("@/data/seed/users.json").then((m) => m.default),
    import("@/data/seed/notifications.json").then((m) => m.default),
  ])
  const base = new Date(meta.baseDate)
  const startOfToday = new Date(now)
  startOfToday.setHours(0, 0, 0, 0)
  const days = Math.round((startOfToday.getTime() - base.getTime()) / 86400000)
  const delta = days * 86400000

  const raw = {
    version: DB_VERSION,
    seededAt: meta.baseDate,
    pharmacies,
    branches,
    drugs,
    prices: [],
    branchPrices,
    importLogs,
    branchItems,
    lots,
    transactions,
    requisitions,
    stockUpdates,
    roles,
    users,
    notifications,
    settings: meta.settings,
    counters: meta.counters,
  }
  const db = shiftValue(raw, delta) as unknown as Database
  // real price list: its start/end dates are actual dates, never shifted
  db.prices = prices as unknown as Database["prices"]
  // the date printed on the imported stock report is real too
  db.importLogs = db.importLogs.map((l, i) => ({ ...l, reportDate: (importLogs[i] as { reportDate?: string }).reportDate }))
  db.seededAt = now.toISOString()
  return db
}
