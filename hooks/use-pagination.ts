"use client"

import { useState } from "react"

export const PAGE_SIZE_OPTIONS = [10, 20, 50, 100] as const

export type Pagination<T> = {
  /** rows of the current page */
  rows: T[]
  page: number
  pageCount: number
  pageSize: number
  total: number
  /** 0-based index of the first row on this page */
  start: number
  setPage: (page: number) => void
  setPageSize: (size: number) => void
  /** jump to the page that contains the last row (e.g. after appending a line) */
  goLast: () => void
}

/**
 * Client-side pagination.
 * `resetKey` — when it changes (filters/search/tab), the table goes back to page 1.
 */
export function usePagination<T>(items: readonly T[], { pageSize: initialSize = 10, resetKey = "" }: { pageSize?: number; resetKey?: string } = {}): Pagination<T> {
  const [pageSize, setSize] = useState(initialSize)
  const [state, setState] = useState({ key: resetKey, page: 1 })

  const total = items.length
  const pageCount = Math.max(1, Math.ceil(total / pageSize))
  const requested = state.key === resetKey ? state.page : 1
  const page = Math.min(Math.max(1, requested), pageCount)
  const start = (page - 1) * pageSize

  const setPage = (p: number) => setState({ key: resetKey, page: Math.min(Math.max(1, Math.round(p)), pageCount) })
  const setPageSize = (size: number) => {
    setSize(size)
    setState({ key: resetKey, page: 1 })
  }
  // page count may grow by one when a row was just appended in the same event, so use +1 headroom
  const goLast = () => setState({ key: resetKey, page: Math.max(1, Math.ceil((total + 1) / pageSize)) })

  return { rows: items.slice(start, start + pageSize), page, pageCount, pageSize, total, start, setPage, setPageSize, goLast }
}
