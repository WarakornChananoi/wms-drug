/**
 * Sales units ("pack units") of a drug, read from its price list: a unit of measure named like
 * "กล่อง(50)" is a pack of 50 base units (Drug.unit, e.g. แผง). Stock, requisitions and stock
 * updates are always stored in base units; packs are only for display and data entry.
 */
import { currentPrices, isoDay, priceIndex } from "./central"
import type { BranchPrice, Drug, DrugPrice, ID } from "./types"
import { num } from "./format"

export interface PackUnit {
  /** unit of measure as in the price list, e.g. "กล่อง(50)" */
  uom: string
  /** "กล่อง" */
  name: string
  /** base units per pack */
  factor: number
}

const UOM = /^(.+?)\s*\((\d+(?:\.\d+)?)\)\s*$/

export function parseUom(uom: string): PackUnit | null {
  const m = UOM.exec(uom.trim())
  if (!m) return null
  const factor = Number(m[2])
  return factor > 1 ? { uom, name: m[1].trim(), factor } : null
}

const packCache = new WeakMap<DrugPrice[], Map<ID, PackUnit[]>>()

/** drug id → its pack units, smallest first (cached per price list) */
export function packIndex(prices: DrugPrice[]): Map<ID, PackUnit[]> {
  const hit = packCache.get(prices)
  if (hit) return hit
  const out = new Map<ID, PackUnit[]>()
  for (const p of prices) {
    if (!p.uom) continue
    const pack = parseUom(p.uom)
    if (!pack) continue
    const list = out.get(p.drugId) ?? []
    if (!list.some((x) => x.uom === pack.uom)) list.push(pack)
    out.set(p.drugId, list)
  }
  for (const list of out.values()) list.sort((a, b) => a.factor - b.factor)
  packCache.set(prices, out)
  return out
}

/** "3 กล่อง 13 แผง" in the largest pack, or null when the quantity is under one pack */
export function splitQty(qty: number, unit: string, packs: PackUnit[]): string | null {
  const big = packs[packs.length - 1]
  if (!big || qty < big.factor) return null
  const n = Math.floor(qty / big.factor)
  const rest = Math.round(qty - n * big.factor)
  return `${num(n)} ${big.name}${rest ? ` ${num(rest)} ${unit || "หน่วย"}` : ""}`
}

export interface UnitPrice {
  uom: string
  label: string
  price: number
  pack: PackUnit | null
}

/** selling prices in effect per unit (base unit first), from the central price list */
export function unitPrices(prices: DrugPrice[], drug: Pick<Drug, "id" | "unit" | "price">, now = new Date()): UnitPrice[] {
  const rows = priceIndex(prices).get(drug.id) ?? []
  const cur = currentPrices(rows, isoDay(now))
  const out = [...cur.values()].map((p) => ({ uom: p.uom, label: p.uom || drug.unit || "หน่วย", price: p.price, pack: p.uom ? parseUom(p.uom) : null }))
  if (!out.length && drug.price !== null) out.push({ uom: "", label: drug.unit || "หน่วย", price: drug.price, pack: null })
  return out.sort((a, b) => (a.pack?.factor ?? 1) - (b.pack?.factor ?? 1))
}

const branchPriceCache = new WeakMap<BranchPrice[], Map<string, BranchPrice[]>>()

/**
 * Selling prices a sub branch has accepted for a drug, smallest unit first. A central price change
 * shows here only after the branch reviews and accepts it (/prices).
 */
export function branchUnitPrices(branchPrices: BranchPrice[], branchId: ID, drug: Pick<Drug, "id" | "unit">): UnitPrice[] {
  let idx = branchPriceCache.get(branchPrices)
  if (!idx) {
    idx = new Map()
    for (const p of branchPrices) {
      const k = `${p.branchId}|${p.drugId}`
      const arr = idx.get(k)
      if (arr) arr.push(p)
      else idx.set(k, [p])
    }
    branchPriceCache.set(branchPrices, idx)
  }
  return (idx.get(`${branchId}|${drug.id}`) ?? [])
    .map((p) => ({ uom: p.uom, label: p.uom || drug.unit || "หน่วย", price: p.price, pack: p.uom ? parseUom(p.uom) : null }))
    .sort((a, b) => (a.pack?.factor ?? 1) - (b.pack?.factor ?? 1))
}
