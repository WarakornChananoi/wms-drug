"use client"

import { Fragment, useState } from "react"
import { Check, Copy, Lock, Minus, Plus, Save, ShieldCheck, Trash2, Undo2, Users } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { ChoiceCard, ChoiceGrid, Forbidden, PageHeader, Pill } from "@/components/app/bits"
import { useCurrent } from "@/hooks/use-current"
import { deleteRole, uid, upsertRole } from "@/lib/actions"
import { ALL_PERMISSIONS, PERMISSION_GROUPS, ROLE_SCOPE } from "@/lib/constants"
import { useDatabase, useDB } from "@/lib/store"
import type { Permission, Role } from "@/lib/types"
import { cn } from "@/lib/utils"

const ROLE_COLORS = ["#3b5de0", "#8b5cf6", "#0ea5e9", "#14b8a6", "#22c55e", "#f59e0b", "#f97316", "#ec4899", "#64748b"]

export default function RolesPage() {
  const { can } = useCurrent()
  if (!can("role.manage")) return <Forbidden />
  return <Roles />
}

function Roles() {
  const db = useDatabase()
  const commit = useDB((s) => s.commit)
  const { isSystem, role: myRole } = useCurrent()
  const roles = db.roles.filter((r) => isSystem || r.scope !== "system")
  const [selId, setSelId] = useState(roles.find((r) => r.id === "role_branch_ph")?.id ?? roles[0]?.id)
  const sel = roles.find((r) => r.id === selId) ?? roles[0]
  const [draft, setDraft] = useState<Set<Permission>>(() => new Set(sel?.permissions ?? []))
  const [creating, setCreating] = useState<Role | null>(null)
  const locked = sel?.id === "role_super"
  const usersOf = (id: string) => db.users.filter((u) => u.roleId === id).length
  const dirty = sel && (draft.size !== sel.permissions.length || sel.permissions.some((p) => !draft.has(p)))

  const select = (r: Role) => {
    setSelId(r.id)
    setDraft(new Set(r.permissions))
  }
  const toggle = (p: Permission, on: boolean) =>
    setDraft((s) => {
      const n = new Set(s)
      if (on) n.add(p)
      else n.delete(p)
      return n
    })
  const lockoutRisk = sel?.id === myRole.id && !draft.has("role.manage")

  const save = () => {
    if (!sel) return
    const perms = ALL_PERMISSIONS.filter((p) => draft.has(p))
    commit((d) => upsertRole(d, { ...sel, permissions: perms }))
    toast.success(`บันทึกสิทธิ์ของ "${sel.name}" แล้ว`, { description: `มีผลกับผู้ใช้ ${usersOf(sel.id)} คนทันที` })
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="บทบาทและสิทธิ์"
        description="กำหนดว่าแต่ละบทบาททำอะไรได้บ้าง · การเปลี่ยนแปลงมีผลกับผู้ใช้ทุกคนในบทบาทนั้นทันที"
        actions={
          <Button className="h-9" onClick={() => setCreating({ id: uid("role"), name: "", description: "", scope: "branch", permissions: ["dashboard.view", "drug.view", "inventory.view", "alert.view"], builtIn: false, color: ROLE_COLORS[db.roles.length % ROLE_COLORS.length] })}>
            <Plus /> สร้างบทบาท
          </Button>
        }
      />

      <Tabs defaultValue="edit" className="gap-4">
        <TabsList className="group-data-horizontal/tabs:h-11">
          <TabsTrigger value="edit" className="px-4">แก้ไขบทบาท</TabsTrigger>
          <TabsTrigger value="matrix" className="px-4">ตารางเปรียบเทียบสิทธิ์</TabsTrigger>
        </TabsList>

        <TabsContent value="edit">
          <div className="space-y-4">
            {/* roles: one row across the page, so the permission editor gets the full width */}
            <ChoiceGrid label="บทบาท">
              {roles.map((r) => (
                <ChoiceCard
                  key={r.id}
                  icon={r.id === "role_super" ? <Lock /> : <ShieldCheck />}
                  tileStyle={{ background: `linear-gradient(135deg, ${r.color}, ${r.color}bb)` }}
                  title={r.name}
                  description={`${ROLE_SCOPE[r.scope]} · ${r.permissions.length} สิทธิ์ · ${usersOf(r.id)} คน`}
                  badge={!r.builtIn ? "กำหนดเอง" : undefined}
                  active={r.id === sel?.id}
                  onClick={() => select(r)}
                />
              ))}
            </ChoiceGrid>

            {sel && (
              <div className="panel overflow-hidden">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b px-5 py-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="size-3 rounded-full" style={{ background: sel.color }} />
                      <h2 className="text-lg font-semibold">{sel.name}</h2>
                      <Pill className="bg-slate-50 text-slate-600 ring-slate-200">{ROLE_SCOPE[sel.scope]}</Pill>
                      {sel.builtIn && <Pill className="bg-indigo-50 text-indigo-700 ring-indigo-200">ค่าเริ่มต้นระบบ</Pill>}
                    </div>
                    <p className="mt-1 text-sm text-muted-foreground">{sel.description}</p>
                    <div className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                      <Users className="size-3.5" /> ผู้ใช้ในบทบาทนี้ {usersOf(sel.id)} คน
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button variant="outline" size="sm" onClick={() => setCreating({ ...sel, id: uid("role"), name: `${sel.name} (สำเนา)`, builtIn: false, permissions: [...draft] })}>
                      <Copy /> ทำสำเนา
                    </Button>
                    {!sel.builtIn && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                        disabled={usersOf(sel.id) > 0}
                        title={usersOf(sel.id) > 0 ? "ย้ายผู้ใช้ออกจากบทบาทนี้ก่อน" : undefined}
                        onClick={() => {
                          commit((d) => deleteRole(d, sel.id))
                          toast.success(`ลบบทบาท ${sel.name} แล้ว`)
                          const next = roles.find((r) => r.id !== sel.id)
                          if (next) select(next)
                        }}
                      >
                        <Trash2 /> ลบ
                      </Button>
                    )}
                  </div>
                </div>

                {locked && (
                  <div className="flex items-center gap-2 border-b bg-amber-50/70 px-5 py-2.5 text-sm text-amber-800">
                    <Lock className="size-4" /> บทบาทผู้ดูแลระบบมีสิทธิ์ทั้งหมดเสมอ และไม่สามารถแก้ไขได้
                  </div>
                )}

                <div className="grid gap-4 p-5 md:grid-cols-2 2xl:grid-cols-3">
                  {PERMISSION_GROUPS.map((g) => {
                    const on = g.items.filter((i) => draft.has(i.key)).length
                    const all = on === g.items.length
                    return (
                      <div key={g.label} className="rounded-2xl ring-1 ring-border">
                        <div className="flex items-center justify-between border-b px-4 py-2.5">
                          <div className="text-sm font-semibold">{g.label}</div>
                          <button
                            type="button"
                            disabled={locked}
                            onClick={() => g.items.forEach((i) => toggle(i.key, !all))}
                            className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-primary disabled:opacity-50"
                          >
                            <span className={cn("grid size-4 place-items-center rounded border", all ? "border-primary bg-primary text-primary-foreground" : on ? "border-primary text-primary" : "border-input")}>
                              {all ? <Check className="size-3" /> : on ? <Minus className="size-3" /> : null}
                            </span>
                            {on}/{g.items.length}
                          </button>
                        </div>
                        <div className="space-y-0.5 p-2">
                          {g.items.map((i) => (
                            <label key={i.key} className={cn("flex cursor-pointer items-start gap-3 rounded-lg px-2 py-2 transition hover:bg-muted/50", locked && "cursor-not-allowed")}>
                              <Checkbox checked={draft.has(i.key)} disabled={locked} onCheckedChange={(v) => toggle(i.key, v === true)} className="mt-0.5" />
                              <div className="leading-tight">
                                <div className="text-sm">{i.label}</div>
                                <div className="font-mono text-[10px] text-muted-foreground">
                                  {i.key}
                                  {i.hint && <span className="font-sans"> · {i.hint}</span>}
                                </div>
                              </div>
                            </label>
                          ))}
                        </div>
                      </div>
                    )
                  })}
                </div>

                {!locked && (
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t bg-muted/20 px-5 py-3">
                    <div className="text-sm text-muted-foreground">
                      เลือกแล้ว <b className="num text-foreground">{draft.size}</b> / {ALL_PERMISSIONS.length} สิทธิ์
                      {lockoutRisk && <span className="ml-2 text-rose-600">· ไม่สามารถลบสิทธิ์ &quot;จัดการบทบาท&quot; ออกจากบทบาทของตัวเอง</span>}
                    </div>
                    <div className="flex gap-2">
                      <Button variant="ghost" disabled={!dirty} onClick={() => setDraft(new Set(sel.permissions))}>
                        <Undo2 /> คืนค่า
                      </Button>
                      <Button disabled={!dirty || lockoutRisk} onClick={save}>
                        <Save /> บันทึกสิทธิ์
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </TabsContent>

        <TabsContent value="matrix">
          <div className="panel overflow-x-auto">
            <Table className="text-[13px]">
              <TableHeader>
                <TableRow className="bg-muted/40">
                  <TableHead className="sticky left-0 z-10 min-w-[240px] bg-muted pl-5">สิทธิ์</TableHead>
                  {roles.map((r) => (
                    <TableHead key={r.id} className="min-w-[96px] text-center text-xs whitespace-normal">
                      <div className="mx-auto mb-1 size-2.5 rounded-full" style={{ background: r.color }} />
                      {r.name}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {PERMISSION_GROUPS.map((g) => (
                  <Fragment key={g.label}>
                    <TableRow className="bg-secondary/40 hover:bg-secondary/40">
                      <TableCell colSpan={roles.length + 1} className="sticky left-0 pl-5 text-xs font-semibold text-primary">
                        {g.label}
                      </TableCell>
                    </TableRow>
                    {g.items.map((i) => (
                      <TableRow key={i.key}>
                        <TableCell className="sticky left-0 z-10 bg-card pl-5">{i.label}</TableCell>
                        {roles.map((r) => (
                          <TableCell key={r.id} className="text-center">
                            {r.permissions.includes(i.key) ? (
                              <span className="inline-grid size-5 place-items-center rounded-full bg-emerald-100 text-emerald-700" aria-label="มีสิทธิ์">
                                <Check className="size-3" />
                              </span>
                            ) : (
                              <span className="text-muted-foreground/40" aria-label="ไม่มีสิทธิ์">–</span>
                            )}
                          </TableCell>
                        ))}
                      </TableRow>
                    ))}
                  </Fragment>
                ))}
              </TableBody>
            </Table>
          </div>
        </TabsContent>
      </Tabs>

      {creating && (
        <RoleDialog
          key={creating.id}
          initial={creating}
          onClose={() => setCreating(null)}
          onCreated={(r) => {
            setSelId(r.id)
            setDraft(new Set(r.permissions))
          }}
        />
      )}
    </div>
  )
}

function RoleDialog({ initial, onClose, onCreated }: { initial: Role; onClose: () => void; onCreated: (r: Role) => void }) {
  const commit = useDB((s) => s.commit)
  const { isSystem } = useCurrent()
  const [r, setR] = useState<Role>(initial)
  const valid = r.name.trim().length > 0
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>สร้างบทบาทใหม่</DialogTitle>
          <DialogDescription>ตั้งชื่อและขอบเขต แล้วกำหนดสิทธิ์ต่อในหน้าแก้ไขบทบาท</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid content-start gap-1.5">
            <Label htmlFor="r-name">ชื่อบทบาท *</Label>
            <Input id="r-name" value={r.name} onChange={(e) => setR({ ...r, name: e.target.value })} placeholder="เช่น ผู้ช่วยเภสัชกร" />
          </div>
          <div className="grid content-start gap-1.5 sm:row-span-2">
            <Label htmlFor="r-desc">คำอธิบาย</Label>
            <Textarea id="r-desc" rows={4} value={r.description} onChange={(e) => setR({ ...r, description: e.target.value })} className="sm:h-full" />
          </div>
          <div className="grid content-start gap-1.5">
            <Label>ขอบเขตการเข้าถึง</Label>
            <RadioGroup value={r.scope} onValueChange={(v) => setR({ ...r, scope: v as Role["scope"] })} className="grid grid-cols-3 gap-2">
              {(["branch", "pharmacy", ...(isSystem ? ["system"] : [])] as Role["scope"][]).map((s) => (
                <Label key={s} htmlFor={`sc-${s}`} className={cn("flex cursor-pointer items-center gap-2 rounded-lg p-2.5 text-sm ring-1", r.scope === s ? "bg-primary/5 ring-primary" : "ring-border")}>
                  <RadioGroupItem id={`sc-${s}`} value={s} /> {ROLE_SCOPE[s]}
                </Label>
              ))}
            </RadioGroup>
          </div>
          <div className="grid gap-1.5 sm:col-span-2">
            <Label>สี</Label>
            <div className="flex flex-wrap gap-1.5">
              {ROLE_COLORS.map((c) => (
                <button key={c} type="button" aria-label={c} onClick={() => setR({ ...r, color: c })} className={cn("grid size-7 place-items-center rounded-full ring-2 ring-offset-2", r.color === c ? "ring-foreground/50" : "ring-transparent")} style={{ background: c }}>
                  {r.color === c && <Check className="size-3.5 text-white" />}
                </button>
              ))}
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            ยกเลิก
          </Button>
          <Button
            disabled={!valid}
            onClick={() => {
              const role = { ...r, name: r.name.trim() }
              commit((d) => upsertRole(d, role))
              toast.success(`สร้างบทบาท ${role.name} แล้ว`)
              onCreated(role)
              onClose()
            }}
          >
            สร้างบทบาท
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
