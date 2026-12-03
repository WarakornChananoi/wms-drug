"use client"

import { useRouter } from "next/navigation"
import { LogOut, Repeat, UserRound } from "lucide-react"
import { toast } from "sonner"
import {
  DropdownMenu,
  DropdownMenuContent,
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
import { UserAvatar } from "./bits"

export function UserMenu() {
  const db = useDatabase()
  const { user, role } = useCurrent()
  const setUser = useSession((s) => s.setUser)
  const logout = useSession((s) => s.logout)
  const commit = useDB((s) => s.commit)
  const router = useRouter()

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button className="flex h-11 items-center gap-2 rounded-2xl bg-white/85 py-1.5 pr-3 pl-1.5 ring-1 ring-slate-900/5 transition hover:bg-white">
          <UserAvatar user={user} />
          <div className="hidden text-left leading-tight md:block">
            <div className="max-w-[150px] truncate text-[13px] font-medium">{user.name}</div>
            <div className="max-w-[150px] truncate text-[11px] text-muted-foreground">{role.name}</div>
          </div>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel className="flex items-center gap-2.5 py-2">
          <UserAvatar user={user} className="size-10" />
          <div className="min-w-0 leading-tight">
            <div className="truncate text-sm font-semibold text-foreground">{user.name}</div>
            <div className="truncate text-xs font-normal text-muted-foreground">{user.title}</div>
            <div className="truncate text-xs font-normal text-muted-foreground">{user.email}</div>
          </div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            <Repeat /> สลับผู้ใช้ (Demo)
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="max-h-96 w-72">
            {db.users
              .filter((u) => u.active)
              .map((u) => {
                const r = db.roles.find((x) => x.id === u.roleId)
                return (
                  <DropdownMenuItem
                    key={u.id}
                    disabled={u.id === user.id}
                    onSelect={() => {
                      setUser(u.id)
                      commit((d) => touchLogin(d, u.id))
                      toast.success(`เข้าสู่ระบบเป็น ${u.name}`, { description: r?.name })
                      router.push("/dashboard")
                    }}
                  >
                    <UserAvatar user={u} className="size-7" />
                    <div className="min-w-0 leading-tight">
                      <div className="truncate text-[13px]">{u.name}</div>
                      <div className="truncate text-[11px] text-muted-foreground">{r?.name}</div>
                    </div>
                  </DropdownMenuItem>
                )
              })}
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuItem disabled>
          <UserRound /> บทบาท: {role.name}
        </DropdownMenuItem>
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
