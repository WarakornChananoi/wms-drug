"use client"

import { useMemo } from "react"
import { useDatabase, useSession } from "@/lib/store"
import type { Branch, Permission, Pharmacy, Role, User } from "@/lib/types"

export interface CurrentContext {
  user: User
  role: Role
  /** pharmacies the user may see (super admin: all) */
  pharmacies: Pharmacy[]
  pharmacy: Pharmacy | null
  /** branches the user may switch between */
  branches: Branch[]
  branch: Branch | null
  isMain: boolean
  isSub: boolean
  /** user is not locked to a single branch */
  multiBranch: boolean
  isSystem: boolean
  can: (p: Permission) => boolean
}

export function useCurrentOptional(): CurrentContext | null {
  const db = useDatabase()
  const { userId, pharmacyId, branchId } = useSession()

  return useMemo(() => {
    const user = db.users.find((u) => u.id === userId && u.active)
    if (!user) return null
    const role = db.roles.find((r) => r.id === user.roleId)
    if (!role) return null
    const isSystem = role.scope === "system"
    const pharmacies = isSystem
      ? db.pharmacies.filter((p) => p.active)
      : db.pharmacies.filter((p) => p.id === user.pharmacyId)
    const pharmacy =
      pharmacies.find((p) => p.id === pharmacyId) ??
      pharmacies.find((p) => p.id === user.pharmacyId) ??
      pharmacies[0] ??
      null
    const all = db.branches
      .filter((b) => b.pharmacyId === pharmacy?.id && b.active)
      .sort((a, b) => (a.type === b.type ? a.code.localeCompare(b.code) : a.type === "main" ? -1 : 1))
    const branches = user.branchId && !isSystem ? all.filter((b) => b.id === user.branchId) : all
    const branch =
      branches.find((b) => b.id === branchId) ??
      branches.find((b) => b.type === "main") ??
      branches[0] ??
      null
    const perms = new Set(role.permissions)
    return {
      user,
      role,
      pharmacies,
      pharmacy,
      branches,
      branch,
      isMain: branch?.type === "main",
      isSub: branch?.type === "sub",
      multiBranch: branches.length > 1,
      isSystem,
      can: (p: Permission) => perms.has(p),
    }
  }, [db.users, db.roles, db.pharmacies, db.branches, userId, pharmacyId, branchId])
}

export function useCurrent(): CurrentContext {
  const ctx = useCurrentOptional()
  if (!ctx) throw new Error("Not signed in")
  return ctx
}
