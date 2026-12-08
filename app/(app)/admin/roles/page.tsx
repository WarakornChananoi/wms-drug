"use client"

import { Fragment, useState } from "react"
import { Check, Lock, Minus, Save, ShieldCheck, Undo2, Users } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { ChoiceCard, ChoiceGrid, Forbidden, PageHeader, Pill } from "@/components/app/bits"
import { useCurrent } from "@/hooks/use-current"
import { upsertRole } from "@/lib/actions"
import { ALL_PERMISSIONS, PERMISSION_GROUPS, ROLE_SCOPE } from "@/lib/constants"
import { useDatabase, useDB } from "@/lib/store"
import type { Permission, Role } from "@/lib/types"
import { cn } from "@/lib/utils"

/** managing users, branches, pharmacies, roles and settings stays with Super Admin */
const SUPER_ONLY = new Set<Permission>(["branch.manage", "pharmacy.manage", "user.manage", "role.manage", "settings.manage"])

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
  const [selId, setSelId] = useState(roles.find((r) => r.id === "role_pharmacist")?.id ?? roles[0]?.id)
  const sel = roles.find((r) => r.id === selId) ?? roles[0]
  const [draft, setDraft] = useState<Set<Permission>>(() => new Set(sel?.permissions ?? []))
  const locked = sel?.id === "role_super"
  const usersOf = (id: string) => db.users.filter((u) => u.roleId === id).length
  const dirty = sel && (draft.size !== sel.permissions.length || sel.permissions.some((p) => !draft.has(p)))

  const select = (r: Role) => {
    setSelId(r.id)
    setDraft(new Set(r.permissions))
  }
  const toggle = (p: Permission, on: boolean) =>
    setDraft((s) => {
      if (on && SUPER_ONLY.has(p)) return s
      const n = new Set(s)
      if (on) n.add(p)
      else n.delete(p)
      return n
    })
  const lockoutRisk = sel?.id === myRole.id && !draft.has("role.manage")

  const save = () => {
    if (!sel) return
    const perms = ALL_PERMISSIONS.filter((p) => draft.has(p) && !SUPER_ONLY.has(p))
    commit((d) => upsertRole(d, { ...sel, permissions: perms }))
    toast.success(`บันทึกสิทธิ์ของ "${sel.name}" แล้ว`, { description: `มีผลกับผู้ใช้ ${usersOf(sel.id)} คนทันที` })
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="บทบาทและสิทธิ์"
        description="ระบบมี 3 บทบาท: Super Admin ทำได้ทุกอย่าง · Admin จัดการคลังกลาง · เภสัชกร ดูแลยาแต่ละสาขา — ปรับสิทธิ์ย่อยของ Admin และเภสัชกรได้ มีผลกับผู้ใช้ทุกคนในบทบาทนั้นทันที"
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
                </div>

                {locked && (
                  <div className="flex items-center gap-2 border-b bg-amber-50/70 px-5 py-2.5 text-sm text-amber-800">
                    <Lock className="size-4" /> Super Admin มีสิทธิ์ทั้งหมดเสมอ และไม่สามารถแก้ไขได้
                  </div>
                )}

                <div className="grid gap-4 p-5 md:grid-cols-2 2xl:grid-cols-3">
                  {PERMISSION_GROUPS.map((g) => {
                    const editable = g.items.filter((i) => !SUPER_ONLY.has(i.key))
                    const on = g.items.filter((i) => draft.has(i.key)).length
                    const all = on === g.items.length
                    const groupLocked = locked || editable.length === 0
                    return (
                      <div key={g.label} className="rounded-2xl ring-1 ring-border">
                        <div className="flex items-center justify-between border-b px-4 py-2.5">
                          <div className="text-sm font-semibold">{g.label}</div>
                          <button
                            type="button"
                            disabled={groupLocked}
                            onClick={() => {
                              const allOn = editable.every((i) => draft.has(i.key))
                              editable.forEach((i) => toggle(i.key, !allOn))
                            }}
                            className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-primary disabled:opacity-50"
                          >
                            <span className={cn("grid size-4 place-items-center rounded border", all ? "border-primary bg-primary text-primary-foreground" : on ? "border-primary text-primary" : "border-input")}>
                              {all ? <Check className="size-3" /> : on ? <Minus className="size-3" /> : null}
                            </span>
                            {on}/{g.items.length}
                          </button>
                        </div>
                        <div className="space-y-0.5 p-2">
                          {g.items.map((i) => {
                            const fixed = locked || SUPER_ONLY.has(i.key)
                            return (
                            <label key={i.key} className={cn("flex cursor-pointer items-start gap-3 rounded-lg px-2 py-2 transition hover:bg-muted/50", fixed && "cursor-not-allowed")}>
                              <Checkbox checked={draft.has(i.key)} disabled={fixed} onCheckedChange={(v) => toggle(i.key, v === true)} className="mt-0.5" />
                              <div className="leading-tight">
                                <div className="text-sm">
                                  {i.label}
                                  {!locked && SUPER_ONLY.has(i.key) && <span className="ml-1.5 text-[11px] text-muted-foreground">(เฉพาะ Super Admin)</span>}
                                </div>
                                <div className="font-mono text-[10px] text-muted-foreground">
                                  {i.key}
                                  {i.hint && <span className="font-sans"> · {i.hint}</span>}
                                </div>
                              </div>
                            </label>
                            )
                          })}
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

    </div>
  )
}
