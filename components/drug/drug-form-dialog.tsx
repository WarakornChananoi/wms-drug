"use client"

import { useMemo, useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { ComboboxInput } from "@/components/ui/combobox-input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { useCurrent } from "@/hooks/use-current"
import { addDrug, updateDrug, type DrugInput } from "@/lib/actions"
import { useDB } from "@/lib/store"
import { cn } from "@/lib/utils"
import type { Drug } from "@/lib/types"
import { DrugImage } from "./drug-image"

function emptyDrug(code: string): DrugInput {
  return {
    code,
    genericName: "",
    tradeName: "",
    drugType: "",
    form: "ยาเม็ด",
    strength: "",
    packSize: "",
    unit: "แผง",
    price: null,
    usage: "",
    ised: "",
    distributor: "",
    manufacturer: "",
    barcode: "",
    status: "NORMAL",
  }
}

/** distinct non-empty values of a text field, most used first (for input suggestions) */
function suggestions(drugs: Drug[], key: "drugType" | "form" | "unit" | "distributor" | "status") {
  const count = new Map<string, number>()
  for (const d of drugs) if (d[key]) count.set(d[key], (count.get(d[key]) ?? 0) + 1)
  return [...count.entries()].sort((a, b) => b[1] - a[1]).map(([v]) => v)
}

export function DrugFormDialog({
  open,
  onOpenChange,
  drug,
  onSaved,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  drug?: Drug | null
  onSaved?: (d: Drug) => void
}) {
  const db = useDB((s) => s.db)!
  const commit = useDB((s) => s.commit)
  const { pharmacy, user } = useCurrent()
  const mine = useMemo(() => db.drugs.filter((d) => d.pharmacyId === pharmacy?.id), [db.drugs, pharmacy?.id])
  const lists = useMemo(
    () => ({ drugType: suggestions(mine, "drugType"), form: suggestions(mine, "form"), unit: suggestions(mine, "unit"), distributor: suggestions(mine, "distributor"), status: suggestions(mine, "status") }),
    [mine]
  )
  const [f, setF] = useState<DrugInput>(() => {
    if (!drug) return emptyDrug("")
    const base = emptyDrug("")
    return Object.fromEntries(Object.keys(base).map((k) => [k, drug[k as keyof DrugInput] ?? base[k as keyof DrugInput]])) as DrugInput
  })
  const [initial, setInitial] = useState({ lotNo: "", expiryDate: "", qty: 0 })
  const set = <K extends keyof DrugInput>(k: K, v: DrugInput[K]) => setF((p) => ({ ...p, [k]: v }))
  const isEdit = !!drug

  const save = () => {
    const code = f.code.trim()
    if (!code) return toast.error("กรุณากรอกรหัสยา")
    if (!f.tradeName.trim()) return toast.error("กรุณากรอกชื่อทางการค้า")
    if (!pharmacy) return
    const dup = mine.find((d) => d.code === code && d.id !== drug?.id)
    if (dup) return toast.error(`รหัสยา ${code} ซ้ำกับ ${dup.tradeName}`)
    const input = { ...f, code, tradeName: f.tradeName.trim() }
    if (isEdit) {
      commit((d) => updateDrug(d, drug!.id, input))
      toast.success("บันทึกการแก้ไขแล้ว")
      onSaved?.({ ...drug!, ...input })
    } else {
      let created: Drug | null = null
      commit((d) => {
        const lotNo = initial.lotNo || `INIT-${Date.now().toString(36).toUpperCase().slice(-5)}`
        const [next, nd] = addDrug(d, pharmacy.id, input, initial.qty > 0 ? { lotNo, expiryDate: initial.expiryDate || null, qty: initial.qty } : null, user.id)
        created = nd
        return next
      })
      toast.success(`เพิ่มรายการยา ${input.tradeName} แล้ว`)
      if (created) onSaved?.(created)
    }
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-3xl lg:max-w-5xl">
        <DialogHeader>
          <DialogTitle>{isEdit ? "แก้ไขรายการยา" : "เพิ่มรายการยาใหม่"}</DialogTitle>
          <DialogDescription>
            ข้อมูลยาของคลังกลาง ใช้ร่วมกันทุกสาขา — ปกติจะมาจากการนำเข้าไฟล์รายการยา (นำเข้าซ้ำด้วยรหัสเดิมจะเขียนทับข้อมูลที่แก้ที่นี่)
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-5 md:grid-cols-[160px_1fr]">
          <div className="space-y-2">
            <DrugImage drug={f} className="aspect-square w-full ring-1 ring-slate-900/5" />
            <p className="text-[11px] text-muted-foreground">ภาพตัวอย่างตามรูปแบบยา</p>
          </div>

          <div className="grid content-start grid-cols-2 gap-3 lg:grid-cols-4">
            <Field label="รหัสยา *">
              <Input value={f.code} onChange={(e) => set("code", e.target.value)} disabled={isEdit} className="font-mono" />
            </Field>
            <Field label="รหัสบาร์โค้ด">
              <Input value={f.barcode} onChange={(e) => set("barcode", e.target.value)} placeholder="885…" className="font-mono" />
            </Field>
            <Field label="ชื่อทางการค้า *" className="col-span-2">
              <Input value={f.tradeName} onChange={(e) => set("tradeName", e.target.value)} placeholder="เช่น ANTACIL 10'S" />
            </Field>
            <Field label="ชื่อยาสามัญ" className="col-span-2">
              <Input value={f.genericName} onChange={(e) => set("genericName", e.target.value)} placeholder="เช่น Simethicone" />
            </Field>
            <Field label="ประเภทยา" className="col-span-2">
              <ComboboxInput aria-label="ประเภทยา" value={f.drugType} onChange={(v) => set("drugType", v)} options={lists.drugType} placeholder="เช่น ยาลดกรด ขับลม จุกเสียด" />
            </Field>
            <Field label="รูปแบบยา">
              <ComboboxInput aria-label="รูปแบบยา" value={f.form} onChange={(v) => set("form", v)} options={lists.form} />
            </Field>
            <Field label="ความแรง">
              <Input value={f.strength} onChange={(e) => set("strength", e.target.value)} placeholder="500MG" />
            </Field>
            <Field label="ขนาดบรรจุ">
              <Input value={f.packSize} onChange={(e) => set("packSize", e.target.value)} placeholder="10'S" />
            </Field>
            <Field label="หน่วยนับ">
              <ComboboxInput aria-label="หน่วยนับ" value={f.unit} onChange={(v) => set("unit", v)} options={lists.unit} />
            </Field>
            <Field label="ราคาขาย/หน่วยนับ (บาท)">
              <Input
                type="number"
                min={0}
                step="0.01"
                value={f.price ?? ""}
                onChange={(e) => set("price", e.target.value === "" ? null : +e.target.value)}
              />
            </Field>
            <Field label="สถานะ">
              <ComboboxInput aria-label="สถานะ" value={f.status} onChange={(v) => set("status", v)} options={lists.status} />
            </Field>
            <Field label="ผู้จัดจำหน่าย" className="col-span-2">
              <ComboboxInput aria-label="ผู้จัดจำหน่าย" value={f.distributor} onChange={(v) => set("distributor", v)} options={lists.distributor} />
            </Field>
            <Field label="ผู้ผลิต">
              <Input value={f.manufacturer} onChange={(e) => set("manufacturer", e.target.value)} />
            </Field>
            <Field label="ISED">
              <Input value={f.ised} onChange={(e) => set("ised", e.target.value)} />
            </Field>
            <Field label="วิธีใช้" className="col-span-2 lg:col-span-4">
              <Textarea rows={2} value={f.usage} onChange={(e) => set("usage", e.target.value)} />
            </Field>
            {!isEdit && (
              <div className="col-span-2 rounded-xl bg-secondary/60 p-3 ring-1 ring-indigo-100 lg:col-span-4">
                <div className="mb-2 text-xs font-semibold text-secondary-foreground">ยอดเริ่มต้นในคลังกลาง (ไม่บังคับ)</div>
                <div className="grid grid-cols-[1fr_1.25fr_0.8fr] gap-2">
                  <Input placeholder="Lot No." value={initial.lotNo} onChange={(e) => setInitial({ ...initial, lotNo: e.target.value })} className="bg-white" />
                  <Input
                    type="date"
                    aria-label="วันหมดอายุ (ไม่บังคับ)"
                    value={initial.expiryDate}
                    onChange={(e) => setInitial({ ...initial, expiryDate: e.target.value })}
                    className="bg-white"
                  />
                  <Input type="number" min={0} placeholder="จำนวน" value={initial.qty || ""} onChange={(e) => setInitial({ ...initial, qty: +e.target.value })} className="bg-white" />
                </div>
              </div>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            ยกเลิก
          </Button>
          <Button onClick={save}>{isEdit ? "บันทึกการแก้ไข" : "เพิ่มรายการยา"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function Field({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <Label className="text-xs text-muted-foreground">{label}</Label>
      {children}
    </div>
  )
}
