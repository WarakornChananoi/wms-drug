"use client"

import { useState } from "react"

export type SortDir = "asc" | "desc"

/** a column's sort value — null/undefined/""/NaN always sort to the bottom */
export type SortValue = string | number | boolean | Date | null | undefined

export type Sorter<T, K extends string = string> = {
  /** items in sorted order (the original array when no column is active) */
  rows: T[]
  key: K | null
  dir: SortDir
  /** click handler for a header: asc → desc → off */
  toggle: (key: K) => void
  /** back to the original order */
  clear: () => void
  /** changes whenever the order changes — append it to a pagination resetKey */
  id: string
}

const collator = new Intl.Collator(["th", "en"], { numeric: true, sensitivity: "base" })

function isEmpty(v: SortValue) {
  return v === null || v === undefined || v === "" || (typeof v === "number" && Number.isNaN(v))
}

export function compareValues(a: SortValue, b: SortValue): number {
  const ea = isEmpty(a)
  const eb = isEmpty(b)
  if (ea || eb) return ea === eb ? 0 : ea ? 1 : -1
  if (a instanceof Date || b instanceof Date) return +(a as Date) - +(b as Date)
  if (typeof a === "number" && typeof b === "number") return a - b
  if (typeof a === "boolean" && typeof b === "boolean") return Number(a) - Number(b)
  return collator.compare(String(a), String(b))
}

function sortBy<T>(items: readonly T[], get: (row: T) => SortValue, dir: SortDir): T[] {
  const sign = dir === "asc" ? 1 : -1
  return items
    .map((row, i) => ({ row, i, v: get(row) }))
    .sort((x, y) => {
      const ex = isEmpty(x.v)
      const ey = isEmpty(y.v)
      if (ex || ey) return ex === ey ? x.i - y.i : ex ? 1 : -1
      return compareValues(x.v, y.v) * sign || x.i - y.i
    })
    .map((x) => x.row)
}

type State<K> = { key: K | null; dir: SortDir; order: Map<string, number> | null }

/**
 * Client-side column sorting for tables.
 * `columns` maps a column key to the value to sort that column by.
 * Empty values stay at the bottom in both directions; ties keep the original order.
 *
 * `freezeKey` — for tables whose cells are edited in place: the order is taken when a header is
 * clicked (and again when new rows appear), so a row doesn't jump away while its value is typed.
 */
export function useSort<T, K extends string>(
  items: readonly T[],
  columns: Record<K, (row: T) => SortValue>,
  { initial, freezeKey }: { initial?: { key: K; dir?: SortDir }; freezeKey?: (row: T) => string } = {}
): Sorter<T, K> {
  const live = (key: K | null, dir: SortDir) => {
    const get = key ? columns[key] : undefined
    return get ? sortBy(items, get, dir) : (items as T[])
  }
  const snapshot = (sorted: readonly T[]) => (freezeKey ? new Map(sorted.map((r, i) => [freezeKey(r), i])) : null)

  const [state, setState] = useState<State<K>>(() => {
    const key = initial?.key ?? null
    const dir = initial?.dir ?? "asc"
    return { key, dir, order: key ? snapshot(live(key, dir)) : null }
  })

  const set = (key: K | null, dir: SortDir) => setState({ key, dir, order: key ? snapshot(live(key, dir)) : null })
  const toggle = (key: K) => (state.key !== key ? set(key, "asc") : state.dir === "asc" ? set(key, "desc") : set(null, "asc"))
  const clear = () => set(null, "asc")

  let rows: T[]
  const order = state.order
  if (!state.key || !columns[state.key]) rows = items as T[]
  else if (freezeKey && order) {
    if (items.every((r) => order.has(freezeKey(r)))) {
      rows = [...items].sort((a, b) => order.get(freezeKey(a))! - order.get(freezeKey(b))!)
    } else {
      // rows were added since the order was taken: sort again with the current values
      rows = live(state.key, state.dir)
      setState({ ...state, order: snapshot(rows) })
    }
  } else rows = live(state.key, state.dir)

  return { rows, key: state.key, dir: state.dir, toggle, clear, id: state.key ? `${state.key}:${state.dir}` : "" }
}
