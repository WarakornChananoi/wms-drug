"use client"

import { useEffect } from "react"
import { useSearchParams } from "next/navigation"
import { useSession } from "@/lib/store"
import { useCurrent } from "./use-current"

/** When a link carries `?branch=<id>`, switch the active branch (if the user may see it). */
export function useBranchParam() {
  const params = useSearchParams()
  const { branches, branch } = useCurrent()
  const setBranch = useSession((s) => s.setBranch)
  const wanted = params.get("branch")
  useEffect(() => {
    if (wanted && wanted !== branch?.id && branches.some((b) => b.id === wanted)) setBranch(wanted)
  }, [wanted, branch?.id, branches, setBranch])
}
