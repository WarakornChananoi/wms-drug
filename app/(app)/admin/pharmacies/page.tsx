"use client"

import { useRouter } from "next/navigation"
import { useState } from "react"
import { ArrowRight, Building2, Check, LayoutGrid, Mail, MapPin, Pencil, Phone, Pill, Plus, Store, Table2, Users } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Textarea } from "@/components/ui/textarea"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { BranchFields, branchDraftValid, emptyBranch, type BranchDraft } from "@/components/admin/branch-fields"
import { Forbidden, PageHeader, Pill as Chip } from "@/components/app/bits"
import { LogoPicker } from "@/components/app/logo-picker"
import { PharmacyLogo } from "@/components/app/pharmacy-logo"
import { SortableHead } from "@/components/app/sortable-head"
import { useCurrent } from "@/hooks/use-current"
import { useSort } from "@/hooks/use-sort"
import { createPharmacy, updatePharmacy } from "@/lib/actions"
import { baht, dateMed, num } from "@/lib/format"
import { useDatabase, useDB, useSession } from "@/lib/store"
import type { Pharmacy } from "@/lib/types"
import { cn } from "@/lib/utils"

const COLORS = ["#3b5de0", "#8b5cf6", "#0ea5e9", "#14b8a6", "#22c55e", "#f59e0b", "#f97316", "#ec4899"]

export default function PharmaciesPage() {
  const { can } = useCurrent()
  if (!can("pharmacy.manage")) return <Forbidden message="เฉพาะผู้ดูแลระบบเท่านั้นที่จัดการร้านยาได้" />
  return <Pharmacies />
}

function Pharmacies() {
  const db = useDatabase()
  const commit = useDB((s) => s.commit)
  const router = useRouter()
  const { pharmacy: current } = useCurrent()
  const setPharmacy = useSession((s) => s.setPharmacy)
  const setBranch = useSession((s) => s.setBranch)
  const [editing, setEditing] = useState<Pharmacy | null | undefined>(undefined)
  const [view, setView] = useState<"grid" | "table">("grid")

  const stats = (id: string) => {
    const branches = db.branches.filter((b) => b.pharmacyId === id)
    const ids = new Set(branches.map((b) => b.id))
    return {
      branches: branches.length,
      subs: branches.filter((b) => b.type === "sub").length,
      drugs: db.drugs.filter((d) => d.pharmacyId === id && d.active).length,
      users: db.users.filter((u) => u.pharmacyId === id).length,
      value: db.lots.filter((l) => ids.has(l.branchId)).reduce((s, l) => s + l.qty * l.cost, 0),
    }
  }

  const sort = useSort(db.pharmacies, {
    name: (p) => p.name,
    address: (p) => p.address,
    contact: (p) => p.phone,
    branches: (p) => stats(p.id).branches,
    drugs: (p) => stats(p.id).drugs,
    users: (p) => stats(p.id).users,
    value: (p) => stats(p.id).value,
    created: (p) => new Date(p.createdAt),
    active: (p) => p.active,
  })

  const setActive = (p: Pharmacy, v: boolean) => {
    commit((d) => updatePharmacy(d, p.id, { active: v }))
    toast.success(v ? `เปิดใช้งาน ${p.shortName}` : `ปิดใช้งาน ${p.shortName}`)
  }

  const open = (p: Pharmacy) => {
    setPharmacy(p.id)
    setBranch(null)
    toast.success(`สลับไปที่ ${p.shortName}`)
    router.push("/dashboard")
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="ร้านยา / หน่วยงาน"
        description="สร้างร้านยาใหม่พร้อมคลังกลาง แล้วเพิ่มสาขาย่อยได้ที่หน้าจัดการสาขา"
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
              <Plus /> สร้างร้านยา
            </Button>
          </div>
        }
      />

      {view === "table" ? (
        <div className="panel min-w-0 overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40 text-xs">
                <SortableHead sort={sort} k="name" className="pl-4">ร้านยา / หน่วยงาน</SortableHead>
                <SortableHead sort={sort} k="address">ที่อยู่</SortableHead>
                <SortableHead sort={sort} k="contact">ติดต่อ</SortableHead>
                <SortableHead sort={sort} k="branches" className="text-right">สาขา</SortableHead>
                <SortableHead sort={sort} k="drugs" className="text-right">รายการยา</SortableHead>
                <SortableHead sort={sort} k="users" className="text-right">ผู้ใช้</SortableHead>
                <SortableHead sort={sort} k="value" className="text-right">มูลค่า</SortableHead>
                <SortableHead sort={sort} k="created">สร้างเมื่อ</SortableHead>
                <SortableHead sort={sort} k="active" className="text-center">เปิดใช้</SortableHead>
                <TableHead className="pr-4" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {sort.rows.map((p) => {
                const s = stats(p.id)
                const isCurrent = current?.id === p.id
                return (
                  <TableRow key={p.id} className={cn(!p.active && "opacity-60")}>
                    <TableCell className="pl-4">
                      <div className="flex items-center gap-3">
                        <PharmacyLogo pharmacy={p} className="size-8 rounded-lg" />
                        <div className="min-w-0 leading-tight">
                          <div className="flex items-center gap-2">
                            <span className="max-w-55 truncate font-medium">{p.name}</span>
                            {isCurrent && (
                              <Chip className="h-4.5 bg-emerald-50 px-1.5 text-[10px] text-emerald-700 ring-emerald-200">
                                <Check className="size-3" /> กำลังใช้งาน
                              </Chip>
                            )}
                          </div>
                          <div className="mt-0.5 text-[11px] text-muted-foreground">
                            <span className="font-mono">{p.code}</span> · {p.shortName}
                          </div>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="max-w-64 truncate text-xs" title={p.address}>
                      {p.address || "-"}
                    </TableCell>
                    <TableCell className="text-xs leading-tight">
                      <div className="whitespace-nowrap">{p.phone || "-"}</div>
                      {p.email && <div className="mt-0.5 text-[11px] whitespace-nowrap text-muted-foreground">{p.email}</div>}
                    </TableCell>
                    <TableCell className="num text-right">
                      {num(s.branches)}
                      {s.subs > 0 && <span className="text-[11px] text-muted-foreground"> ({num(s.subs)} ย่อย)</span>}
                    </TableCell>
                    <TableCell className="num text-right">{num(s.drugs)}</TableCell>
                    <TableCell className="num text-right">{num(s.users)}</TableCell>
                    <TableCell className="num text-right whitespace-nowrap">{baht(s.value)}</TableCell>
                    <TableCell className="text-xs whitespace-nowrap text-muted-foreground">{dateMed(p.createdAt)}</TableCell>
                    <TableCell className="text-center">
                      <Switch checked={p.active} disabled={isCurrent} onCheckedChange={(v) => setActive(p, v)} aria-label={`เปิด/ปิด ${p.shortName}`} />
                    </TableCell>
                    <TableCell className="pr-4">
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" size="icon" className="size-8" onClick={() => setEditing(p)} aria-label={`แก้ไข ${p.shortName}`}>
                          <Pencil />
                        </Button>
                        {!isCurrent && p.active && (
                          <Button variant="outline" size="sm" className="h-8" onClick={() => open(p)}>
                            เปิดดู <ArrowRight />
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </div>
      ) : (
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,400px),1fr))] gap-4">
        {db.pharmacies.map((p) => {
          const s = stats(p.id)
          const isCurrent = current?.id === p.id
          return (
            <div key={p.id} className={cn("panel relative flex flex-col overflow-hidden", !p.active && "opacity-60")}>
              <div className="h-20" style={{ background: `linear-gradient(120deg, ${p.color}, ${p.color}99 60%, #93c5fd)` }} />
              <div className="-mt-8 flex flex-1 flex-col px-5 pb-5">
                <div className="flex items-end justify-between">
                  <div className="rounded-2xl bg-card p-1 shadow-lg">
                    <PharmacyLogo pharmacy={p} className="size-16 rounded-[calc(var(--radius-2xl)-4px)]" />
                  </div>
                  {isCurrent && (
                    <Chip className="bg-emerald-50 text-emerald-700 ring-emerald-200">
                      <Check className="size-3" /> กำลังใช้งาน
                    </Chip>
                  )}
                </div>
                <div className="mt-3">
                  <div className="text-lg font-semibold tracking-tight">{p.name}</div>
                  <div className="text-xs text-muted-foreground">
                    <span className="font-mono">{p.code}</span> · สร้างเมื่อ {dateMed(p.createdAt)}
                  </div>
                </div>
                {p.description && <p className="mt-2 line-clamp-2 text-sm text-muted-foreground">{p.description}</p>}
                <div className="mt-3 space-y-1 text-xs text-muted-foreground">
                  <div className="flex items-center gap-1.5">
                    <MapPin className="size-3.5" /> {p.address || "-"}
                  </div>
                  <div className="flex items-center gap-4">
                    <span className="flex items-center gap-1.5">
                      <Phone className="size-3.5" /> {p.phone || "-"}
                    </span>
                    {p.email && (
                      <span className="flex items-center gap-1.5">
                        <Mail className="size-3.5" /> {p.email}
                      </span>
                    )}
                  </div>
                </div>
                <div className="mt-4 grid grid-cols-4 divide-x rounded-xl bg-muted/50 py-2.5 text-center">
                  {[
                    { icon: Building2, v: num(s.branches), l: "สาขา" },
                    { icon: Pill, v: num(s.drugs), l: "รายการยา" },
                    { icon: Users, v: num(s.users), l: "ผู้ใช้" },
                    { icon: Store, v: baht(s.value), l: "มูลค่า" },
                  ].map((x) => (
                    <div key={x.l} className="px-1">
                      <div className="num truncate text-sm font-semibold">{x.v}</div>
                      <div className="text-[11px] text-muted-foreground">{x.l}</div>
                    </div>
                  ))}
                </div>
                <div className="mt-4 flex items-center gap-2">
                  <label className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Switch
                      checked={p.active}
                      disabled={isCurrent}
                      onCheckedChange={(v) => setActive(p, v)}
                    />
                    เปิดใช้งาน
                  </label>
                  <div className="ml-auto flex gap-2">
                    <Button variant="outline" size="sm" className="h-8" onClick={() => setEditing(p)}>
                      <Pencil /> แก้ไข
                    </Button>
                    {!isCurrent && p.active && (
                      <Button
                        size="sm"
                        className="h-8"
                        onClick={() => open(p)}
                      >
                        เปิดดู <ArrowRight />
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )
        })}
        <button
          type="button"
          onClick={() => setEditing(null)}
          className="group flex min-h-64 flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-indigo-200 bg-white/40 p-6 text-center transition hover:border-indigo-400 hover:bg-white/80"
        >
          <span className="grid size-14 place-items-center rounded-2xl bg-secondary text-primary transition group-hover:scale-105 group-hover:bg-primary group-hover:text-primary-foreground">
            <Plus className="size-6" />
          </span>
          <span className="font-semibold">สร้างร้านยา / หน่วยงานใหม่</span>
          <span className="max-w-xs text-sm text-muted-foreground">พร้อมคลังกลาง แล้วเพิ่มสาขาย่อยได้ที่หน้าจัดการสาขา</span>
        </button>
      </div>
      )}

      {editing !== undefined && <PharmacyDialog key={editing?.id ?? "new"} pharmacy={editing} onClose={() => setEditing(undefined)} />}
    </div>
  )
}

type PhDraft = Pick<Pharmacy, "code" | "name" | "shortName" | "description" | "address" | "phone" | "email" | "color" | "logo">

function PharmacyDialog({ pharmacy, onClose }: { pharmacy: Pharmacy | null; onClose: () => void }) {
  const db = useDatabase()
  const commit = useDB((s) => s.commit)
  const router = useRouter()
  const setPharmacy = useSession((s) => s.setPharmacy)
  const setBranch = useSession((s) => s.setBranch)
  const [ph, setPh] = useState<PhDraft>(() =>
    pharmacy
      ? { code: pharmacy.code, name: pharmacy.name, shortName: pharmacy.shortName, description: pharmacy.description ?? "", address: pharmacy.address, phone: pharmacy.phone, email: pharmacy.email ?? "", color: pharmacy.color, logo: pharmacy.logo ?? null }
      : { code: "", name: "", shortName: "", description: "", address: "", phone: "", email: "", color: COLORS[(db.pharmacies.length + 1) % COLORS.length], logo: null }
  )
  const [main, setMain] = useState<BranchDraft>(() => ({ ...emptyBranch(13.7563, 100.5018), name: "", shortName: "คลังกลาง" }))
  const set = <K extends keyof PhDraft>(k: K, v: PhDraft[K]) => setPh((p) => ({ ...p, [k]: v }))
  const dup = db.pharmacies.some((p) => p.code === ph.code.trim() && p.id !== pharmacy?.id)
  const branchCodeDup = !pharmacy && db.branches.some((b) => b.code === main.code.trim())
  const valid = ph.code.trim() && ph.name.trim() && ph.shortName.trim() && !dup && (pharmacy || (branchDraftValid(main) && !branchCodeDup))

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className={cn("max-h-[92dvh] overflow-y-auto", pharmacy ? "sm:max-w-3xl" : "sm:max-w-5xl")}>
        <DialogHeader>
          <DialogTitle>{pharmacy ? `แก้ไข ${pharmacy.shortName}` : "สร้างร้านยาใหม่"}</DialogTitle>
          <DialogDescription>{pharmacy ? "แก้ไขข้อมูลร้านยา" : "ทุกร้านยาต้องมีคลังกลาง 1 แห่งซึ่งทำหน้าที่เป็นคลังยา"}</DialogDescription>
        </DialogHeader>

        <section className="space-y-3">
          {!pharmacy && <h3 className="text-sm font-semibold text-primary">1. ข้อมูลร้านยา</h3>}
          <LogoPicker
            value={ph.logo}
            onChange={(logo) => set("logo", logo)}
            label="โลโก้ร้านยา / หน่วยงาน"
            hint="ไม่มีโลโก้จะใช้สีประจำร้านแทน"
            preview={(logo) => <PharmacyLogo pharmacy={{ ...ph, name: ph.name || "ร้านยา", logo }} className="size-20 rounded-2xl" iconClassName="size-8" />}
          />
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="grid gap-1.5">
              <Label htmlFor="ph-code">รหัส *</Label>
              <Input id="ph-code" value={ph.code} onChange={(e) => set("code", e.target.value.toUpperCase())} placeholder="เช่น SKP" className="font-mono" />
            </div>
            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor="ph-name">ชื่อร้านยา / หน่วยงาน *</Label>
              <Input id="ph-name" value={ph.name} onChange={(e) => set("name", e.target.value)} placeholder="เช่น ร้านยาสุขภาพดี" />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="ph-short">ชื่อย่อ *</Label>
              <Input id="ph-short" value={ph.shortName} onChange={(e) => set("shortName", e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="ph-phone">โทรศัพท์</Label>
              <Input id="ph-phone" value={ph.phone} onChange={(e) => set("phone", e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="ph-email">อีเมล</Label>
              <Input id="ph-email" type="email" value={ph.email} onChange={(e) => set("email", e.target.value)} />
            </div>
            <div className="grid gap-1.5 sm:col-span-3">
              <Label htmlFor="ph-addr">ที่อยู่</Label>
              <Input id="ph-addr" value={ph.address} onChange={(e) => set("address", e.target.value)} />
            </div>
            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor="ph-desc">คำอธิบาย</Label>
              <Textarea id="ph-desc" rows={2} value={ph.description} onChange={(e) => set("description", e.target.value)} />
            </div>
            <div className="grid content-start gap-1.5">
              <Label>สีประจำร้าน</Label>
              <div className="flex flex-wrap gap-1.5">
                {COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={c}
                    onClick={() => set("color", c)}
                    className={cn("grid size-7 place-items-center rounded-full ring-2 ring-offset-2 transition", ph.color === c ? "ring-foreground/60" : "ring-transparent")}
                    style={{ background: c }}
                  >
                    {ph.color === c && <Check className="size-3.5 text-white" />}
                  </button>
                ))}
              </div>
            </div>
          </div>
          {dup && <p className="text-xs text-rose-600">รหัสร้านยานี้ถูกใช้แล้ว</p>}
        </section>

        {!pharmacy && (
          <section className="space-y-3 border-t pt-4">
            <h3 className="text-sm font-semibold text-primary">2. คลังกลาง</h3>
            <BranchFields value={main} onChange={setMain} idPrefix="main" type="main" />
            {branchCodeDup && <p className="text-xs text-rose-600">รหัสสาขานี้ถูกใช้แล้ว</p>}
          </section>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            ยกเลิก
          </Button>
          <Button
            disabled={!valid}
            onClick={() => {
              const clean = { ...ph, code: ph.code.trim(), name: ph.name.trim(), shortName: ph.shortName.trim() }
              if (pharmacy) {
                commit((d) => updatePharmacy(d, pharmacy.id, clean))
                toast.success("บันทึกข้อมูลร้านยาแล้ว")
                onClose()
                return
              }
              let createdId = ""
              commit((d) => {
                const [next, created] = createPharmacy(d, clean, { ...main, code: main.code.trim(), name: main.name.trim() || `คลังยา ${clean.shortName}` })
                createdId = created.id
                return next
              })
              toast.success(`สร้าง ${clean.shortName} แล้ว`, { description: "เพิ่มรายการยาและสาขาย่อยได้เลย" })
              setPharmacy(createdId)
              setBranch(null)
              onClose()
              router.push("/admin/branches")
            }}
          >
            {pharmacy ? "บันทึก" : "สร้างร้านยา"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
