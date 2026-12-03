"use client"

import { useMemo } from "react"
import { computeAlerts } from "@/lib/selectors"
import { useDatabase } from "@/lib/store"
import { useCurrent } from "./use-current"

/** computed stock/workflow alerts for the active branch */
export function useAlerts() {
  const db = useDatabase()
  const { branch } = useCurrent()
  return useMemo(
    () => (branch ? computeAlerts(db, [branch.id]) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [db.lots, db.branchItems, db.requisitions, db.branches, db.settings, db.drugs, branch?.id]
  )
}

/** event notifications for the active branch */
export function useNotifications() {
  const db = useDatabase()
  const { branch, user } = useCurrent()
  return useMemo(() => {
    const list = db.notifications.filter((n) => n.branchId === branch?.id)
    const unread = list.filter((n) => !n.readBy.includes(user.id))
    return { list, unread }
  }, [db.notifications, branch?.id, user.id])
}
