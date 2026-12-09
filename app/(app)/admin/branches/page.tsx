"use client"

import Link from "next/link"
import { useMemo, useState } from "react"
import { Clock, LayoutGrid, MapPin, Pencil, Phone, Plus, Power, Table2, UserRound, Users } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Switch } from "@/components/ui/switch"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { BranchLogo } from "@/components/app/pharmacy-logo"
import { SortableHead } from "@/components/app/sortable-head"
import { BranchFields, branchDraftValid, emptyBranch, type BranchDraft } from "@/components/admin/branch-fields"
import { BranchTypeBadge, Forbidden, MeterBar, PageHeader } from "@/components/app/bits"
import { NetworkMap } from "@/components/map"
import { NetworkMapLegend } from "@/components/map/map-legend"
import { useCurrent } from "@/hooks/use-current"
import { useNetwork } from "@/hooks/use-network"
import { useSort } from "@/hooks/use-sort"
import { uid, upsertBranch } from "@/lib/actions"
import { baht, num, timeAgo } from "@/lib/format"
import { useDatabase, useDB } from "@/lib/store"
import type { Branch } from "@/lib/types"
import { cn } from "@/lib/utils"

export default function BranchesAdminPage() {
  const { can, pharmacy } = useCurrent()
  if (!can("branch.manage")) return <Forbidden />
  if (!pharmacy) return <Forbidden message="ยังไม่ได้เลือกร้านยา" />
  return <BranchesAdmin key={pharmacy.id} />
}

function BranchesAdmin() {
  const db = useDatabase()
  const commit = useDB((s) => s.commit)
  const { pharmacy } = useCurrent()
  const net = useNetwork()
  const [editing, setEditing] = useState<Branch | null | undefined>(undefined)
  const [selected, setSelected] = useState<string | null>(null)
  const [view, setView] = useState<"grid" | "table">("grid")
  /** click a branch card/row to fly the map to it; clicks on its own controls (edit, switch, links) don't count */
  const pick = (e: React.MouseEvent, id: string) => {
    if ((e.target as HTMLElement).closest("button, a, input, label")) return
    setSelected(id)
  }

  const all = useMemo(
    () =>
      db.branches
        .filter((b) => b.pharmacyId === pharmacy?.id)
        .sort((a, b) => (a.type === b.type ? a.code.localeCompare(b.code) : a.type === "main" ? -1 : 1)),
    [db.branches, pharmacy?.id]
  )
  const summary = new Map(net.summaries.map((s) => [s.branch.id, s]))
  const userCount = (id: string) => db.users.filter((u) => u.branchId === id).length
  const statsOf = (b: Branch) => (b.active ? summary.get(b.id) : undefined)
  const sort = useSort(all, {
    name: (b) => b.name,
    location: (b) => `${b.province} ${b.district}`,
    manager: (b) => b.manager,
    health: (b) => statsOf(b)?.health,
    skus: (b) => statsOf(b)?.skus,
    value: (b) => statsOf(b)?.value,
    updated: (b) => (b.type === "main" ? undefined : b.lastStockUpdateAt ? new Date(b.lastStockUpdateAt) : 0),
    users: (b) => userCount(b.id),
    active: (b) => (b.type === "sub" ? b.active : undefined),
  })

  const toggle = (b: Branch) => {
    commit((d) => upsertBranch(d, { ...b, active: !b.active }))
    toast.success(b.active ? `ปิดใช้งาน ${b.shortName} แล้ว` : `เปิดใช้งาน ${b.shortName} แล้ว`)
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="จัดการสาขา"
        description={`${pharmacy?.name} · คลังกลาง 1 แห่ง และสาขาย่อย ${all.filter((b) => b.type === "sub").length} แห่ง`}
        actions={
          <div className="flex items-center gap-2">
            <ToggleGroup type="single" value={view} onValueChange={(v) => v && setView(v as "grid" | "table")} variant="outline" size="sm">
              <ToggleGroupItem value="grid" aria-label="การ์ด" title="แสดงแบบการ์ด">
                <LayoutGrid />
              </ToggleGroupItem>
              <ToggleGroupItem value="table" aria-label="ตาราง" title="แสดงแบบตาราง">
                <Table2 />
              </ToggleGroupItem>
            </ToggleGroup>
            <Button className="h-9" onClick={() => setEditing(null)}>
              <Plus /> เพิ่มสาขาย่อย
            </Button>
          </div>
        }
      />

      <div className={cn("grid gap-5", view === "grid" && "xl:grid-cols-[1fr_420px]")}>
        {view === "table" ? (
          <div className="panel min-w-0 overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/40 text-xs">
                  <SortableHead sort={sort} k="name" className="pl-4">สาขา</SortableHead>
                  <SortableHead sort={sort} k="location">ที่ตั้ง / เวลาทำการ</SortableHead>
                  <SortableHead sort={sort} k="manager">ผู้จัดการ</SortableHead>
                  <SortableHead sort={sort} k="health" className="w-32">สุขภาพคลัง</SortableHead>
                  <SortableHead sort={sort} k="skus" className="text-right">รายการ</SortableHead>
                  <SortableHead sort={sort} k="value" className="text-right">มูลค่า</SortableHead>
                  <SortableHead sort={sort} k="updated">อัปเดต</SortableHead>
                  <SortableHead sort={sort} k="users" className="text-right">ผู้ใช้</SortableHead>
                  <SortableHead sort={sort} k="active" className="text-center">เปิดใช้</SortableHead>
                  <TableHead className="w-10 pr-4" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {sort.rows.map((b) => {
                  const s = summary.get(b.id)
                  const stats = s && b.active
                  return (
                    <TableRow
                      key={b.id}
                      onClick={(e) => pick(e, b.id)}
                      data-state={selected === b.id ? "selected" : undefined}
                      className={cn("cursor-pointer", !b.active && "opacity-60")}
                    >
                      <TableCell className="pl-4">
                        <div className="flex items-center gap-3">
                          <BranchLogo branch={b} tone="soft" className="size-8 rounded-lg" />
                          <div className="min-w-0 leading-tight">
                            <div className="max-w-55 truncate font-medium">{b.name}</div>
                            <div className="mt-0.5 flex items-center gap-2 text-[11px] text-muted-foreground">
                              <span className="font-mono">{b.code}</span>
                              <BranchTypeBadge type={b.type} className="h-4.5 px-1.5 text-[10px]" />
                            </div>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="text-xs leading-tight">
                        <div className="whitespace-nowrap">
                          {b.district}, {b.province}
                        </div>
                        <div className="mt-0.5 text-[11px] whitespace-nowrap text-muted-foreground">{b.openHours}</div>
                      </TableCell>
                      <TableCell className="text-xs leading-tight">
                        <div className="whitespace-nowrap">{b.manager || "-"}</div>
                        <div className="mt-0.5 text-[11px] whitespace-nowrap text-muted-foreground">{b.phone || "-"}</div>
                      </TableCell>
                      <TableCell>
                        {stats ? (
                          <div className="flex items-center gap-2">
                            <MeterBar
                              value={s.health}
                              max={100}
                              className="flex-1"
                              barClassName={s.tone === "good" ? "bg-emerald-500" : s.tone === "warn" ? "bg-amber-400" : s.tone === "bad" ? "bg-rose-500" : "bg-slate-300"}
                            />
                            <span className="num w-9 text-right text-xs font-semibold">{s.health}%</span>
                          </div>
                        ) : (
                          <span className="text-xs text-muted-foreground">-</span>
                        )}
                      </TableCell>
                      <TableCell className="num text-right">{stats ? num(s.skus) : "-"}</TableCell>
                      <TableCell className="num text-right whitespace-nowrap">{stats ? baht(s.value) : "-"}</TableCell>
                      <TableCell className="text-xs whitespace-nowrap text-muted-foreground">
                        {b.type === "main" ? "-" : b.lastStockUpdateAt ? timeAgo(b.lastStockUpdateAt) : "ไม่เคย"}
                      </TableCell>
                      <TableCell className="num text-right">
                        <Link href="/admin/users" className="hover:text-primary">
                          {userCount(b.id)}
                        </Link>
                      </TableCell>
                      <TableCell className="text-center">
                        {b.type === "sub" ? (
                          <Switch checked={b.active} onCheckedChange={() => toggle(b)} aria-label={`เปิด/ปิด ${b.shortName}`} />
                        ) : (
                          <span className="text-xs text-muted-foreground">-</span>
                        )}
                      </TableCell>
                      <TableCell className="pr-4">
                        <Button variant="ghost" size="icon" className="size-8" onClick={() => setEditing(b)} aria-label={`แก้ไข ${b.shortName}`}>
                          <Pencil />
                        </Button>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>
        ) : (
        <div className="grid content-start gap-4 md:grid-cols-2">
          {all.map((b) => {
            const s = summary.get(b.id)
            return (
              <div
                key={b.id}
                onClick={(e) => pick(e, b.id)}
                className={cn("panel flex cursor-pointer flex-col gap-3 p-4 transition hover:ring-1 hover:ring-primary/20", !b.active && "opacity-60", selected === b.id && "ring-2 ring-primary/40")}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <BranchLogo branch={b} tone="soft" className="size-10 rounded-xl" />
                    <div className="min-w-0">
                      <div className="truncate font-semibold">{b.name}</div>
                      <div className="flex items-center gap-2 text-xs text-muted-foreground">
                        <span className="font-mono">{b.code}</span>
                        <BranchTypeBadge type={b.type} className="h-5 px-2 text-[10px]" />
                        {!b.active && <span className="text-rose-600">ปิดใช้งาน</span>}
                      </div>
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs text-muted-foreground">
                  <span className="flex items-center gap-1.5 truncate">
                    <MapPin className="size-3.5 shrink-0" /> {b.district}, {b.province}
                  </span>
                  <span className="flex items-center gap-1.5 truncate">
                    <UserRound className="size-3.5 shrink-0" /> {b.manager || "-"}
                  </span>
                  <span className="flex items-center gap-1.5 truncate">
                    <Phone className="size-3.5 shrink-0" /> {b.phone || "-"}
                  </span>
                  <span className="flex items-center gap-1.5 truncate">
                    <Clock className="size-3.5 shrink-0" /> {b.openHours}
                  </span>
                </div>
                {s && b.active && (
                  <div className="rounded-xl bg-muted/50 p-3">
                    <div className="mb-1.5 flex items-center justify-between text-xs">
                      <span className="text-muted-foreground">สุขภาพคลัง</span>
                      <span className="num font-semibold">{s.health}%</span>
                    </div>
                    <MeterBar value={s.health} max={100} barClassName={s.tone === "good" ? "bg-emerald-500" : s.tone === "warn" ? "bg-amber-400" : s.tone === "bad" ? "bg-rose-500" : "bg-slate-300"} />
                    <div className="mt-2 grid grid-cols-3 text-center text-[11px] text-muted-foreground">
                      <div>
                        <div className="num text-sm font-semibold text-foreground">{num(s.skus)}</div>รายการ
                      </div>
                      <div>
                        <div className="num text-sm font-semibold text-foreground">{baht(s.value)}</div>มูลค่า
                      </div>
                      <div>
                        <div className="num text-sm font-semibold text-foreground">{b.type === "main" ? "-" : b.lastStockUpdateAt ? timeAgo(b.lastStockUpdateAt) : "ไม่เคย"}</div>อัปเดต
                      </div>
                    </div>
                  </div>
                )}
                <div className="mt-auto flex items-center justify-between gap-2 border-t pt-3">
                  <Link href="/admin/users" className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-primary">
                    <Users className="size-3.5" /> ผู้ใช้ {userCount(b.id)} คน
                  </Link>
                  <div className="flex items-center gap-2">
                    {b.type === "sub" && (
                      <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <Power className="size-3.5" />
                        <Switch checked={b.active} onCheckedChange={() => toggle(b)} aria-label={`เปิด/ปิด ${b.shortName}`} />
                      </label>
                    )}
                    <Button variant="outline" size="sm" className="h-8" onClick={() => setEditing(b)}>
                      <Pencil /> แก้ไข
                    </Button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
        )}

        <div
          className={cn(
            "panel self-start overflow-hidden p-1.5",
            view === "grid"
              ? "h-105 xl:sticky xl:top-20 xl:h-[min(calc(100dvh-6.5rem),56rem)] xl:min-h-105"
              : "sticky top-18 z-10 order-first h-52 shadow-xl sm:h-60 lg:h-72"
          )}
        >
          <div className="relative isolate h-full overflow-hidden rounded-[calc(var(--radius-2xl)-6px)]">
            <NetworkMap
              key={view}
              branches={net.branches}
              info={net.info}
              routes={net.routes}
              selectedId={selected}
              onSelect={setSelected}
              showLabels
            />
            <NetworkMapLegend className={cn("bottom-2 left-2", view !== "grid" && "max-sm:hidden")} />
          </div>
        </div>
      </div>

      {editing !== undefined && <BranchDialog key={editing?.id ?? "new"} branch={editing} others={all.filter((b) => b.id !== editing?.id)} onClose={() => setEditing(undefined)} />}
    </div>
  )
}

function BranchDialog({ branch, others, onClose }: { branch: Branch | null; others: Branch[]; onClose: () => void }) {
  const commit = useDB((s) => s.commit)
  const { pharmacy } = useCurrent()
  const main = others.find((b) => b.type === "main")
  const [draft, setDraft] = useState<BranchDraft>(() => (branch ? { ...branch } : emptyBranch(main ? main.lat - 0.15 : undefined, main ? main.lng + 0.2 : undefined)))
  const dup = others.some((b) => b.code === draft.code.trim())
  const valid = branchDraftValid(draft) && !dup

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-4xl xl:max-w-6xl">
        <DialogHeader>
          <DialogTitle>{branch ? `แก้ไขสาขา ${branch.shortName}` : "เพิ่มสาขาย่อย"}</DialogTitle>
          <DialogDescription>
            {branch?.type === "main" ? "คลังกลางทำหน้าที่เป็นคลังยาของร้าน" : "สาขาย่อยเบิกยาจากคลังกลางและอัปเดตสต็อกให้คลังกลางทราบ"}
          </DialogDescription>
        </DialogHeader>
        <BranchFields value={draft} onChange={setDraft} others={others} type={branch?.type ?? "sub"} />
        {dup && <p className="text-xs text-rose-600">รหัสสาขานี้ถูกใช้แล้ว</p>}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            ยกเลิก
          </Button>
          <Button
            disabled={!valid}
            onClick={() => {
              const next: Branch = branch
                ? { ...branch, ...draft, code: draft.code.trim() }
                : {
                    ...draft,
                    code: draft.code.trim(),
                    id: uid("br"),
                    pharmacyId: pharmacy!.id,
                    type: "sub",
                    active: true,
                    createdAt: new Date().toISOString(),
                    lastStockUpdateAt: null,
                  }
              commit((d) => upsertBranch(d, next))
              toast.success(branch ? "บันทึกข้อมูลสาขาแล้ว" : `เพิ่มสาขา ${next.shortName} แล้ว`, {
                description: branch ? undefined : "ตั้งค่ารายการยาของสาขาได้ที่หน้าสต็อกยา หรือสร้างใบเบิกแรก",
              })
              onClose()
            }}
          >
            บันทึก
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
