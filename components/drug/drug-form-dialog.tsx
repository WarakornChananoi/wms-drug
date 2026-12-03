"use client"

import { useRef, useState } from "react"
import { ImagePlus, Trash2, Upload } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { useCurrent } from "@/hooks/use-current"
import { addDrug, updateDrug, type DrugInput } from "@/lib/actions"
import { CATEGORIES, FORMS, STORAGE } from "@/lib/constants"
import { addDaysIso } from "@/lib/format"
import { fileToDataUrl } from "@/lib/image"
import { useDB } from "@/lib/store"
import { cn } from "@/lib/utils"
import type { CategoryKey, DosageForm, Drug, StorageCondition } from "@/lib/types"
import { DrugImage } from "./drug-image"

const SWATCHES = ["#60a5fa", "#818cf8", "#a78bfa", "#f472b6", "#f87171", "#fb923c", "#fbbf24", "#34d399", "#2dd4bf", "#38bdf8", "#e2e8f0", "#f8fafc"]

function emptyDrug(code: string): DrugInput {
  return {
    code,
    genericName: "",
    thaiName: "",
    category: "analgesic",
    form: "tablet",
    strength: "",
    unit: "เม็ด",
    packSize: 100,
    packUnit: "กล่อง",
    cost: 0,
    price: 0,
    reorderPoint: 50,
    maxStock: 150,
    storage: "room",
    highAlert: false,
    controlled: false,
    manufacturer: "",
    barcode: "",
    color: "#818cf8",
    image: null,
    description: "",
  }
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
  const nextCode = `D-${String(db.drugs.filter((d) => d.pharmacyId === pharmacy?.id).length + 1).padStart(4, "0")}`
  const [f, setF] = useState<DrugInput>(() => (drug ? { ...drug } : emptyDrug(nextCode)))
  const [initial, setInitial] = useState({ lotNo: "", expiryDate: addDaysIso(540), qty: 0 })
  const fileRef = useRef<HTMLInputElement>(null)
  const set = <K extends keyof DrugInput>(k: K, v: DrugInput[K]) => setF((p) => ({ ...p, [k]: v }))
  const isEdit = !!drug

  const onFile = async (file?: File) => {
    if (!file) return
    try {
      set("image", await fileToDataUrl(file))
    } catch (e) {
      toast.error(String((e as Error).message ?? e))
    }
  }

  const save = () => {
    if (!f.genericName.trim() || !f.strength.trim()) return toast.error("กรุณากรอกชื่อยาและความแรง")
    if (!pharmacy) return
    const dup = db.drugs.find((d) => d.pharmacyId === pharmacy.id && d.code === f.code && d.id !== drug?.id && d.active)
    if (dup) return toast.error(`รหัสยา ${f.code} ซ้ำกับ ${dup.genericName}`)
    if (isEdit) {
      commit((d) => updateDrug(d, drug!.id, f))
      toast.success("บันทึกการแก้ไขแล้ว")
      onSaved?.({ ...drug!, ...f })
    } else {
      let created: Drug | null = null
      commit((d) => {
        const [next, nd] = addDrug(d, pharmacy.id, f, initial.qty > 0 ? { ...initial, lotNo: initial.lotNo || `INIT-${Date.now().toString(36).toUpperCase().slice(-5)}` } : null, user.id)
        created = nd
        return next
      })
      toast.success(`เพิ่มรายการยา ${f.genericName} แล้ว`)
      if (created) onSaved?.(created)
    }
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-3xl lg:max-w-6xl">
        <DialogHeader>
          <DialogTitle>{isEdit ? "แก้ไขรายการยา" : "เพิ่มรายการยาใหม่"}</DialogTitle>
          <DialogDescription>ข้อมูลยาใช้ร่วมกันทุกสาขาในร้านยา — จัดการโดยสาขาหลัก</DialogDescription>
        </DialogHeader>

        <div className="grid gap-5 md:grid-cols-[200px_1fr]">
          {/* image */}
          <div className="space-y-3">
            <div
              className="group relative cursor-pointer"
              onClick={() => fileRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault()
                onFile(e.dataTransfer.files?.[0])
              }}
            >
              <DrugImage drug={{ ...f, genericName: f.genericName || "ยา" }} className="aspect-square w-full ring-1 ring-slate-900/5" />
              <div className="absolute inset-0 grid place-items-center rounded-xl bg-indigo-950/0 opacity-0 transition group-hover:bg-indigo-950/30 group-hover:opacity-100">
                <span className="flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-xs font-medium shadow">
                  <Upload className="size-3.5" /> อัปโหลดรูป
                </span>
              </div>
            </div>
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
            <div className="flex gap-2">
              <Button type="button" variant="outline" size="sm" className="flex-1" onClick={() => fileRef.current?.click()}>
                <ImagePlus /> {f.image ? "เปลี่ยนรูป" : "เพิ่มรูป"}
              </Button>
              {f.image && (
                <Button type="button" variant="outline" size="icon-sm" onClick={() => set("image", null)} aria-label="ลบรูป">
                  <Trash2 />
                </Button>
              )}
            </div>
            <p className="text-[11px] text-muted-foreground">ถ้าไม่มีรูป ระบบจะแสดงภาพตัวอย่างตามรูปแบบยา ({FORMS[f.form].label})</p>
            <div>
              <Label className="mb-1.5 text-xs">สีประจำยา (ภาพตัวอย่าง)</Label>
              <div className="flex flex-wrap gap-1.5">
                {SWATCHES.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => set("color", c)}
                    className={cn("size-6 rounded-full ring-1 ring-slate-900/10 transition", f.color === c && "ring-2 ring-primary ring-offset-2")}
                    style={{ background: c }}
                    aria-label={c}
                  />
                ))}
              </div>
            </div>
          </div>

          {/* fields */}
          <div className="grid content-start grid-cols-2 gap-3 lg:grid-cols-4">
            <Field label="รหัสยา">
              <Input value={f.code} onChange={(e) => set("code", e.target.value)} />
            </Field>
            <Field label="บาร์โค้ด">
              <Input value={f.barcode} onChange={(e) => set("barcode", e.target.value)} placeholder="885…" />
            </Field>
            <Field label="ชื่อสามัญ (Generic name) *" className="col-span-2">
              <Input value={f.genericName} onChange={(e) => set("genericName", e.target.value)} placeholder="เช่น Paracetamol" />
            </Field>
            <Field label="คำอธิบายภาษาไทย" className="col-span-2">
              <Input value={f.thaiName} onChange={(e) => set("thaiName", e.target.value)} placeholder="เช่น ยาแก้ปวด ลดไข้" />
            </Field>
            <Field label="หมวดยา">
              <Select value={f.category} onValueChange={(v) => set("category", v as CategoryKey)}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(CATEGORIES).map(([k, c]) => (
                    <SelectItem key={k} value={k}>
                      {c.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="รูปแบบยา">
              <Select
                value={f.form}
                onValueChange={(v) => {
                  set("form", v as DosageForm)
                  set("unit", FORMS[v as DosageForm].unit)
                }}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(FORMS).map(([k, c]) => (
                    <SelectItem key={k} value={k}>
                      {c.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="ความแรง *">
              <Input value={f.strength} onChange={(e) => set("strength", e.target.value)} placeholder="500 mg" />
            </Field>
            <Field label="หน่วยจ่าย">
              <Input value={f.unit} onChange={(e) => set("unit", e.target.value)} />
            </Field>
            <Field label="ขนาดบรรจุ">
              <div className="flex gap-2">
                <Input type="number" min={1} value={f.packSize} onChange={(e) => set("packSize", +e.target.value)} />
                <Input value={f.packUnit} onChange={(e) => set("packUnit", e.target.value)} className="w-24" />
              </div>
            </Field>
            <Field label="การเก็บรักษา">
              <Select value={f.storage} onValueChange={(v) => set("storage", v as StorageCondition)}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(STORAGE).map(([k, c]) => (
                    <SelectItem key={k} value={k}>
                      {c.label} ({c.hint})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="ต้นทุน/หน่วย (บาท)">
              <Input type="number" min={0} step="0.01" value={f.cost} onChange={(e) => set("cost", +e.target.value)} />
            </Field>
            <Field label="ราคาขาย/หน่วย (บาท)">
              <Input type="number" min={0} step="0.01" value={f.price} onChange={(e) => set("price", +e.target.value)} />
            </Field>
            <Field label="จุดสั่งซื้อ (สาขาย่อย)">
              <Input type="number" min={0} value={f.reorderPoint} onChange={(e) => set("reorderPoint", +e.target.value)} />
            </Field>
            <Field label="สต็อกสูงสุด (สาขาย่อย)">
              <Input type="number" min={0} value={f.maxStock} onChange={(e) => set("maxStock", +e.target.value)} />
            </Field>
            <Field label="ผู้ผลิต/ผู้จำหน่าย" className="col-span-2">
              <Input value={f.manufacturer} onChange={(e) => set("manufacturer", e.target.value)} />
            </Field>
            <div className="col-span-2 grid grid-cols-2 gap-3 self-end">
              <label className="flex items-center justify-between gap-3 rounded-xl bg-rose-50/60 px-3 py-2.5 ring-1 ring-rose-100">
                <div className="leading-tight">
                  <div className="text-sm font-medium">ยาความเสี่ยงสูง</div>
                  <div className="text-[11px] text-muted-foreground">High Alert Drug</div>
                </div>
                <Switch checked={f.highAlert} onCheckedChange={(v) => set("highAlert", v)} />
              </label>
              <label className="flex items-center justify-between gap-3 rounded-xl bg-violet-50/60 px-3 py-2.5 ring-1 ring-violet-100">
                <div className="leading-tight">
                  <div className="text-sm font-medium">ยาควบคุมพิเศษ</div>
                  <div className="text-[11px] text-muted-foreground">วัตถุออกฤทธิ์/ยาเสพติด</div>
                </div>
                <Switch checked={f.controlled} onCheckedChange={(v) => set("controlled", v)} />
              </label>
            </div>
            <Field label="รายละเอียดเพิ่มเติม" className={cn("col-span-2", isEdit && "lg:col-span-4")}>
              <Textarea rows={2} value={f.description} onChange={(e) => set("description", e.target.value)} />
            </Field>
            {!isEdit && (
              <div className="col-span-2 rounded-xl bg-secondary/60 p-3 ring-1 ring-indigo-100">
                <div className="mb-2 text-xs font-semibold text-secondary-foreground">ยอดเริ่มต้นในคลังหลัก (ไม่บังคับ)</div>
                <div className="grid grid-cols-[1fr_1.25fr_0.8fr] gap-2">
                  <Input placeholder="Lot No." value={initial.lotNo} onChange={(e) => setInitial({ ...initial, lotNo: e.target.value })} className="bg-white" />
                  <Input type="date" value={initial.expiryDate} onChange={(e) => setInitial({ ...initial, expiryDate: e.target.value })} className="bg-white" />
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
