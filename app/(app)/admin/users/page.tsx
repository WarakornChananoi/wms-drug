"use client"

import { useMemo, useState } from "react"
import { Check, Eye, EyeOff, MoreHorizontal, Pencil, Plus, Search, Trash2, UserPlus, Users } from "lucide-react"
import { toast } from "sonner"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { TablePagination } from "@/components/app/table-pagination"
import { SortableHead } from "@/components/app/sortable-head"
import { usePagination } from "@/hooks/use-pagination"
import { useSort } from "@/hooks/use-sort"
import { EmptyState, Forbidden, PageHeader, Pill, UserAvatar } from "@/components/app/bits"
import { useCurrent } from "@/hooks/use-current"
import { deleteUser, uid, upsertUser } from "@/lib/actions"
import { ROLE_SCOPE } from "@/lib/constants"
import { timeAgo } from "@/lib/format"
import { branchMap } from "@/lib/selectors"
import { useDatabase, useDB } from "@/lib/store"
import type { User } from "@/lib/types"
import { cn } from "@/lib/utils"

const AVATAR_COLORS = ["#3b5de0", "#8b5cf6", "#0ea5e9", "#14b8a6", "#22c55e", "#f59e0b", "#f97316", "#ec4899", "#64748b"]

export default function UsersPage() {
  const { can } = useCurrent()
  if (!can("user.manage")) return <Forbidden />
  return <UsersAdmin />
}

function UsersAdmin() {
  const db = useDatabase()
  const commit = useDB((s) => s.commit)
  const { isSystem, pharmacy, user: me } = useCurrent()
  const [q, setQ] = useState("")
  const [role, setRole] = useState("all")
  const [br, setBr] = useState("all")
  const [editing, setEditing] = useState<User | null | undefined>(undefined)
  const [deleting, setDeleting] = useState<User | null>(null)
  const bm = branchMap(db.branches)
  const roles = new Map(db.roles.map((r) => [r.id, r]))

  const scoped = useMemo(
    () => db.users.filter((u) => (isSystem ? u.pharmacyId === pharmacy?.id || u.pharmacyId === null : u.pharmacyId === pharmacy?.id)),
    [db.users, isSystem, pharmacy?.id]
  )
  const branches = db.branches.filter((b) => b.pharmacyId === pharmacy?.id)
  const list = scoped
    .filter((u) => {
      if (role !== "all" && u.roleId !== role) return false
      if (br !== "all" && (br === "none" ? u.branchId !== null : u.branchId !== br)) return false
      const s = q.trim().toLowerCase()
      return !s || `${u.name} ${u.email} ${u.title}`.toLowerCase().includes(s)
    })
    .sort((a, b) => (roles.get(a.roleId)?.scope ?? "").localeCompare(roles.get(b.roleId)?.scope ?? "") * -1 || a.name.localeCompare(b.name))
  const sort = useSort(list, {
    name: (u) => u.name,
    role: (u) => roles.get(u.roleId)?.name,
    branch: (u) => (u.branchId ? bm.get(u.branchId)?.shortName : "ทุกสาขา"),
    login: (u) => (u.lastLoginAt ? new Date(u.lastLoginAt) : 0),
    active: (u) => u.active,
  })
  const pg = usePagination(sort.rows, { resetKey: `${q}|${role}|${br}|${sort.id}` })

  return (
    <div className="space-y-5">
      <PageHeader
        title="ผู้ใช้งาน"
        description={`ผู้ใช้ของ${pharmacy?.name ?? ""} · กำหนดบทบาทและสาขาที่เข้าถึงได้`}
        actions={
          <Button className="h-9" onClick={() => setEditing(null)}>
            <UserPlus /> เพิ่มผู้ใช้
          </Button>
        }
      />

      <div className="panel overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b p-2.5">
          <div className="relative min-w-[220px] flex-1">
            <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหาชื่อ อีเมล ตำแหน่ง…" className="h-9 border-none bg-muted/60 pl-9 shadow-none" />
          </div>
          <Select value={role} onValueChange={setRole}>
            <SelectTrigger className="h-9 w-[190px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">ทุกบทบาท</SelectItem>
              {db.roles.map((r) => (
                <SelectItem key={r.id} value={r.id}>
                  {r.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={br} onValueChange={setBr}>
            <SelectTrigger className="h-9 w-[180px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">ทุกสาขา</SelectItem>
              <SelectItem value="none">ไม่จำกัดสาขา</SelectItem>
              {branches.map((b) => (
                <SelectItem key={b.id} value={b.id}>
                  {b.shortName}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {list.length === 0 ? (
          <EmptyState icon={Users} title="ไม่พบผู้ใช้" />
        ) : (
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40 text-xs">
                <SortableHead sort={sort} k="name" className="pl-4">ผู้ใช้</SortableHead>
                <SortableHead sort={sort} k="role">บทบาท</SortableHead>
                <SortableHead sort={sort} k="branch">สาขา</SortableHead>
                <SortableHead sort={sort} k="login">เข้าใช้ล่าสุด</SortableHead>
                <SortableHead sort={sort} k="active">สถานะ</SortableHead>
                <TableHead className="w-12 pr-4" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {pg.rows.map((u) => {
                const r = roles.get(u.roleId)
                return (
                  <TableRow key={u.id} className={cn(!u.active && "opacity-60")}>
                    <TableCell className="pl-4">
                      <div className="flex items-center gap-3">
                        <UserAvatar user={u} className="size-9" />
                        <div className="min-w-0 leading-tight">
                          <div className="flex items-center gap-2 font-medium">
                            {u.name}
                            {u.id === me.id && <span className="rounded bg-primary/10 px-1.5 text-[10px] text-primary">คุณ</span>}
                          </div>
                          <div className="truncate text-xs text-muted-foreground">
                            {u.email} · {u.title}
                          </div>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                      {r ? (
                        <Pill className="bg-white ring-slate-200">
                          <span className="size-2 rounded-full" style={{ background: r.color }} />
                          {r.name}
                        </Pill>
                      ) : (
                        "-"
                      )}
                      {r && <div className="mt-0.5 text-[11px] text-muted-foreground">{ROLE_SCOPE[r.scope]}</div>}
                    </TableCell>
                    <TableCell className="text-sm">
                      {u.branchId ? bm.get(u.branchId)?.shortName : <span className="text-muted-foreground">ทุกสาขา</span>}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">{u.lastLoginAt ? timeAgo(u.lastLoginAt) : "ยังไม่เคย"}</TableCell>
                    <TableCell>
                      <Switch
                        checked={u.active}
                        disabled={u.id === me.id}
                        onCheckedChange={(v) => {
                          commit((d) => upsertUser(d, { ...u, active: v }))
                          toast.success(v ? `เปิดใช้งาน ${u.name}` : `ระงับการใช้งาน ${u.name}`)
                        }}
                        aria-label={`สถานะ ${u.name}`}
                      />
                    </TableCell>
                    <TableCell className="pr-4">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" className="size-8" aria-label={`ตัวเลือก ${u.name}`}>
                            <MoreHorizontal />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-40">
                          <DropdownMenuItem onSelect={() => setEditing(u)}>
                            <Pencil /> แก้ไข
                          </DropdownMenuItem>
                          {u.id !== me.id && (
                            <>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem variant="destructive" onSelect={() => setDeleting(u)}>
                                <Trash2 /> ลบผู้ใช้
                              </DropdownMenuItem>
                            </>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        )}
        <TablePagination pagination={pg} unit="คน" />
      </div>

      {editing !== undefined && <UserDialog key={editing?.id ?? "new"} user={editing} onClose={() => setEditing(undefined)} />}

      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>ลบผู้ใช้ {deleting?.name}?</AlertDialogTitle>
            <AlertDialogDescription>ผู้ใช้นี้จะไม่สามารถเข้าสู่ระบบได้อีก ประวัติการทำรายการยังคงอยู่ (แนะนำให้ระงับการใช้งานแทนหากอาจกลับมาใช้)</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>ยกเลิก</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                if (!deleting) return
                commit((d) => deleteUser(d, deleting.id))
                toast.success(`ลบ ${deleting.name} แล้ว`)
                setDeleting(null)
              }}
            >
              ลบผู้ใช้
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

function UserDialog({ user, onClose }: { user: User | null; onClose: () => void }) {
  const db = useDatabase()
  const commit = useDB((s) => s.commit)
  const { isSystem, pharmacy, user: me } = useCurrent()
  const roles = db.roles.filter((r) => isSystem || r.scope !== "system")
  const branches = db.branches.filter((b) => b.pharmacyId === pharmacy?.id && b.active)
  const [d, setD] = useState<User>(
    () =>
      user ?? {
        id: uid("usr"),
        name: "",
        email: "",
        password: "demo1234",
        title: "",
        roleId: roles.find((r) => r.scope === "branch")?.id ?? roles[0].id,
        pharmacyId: pharmacy?.id ?? null,
        branchId: branches.find((b) => b.type === "sub")?.id ?? null,
        phone: "",
        avatarColor: AVATAR_COLORS[db.users.length % AVATAR_COLORS.length],
        active: true,
        createdAt: new Date().toISOString(),
        lastLoginAt: null,
      }
  )
  const [show, setShow] = useState(false)
  const role = db.roles.find((r) => r.id === d.roleId)
  const set = <K extends keyof User>(k: K, v: User[K]) => setD((x) => ({ ...x, [k]: v }))
  const emailDup = db.users.some((u) => u.id !== d.id && u.email.toLowerCase() === d.email.trim().toLowerCase())
  const needsBranch = role?.scope === "branch"
  const valid = d.name.trim() && /\S+@\S+\.\S+/.test(d.email) && !emailDup && d.password.length >= 6 && (!needsBranch || d.branchId)
  const selfDemote = user?.id === me.id && role && !role.permissions.includes("user.manage")

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-xl md:max-w-4xl">
        <DialogHeader>
          <DialogTitle>{user ? `แก้ไข ${user.name}` : "เพิ่มผู้ใช้"}</DialogTitle>
          <DialogDescription>บทบาทกำหนดสิทธิ์การใช้งาน · ผู้ใช้ระดับสาขาจะเห็นเฉพาะสาขาที่กำหนด</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3">
          <div className="flex items-center gap-3 sm:col-span-2 md:col-span-3">
            <UserAvatar user={{ name: d.name || "?", avatarColor: d.avatarColor }} className="size-12 text-base" />
            <div className="flex flex-wrap gap-1.5">
              {AVATAR_COLORS.map((c) => (
                <button key={c} type="button" aria-label={c} onClick={() => set("avatarColor", c)} className={cn("grid size-6 place-items-center rounded-full ring-2 ring-offset-1", d.avatarColor === c ? "ring-foreground/50" : "ring-transparent")} style={{ background: c }}>
                  {d.avatarColor === c && <Check className="size-3 text-white" />}
                </button>
              ))}
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="u-name">ชื่อ-นามสกุล *</Label>
            <Input id="u-name" value={d.name} onChange={(e) => set("name", e.target.value)} placeholder="เช่น ภญ.สมใจ ใจดี" />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="u-title">ตำแหน่ง</Label>
            <Input id="u-title" value={d.title} onChange={(e) => set("title", e.target.value)} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="u-email">อีเมล (ใช้เข้าสู่ระบบ) *</Label>
            <Input id="u-email" type="email" value={d.email} onChange={(e) => set("email", e.target.value)} />
            {emailDup && <span className="text-xs text-rose-600">อีเมลนี้ถูกใช้แล้ว</span>}
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="u-pass">รหัสผ่าน *</Label>
            <div className="relative">
              <Input id="u-pass" type={show ? "text" : "password"} value={d.password} onChange={(e) => set("password", e.target.value)} className="pr-9" />
              <button type="button" onClick={() => setShow((s) => !s)} className="absolute top-1/2 right-2.5 -translate-y-1/2 text-muted-foreground" aria-label="แสดงรหัสผ่าน">
                {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </div>
            {d.password.length < 6 && <span className="text-xs text-rose-600">อย่างน้อย 6 ตัวอักษร</span>}
          </div>
          <div className="grid gap-1.5">
            <Label>บทบาท *</Label>
            <Select
              value={d.roleId}
              onValueChange={(v) => {
                const r = db.roles.find((x) => x.id === v)
                setD((x) => ({
                  ...x,
                  roleId: v,
                  pharmacyId: r?.scope === "system" ? null : pharmacy?.id ?? null,
                  branchId: r?.scope === "branch" ? x.branchId ?? branches[0]?.id ?? null : null,
                }))
              }}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {roles.map((r) => (
                  <SelectItem key={r.id} value={r.id}>
                    <span className="size-2 rounded-full" style={{ background: r.color }} />
                    {r.name} <span className="text-muted-foreground">· {ROLE_SCOPE[r.scope]}</span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5">
            <Label>สาขาที่สังกัด {needsBranch && "*"}</Label>
            <Select value={d.branchId ?? "none"} onValueChange={(v) => set("branchId", v === "none" ? null : v)} disabled={!needsBranch}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {!needsBranch && <SelectItem value="none">ทุกสาขา (ตามบทบาท)</SelectItem>}
                {branches.map((b) => (
                  <SelectItem key={b.id} value={b.id}>
                    {b.name} {b.type === "main" && "(คลังหลัก)"}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="u-phone">โทรศัพท์</Label>
            <Input id="u-phone" value={d.phone} onChange={(e) => set("phone", e.target.value)} />
          </div>
          <label className="flex items-center gap-2 self-end pb-2 text-sm">
            <Switch checked={d.active} onCheckedChange={(v) => set("active", v)} disabled={user?.id === me.id} /> เปิดใช้งาน
          </label>
          {role && (
            <div className="rounded-xl bg-muted/50 p-3 text-xs text-muted-foreground sm:col-span-2 md:col-span-3">
              <b className="text-foreground">{role.name}</b>: {role.description} · สิทธิ์ {role.permissions.length} รายการ
            </div>
          )}
          {selfDemote && <p className="text-xs text-rose-600 sm:col-span-2 md:col-span-3">ไม่สามารถเปลี่ยนบทบาทตัวเองเป็นบทบาทที่ไม่มีสิทธิ์จัดการผู้ใช้</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            ยกเลิก
          </Button>
          <Button
            disabled={!valid || !!selfDemote}
            onClick={() => {
              commit((db2) => upsertUser(db2, { ...d, name: d.name.trim(), email: d.email.trim().toLowerCase() }))
              toast.success(user ? "บันทึกข้อมูลผู้ใช้แล้ว" : `เพิ่ม ${d.name} แล้ว`, { description: user ? undefined : `เข้าสู่ระบบด้วย ${d.email.trim().toLowerCase()}` })
              onClose()
            }}
          >
            {user ? "บันทึก" : <><Plus /> เพิ่มผู้ใช้</>}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
