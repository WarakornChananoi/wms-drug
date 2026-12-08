"use client"

import { useMemo } from "react"
import { useRouter } from "next/navigation"
import { Check, Globe, LogOut, Repeat } from "lucide-react"
import { toast } from "sonner"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useCurrent } from "@/hooks/use-current"
import { touchLogin } from "@/lib/actions"
import { useDatabase, useDB, useSession } from "@/lib/store"
import type { Role, User } from "@/lib/types"
import { cn } from "@/lib/utils"
import { UserAvatar } from "./bits"

/** Super Admin → Admin → เภสัชกร */
const SCOPE_ORDER: Record<Role["scope"], number> = { system: 0, pharmacy: 1, branch: 2 }

/** role name as a colored badge, in the role's own color */
function RoleBadge({ role, className }: { role: Role | undefined; className?: string }) {
  if (!role) return null
  return (
    <span
      className={cn("inline-flex h-5 shrink-0 items-center rounded-md px-1.5 text-[11px] font-semibold whitespace-nowrap", className)}
      style={{ color: role.color, background: `${role.color}14`, boxShadow: `inset 0 0 0 1px ${role.color}40` }}
    >
      {role.name}
    </span>
  )
}

export function UserMenu() {
  const db = useDatabase()
  const { user, role } = useCurrent()
  const setUser = useSession((s) => s.setUser)
  const logout = useSession((s) => s.logout)
  const commit = useDB((s) => s.commit)
  const router = useRouter()

  // users grouped by pharmacy (system-wide users first), each group ordered by role then branch
  const groups = useMemo(() => {
    const roles = new Map(db.roles.map((r) => [r.id, r]))
    const branches = new Map(db.branches.map((b) => [b.id, b]))
    const rank = (u: User) => SCOPE_ORDER[roles.get(u.roleId)?.scope ?? "branch"]
    const sort = (list: User[]) =>
      list.sort(
        (a, b) =>
          rank(a) - rank(b) ||
          (branches.get(a.branchId ?? "")?.code ?? "").localeCompare(branches.get(b.branchId ?? "")?.code ?? "") ||
          a.name.localeCompare(b.name, "th")
      )
    const active = db.users.filter((u) => u.active)
    const out: { key: string; label: string; short: string; color: string | null; users: User[] }[] = []
    const system = active.filter((u) => !u.pharmacyId)
    if (system.length) out.push({ key: "system", label: "ทั้งระบบ", short: "ทั้งระบบ", color: null, users: sort(system) })
    for (const p of db.pharmacies) {
      const list = active.filter((u) => u.pharmacyId === p.id)
      if (list.length) out.push({ key: p.id, label: p.name, short: p.shortName, color: p.color, users: sort(list) })
    }
    return { list: out, roles, branches }
  }, [db.users, db.roles, db.branches, db.pharmacies])

  const switchTo = (u: User) => {
    setUser(u.id)
    commit((d) => touchLogin(d, u.id))
    toast.success(`เข้าสู่ระบบเป็น ${u.name}`, { description: groups.roles.get(u.roleId)?.name })
    router.push("/dashboard")
  }

  const row = (u: User) => {
    const r = groups.roles.get(u.roleId)
    const me = u.id === user.id
    const where = u.branchId ? groups.branches.get(u.branchId)?.shortName : u.pharmacyId ? "ทุกสาขา" : "ทุกร้านยา"
    return (
      <DropdownMenuItem key={u.id} disabled={me} onSelect={() => switchTo(u)} className={cn("gap-2.5 py-1.5", me && "bg-primary/5 opacity-100")}>
        <UserAvatar user={u} className="size-7" />
        <div className="min-w-0 flex-1 leading-tight">
          <div className="truncate text-[13px]">{u.name}</div>
          <div className="truncate text-[11px] text-muted-foreground">{where}</div>
        </div>
        {me ? <Check className="size-4 text-primary" /> : <RoleBadge role={r} />}
      </DropdownMenuItem>
    )
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button className="flex h-11 items-center gap-2 rounded-2xl bg-white/85 py-1.5 pr-3 pl-1.5 ring-1 ring-slate-900/5 transition hover:bg-white">
          <UserAvatar user={user} />
          <div className="hidden text-left leading-tight md:block">
            <div className="max-w-[150px] truncate text-[13px] font-medium">{user.name}</div>
            <RoleBadge role={role} className="mt-0.5 h-4 px-1 text-[10px]" />
          </div>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72">
        <DropdownMenuLabel className="flex items-center gap-2.5 py-2">
          <UserAvatar user={user} className="size-10" />
          <div className="min-w-0 leading-tight">
            <div className="truncate text-sm font-semibold text-foreground">{user.name}</div>
            <div className="truncate text-xs font-normal text-muted-foreground">{user.email}</div>
            <div className="mt-1 flex min-w-0 items-center gap-1.5">
              <RoleBadge role={role} />
              <span className="truncate text-[11px] font-normal text-muted-foreground">
                {user.branchId ? groups.branches.get(user.branchId)?.shortName : user.pharmacyId ? "ทุกสาขาในร้าน" : "ทุกร้านยา"}
              </span>
            </div>
          </div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            <Repeat /> สลับผู้ใช้ (Demo)
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="max-h-[min(75vh,var(--radix-dropdown-menu-content-available-height))] w-80 overflow-auto overflow-x-hidden overscroll-contain p-0">
            {/* jump to a pharmacy: the list is long, so the later ones are below the fold */}
            {groups.list.length > 1 && (
              <div className="sticky top-0 z-20 flex flex-wrap gap-1 border-b bg-popover px-2 py-2">
                {groups.list.map((g) => (
                  <button
                    key={g.key}
                    type="button"
                    onClick={() => document.getElementById(`switch-${g.key}`)?.scrollIntoView({ block: "start", behavior: "smooth" })}
                    className="inline-flex h-6 items-center gap-1.5 rounded-full bg-muted px-2 text-[11px] font-medium transition hover:bg-primary/10 hover:text-primary"
                  >
                    {g.color ? <span className="size-2 rounded-full" style={{ background: g.color }} /> : <Globe className="size-3" />}
                    {g.key === "system" ? "ทั้งระบบ" : g.short}
                    <span className="text-muted-foreground">{g.users.length}</span>
                  </button>
                ))}
              </div>
            )}
            {groups.list.map((g, i) => (
              <DropdownMenuGroup key={g.key} id={`switch-${g.key}`} className="scroll-mt-11">
                {i > 0 && <DropdownMenuSeparator className="my-0" />}
                <DropdownMenuLabel className={cn("sticky z-10 flex items-center gap-2 bg-popover/95 px-3 py-2 text-xs font-semibold text-foreground backdrop-blur", groups.list.length > 1 ? "top-10" : "top-0")}>
                  {g.color ? <span className="size-2.5 shrink-0 rounded-full" style={{ background: g.color }} /> : <Globe className="size-3.5 text-muted-foreground" />}
                  <span className="truncate">{g.label}</span>
                  <span className="ml-auto font-normal text-muted-foreground">{g.users.length} คน</span>
                </DropdownMenuLabel>
                <div className="p-1 pt-0">{g.users.map(row)}</div>
              </DropdownMenuGroup>
            ))}
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          variant="destructive"
          onSelect={() => {
            logout()
            router.replace("/login")
          }}
        >
          <LogOut /> ออกจากระบบ
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
