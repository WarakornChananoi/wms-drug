"use client"

import { useMemo } from "react"
import { CheckedRow, defineMode, ImportDialog } from "@/components/import/import-dialog"
import { useCurrent } from "@/hooks/use-current"
import { addDrug, updateDrug, type DrugInput } from "@/lib/actions"
import { CATEGORIES, FORMS, STORAGE } from "@/lib/constants"
import { baht2 } from "@/lib/format"
import { guideSheet, parseBool, parseEnum, parseNumber, templateHeader, type FieldSpec, type RawRecord } from "@/lib/spreadsheet"
import { useDatabase, useDB } from "@/lib/store"
import type { Drug } from "@/lib/types"

const SWATCHES = ["#60a5fa", "#818cf8", "#a78bfa", "#f472b6", "#f87171", "#fb923c", "#fbbf24", "#34d399", "#2dd4bf", "#38bdf8"]

const FIELDS: FieldSpec[] = [
  { key: "code", label: "รหัสยา", required: true, hint: "รหัสไม่ซ้ำกันในร้านยา ถ้ารหัสนี้มีอยู่แล้ว ระบบจะแก้ไขข้อมูลยาเดิม (ช่องที่เว้นว่างจะคงค่าเดิม)", width: 12 },
  { key: "genericName", label: "ชื่อสามัญ", required: true, hint: "ชื่อยาภาษาอังกฤษ เช่น Paracetamol", width: 22 },
  { key: "thaiName", label: "ชื่อภาษาไทย", width: 20 },
  { key: "category", label: "หมวดยา", required: true, hint: "ชื่อหมวดหรือรหัสหมวด ดูชีต \"ค่าที่ใช้ได้\"", width: 22 },
  { key: "form", label: "รูปแบบยา", required: true, hint: "ชื่อรูปแบบหรือรหัส ดูชีต \"ค่าที่ใช้ได้\"", width: 14 },
  { key: "strength", label: "ความแรง", required: true, hint: "เช่น 500 mg, 100 IU/mL", width: 14 },
  { key: "unit", label: "หน่วยนับ", hint: "เว้นว่าง = หน่วยมาตรฐานของรูปแบบยา เช่น ยาเม็ด → เม็ด" },
  { key: "packSize", label: "ขนาดบรรจุ", hint: "จำนวนหน่วยต่อแพ็ก (ค่าเริ่มต้น 100)" },
  { key: "packUnit", label: "หน่วยบรรจุ", hint: "เช่น กล่อง, กระปุก (ค่าเริ่มต้น กล่อง)" },
  { key: "cost", label: "ต้นทุนต่อหน่วย", required: true, hint: "บาท ตัวเลขเท่านั้น", aliases: ["ต้นทุน"] },
  { key: "price", label: "ราคาขายต่อหน่วย", hint: "บาท (เว้นว่าง = เท่ากับต้นทุน)", aliases: ["ราคาขาย", "ราคา"] },
  { key: "reorderPoint", label: "จุดสั่งซื้อ", hint: "ระดับต่ำสุดของสาขาย่อย (ค่าเริ่มต้น 50) คลังกลางใช้ ×5" },
  { key: "maxStock", label: "สต็อกสูงสุด", hint: "ต้องไม่น้อยกว่าจุดสั่งซื้อ (ค่าเริ่มต้น 150)" },
  { key: "storage", label: "การจัดเก็บ", hint: "อุณหภูมิห้อง / ตู้เย็น / ตู้ยาควบคุม (ค่าเริ่มต้น อุณหภูมิห้อง)", width: 14 },
  { key: "highAlert", label: "High Alert", hint: "ใช่ / ไม่ใช่ (หรือ Y/N, 1/0)", aliases: ["highalertdrug", "ยาความเสี่ยงสูง"] },
  { key: "controlled", label: "ยาควบคุม", hint: "ใช่ / ไม่ใช่ (หรือ Y/N, 1/0)" },
  { key: "manufacturer", label: "ผู้ผลิต", width: 18 },
  { key: "barcode", label: "บาร์โค้ด", width: 16 },
  { key: "description", label: "รายละเอียด", width: 30, aliases: ["หมายเหตุ"] },
]

type Item = { kind: "new"; input: DrugInput } | { kind: "update"; id: string; name: string; patch: Partial<Drug> }

export function DrugImportDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const db = useDatabase()
  const commit = useDB((s) => s.commit)
  const { pharmacy, user } = useCurrent()

  const modes = useMemo(() => {
    const existing = new Map(db.drugs.filter((d) => d.pharmacyId === pharmacy?.id && d.active).map((d) => [d.code.trim().toLowerCase(), d]))

    const validateRow = (r: RawRecord, seen: Set<string>): { item: Item } | { error: string } => {
      const code = r.code?.trim()
      if (!code) return { error: "ไม่ได้กรอกรหัสยา" }
      const key = code.toLowerCase()
      if (seen.has(key)) return { error: `รหัสยา ${code} ซ้ำในไฟล์` }
      seen.add(key)
      const cur = existing.get(key)

      const p: Partial<Drug> = {}
      const errs: string[] = []
      const text = (k: "genericName" | "thaiName" | "strength" | "unit" | "packUnit" | "manufacturer" | "barcode" | "description") => {
        if (r[k] !== undefined) p[k] = r[k].trim()
      }
      ;(["genericName", "thaiName", "strength", "unit", "packUnit", "manufacturer", "barcode", "description"] as const).forEach(text)
      if (r.category !== undefined) {
        const v = parseEnum(r.category, CATEGORIES)
        if (v) p.category = v
        else errs.push(`หมวดยา "${r.category}" ไม่ถูกต้อง`)
      }
      if (r.form !== undefined) {
        const v = parseEnum(r.form, FORMS)
        if (v) p.form = v
        else errs.push(`รูปแบบยา "${r.form}" ไม่ถูกต้อง`)
      }
      if (r.storage !== undefined) {
        const v = parseEnum(r.storage, STORAGE)
        if (v) p.storage = v
        else errs.push(`การจัดเก็บ "${r.storage}" ไม่ถูกต้อง`)
      }
      for (const k of ["cost", "price"] as const) {
        const n = parseNumber(r[k])
        if (n === null) continue
        if (Number.isNaN(n) || n < 0) errs.push(`${k === "cost" ? "ต้นทุน" : "ราคาขาย"} "${r[k]}" ไม่ถูกต้อง`)
        else p[k] = n
      }
      for (const [k, label] of [["packSize", "ขนาดบรรจุ"], ["reorderPoint", "จุดสั่งซื้อ"], ["maxStock", "สต็อกสูงสุด"]] as const) {
        const n = parseNumber(r[k])
        if (n === null) continue
        if (Number.isNaN(n) || n < 0 || !Number.isInteger(n) || (k === "packSize" && n === 0)) errs.push(`${label} "${r[k]}" ต้องเป็นจำนวนเต็มบวก`)
        else p[k] = n
      }
      for (const [k, label] of [["highAlert", "High Alert"], ["controlled", "ยาควบคุม"]] as const) {
        if (r[k] === undefined) continue
        const b = parseBool(r[k])
        if (b === null) errs.push(`${label} "${r[k]}" ต้องเป็น ใช่/ไม่ใช่`)
        else p[k] = b
      }
      if (errs.length) return { error: errs.join(" · ") }

      if (cur) {
        const merged = { ...cur, ...p }
        if (merged.maxStock < merged.reorderPoint) return { error: "สต็อกสูงสุดน้อยกว่าจุดสั่งซื้อ" }
        const patch = Object.fromEntries(Object.entries(p).filter(([k, v]) => cur[k as keyof Drug] !== v)) as Partial<Drug>
        return { item: { kind: "update", id: cur.id, name: cur.genericName, patch } }
      }

      const missing = [!p.genericName && "ชื่อสามัญ", !p.category && "หมวดยา", !p.form && "รูปแบบยา", !p.strength && "ความแรง", p.cost === undefined && "ต้นทุน"].filter(Boolean)
      if (missing.length) return { error: `ยาใหม่ต้องกรอก ${missing.join(", ")}` }
      const input: DrugInput = {
        code,
        genericName: p.genericName!,
        thaiName: p.thaiName ?? "",
        category: p.category!,
        form: p.form!,
        strength: p.strength!,
        unit: p.unit || FORMS[p.form!].unit,
        packSize: p.packSize ?? 100,
        packUnit: p.packUnit || "กล่อง",
        cost: p.cost!,
        price: p.price ?? p.cost!,
        reorderPoint: p.reorderPoint ?? 50,
        maxStock: p.maxStock ?? Math.max(150, (p.reorderPoint ?? 50) * 3),
        storage: p.storage ?? (p.controlled ? "controlled" : "room"),
        highAlert: p.highAlert ?? false,
        controlled: p.controlled ?? false,
        manufacturer: p.manufacturer ?? "",
        barcode: p.barcode ?? "",
        color: SWATCHES[seen.size % SWATCHES.length],
        image: null,
        description: p.description ?? "",
      }
      if (input.maxStock < input.reorderPoint) return { error: "สต็อกสูงสุดน้อยกว่าจุดสั่งซื้อ" }
      return { item: { kind: "new", input } }
    }

    return [
      defineMode<Item>({
        value: "drugs",
        label: "รายการยา",
        description: "เพิ่มยาใหม่ หรือแก้ไขยาเดิม ตามรหัสยา",
        fields: FIELDS,
        templateName: "แบบฟอร์มนำเข้ารายการยา",
        previewHead: ["ยา", "หมวด / รูปแบบ", "ต้นทุน / ราคา", "รายละเอียด"],
        template: () => ({
          data: {
            name: "รายการยา",
            rows: [
              templateHeader(FIELDS),
              ["D-9001", "Paracetamol", "พาราเซตามอล", CATEGORIES.analgesic.label, FORMS.tablet.label, "500 mg", "เม็ด", 1000, "กระปุก", 0.35, 1, 200, 1000, STORAGE.room.label, "ไม่ใช่", "ไม่ใช่", "ผู้ผลิตตัวอย่าง", "8850000000017", "บรรเทาปวด ลดไข้"],
              ["D-9002", "Insulin glargine", "อินซูลิน กลาร์จีน", CATEGORIES.antidiabetic.label, FORMS.pen.label, "100 IU/mL", "", 5, "กล่อง", 380, 450, 10, 40, STORAGE.cold.label, "ใช่", "ไม่ใช่", "ผู้ผลิตตัวอย่าง", "", "เก็บในตู้เย็น 2–8°C ห้ามแช่แข็ง"],
            ],
          },
          extra: [
            guideSheet(FIELDS, [
              "ลบแถวตัวอย่างออกก่อนนำเข้า แถวแรกต้องเป็นหัวคอลัมน์",
              "รหัสยาที่มีอยู่แล้ว = แก้ไขข้อมูลยาเดิม ช่องที่เว้นว่างจะคงค่าเดิม · รหัสใหม่ = เพิ่มยาใหม่",
              "ยาใหม่จะถูกเพิ่มในรายการตั้งค่าของคลังกลางโดยอัตโนมัติ (ยอดคงเหลือเริ่มต้น 0 นำเข้าสต็อกได้ที่หน้าสต็อกยา)",
            ]),
            {
              name: "ค่าที่ใช้ได้",
              rows: [
                ["หมวดยา", "รหัสหมวด", "", "รูปแบบยา", "รหัสรูปแบบ", "หน่วยมาตรฐาน", "", "การจัดเก็บ", "รหัส", "", "ใช่/ไม่ใช่"],
                ...Array.from({ length: Math.max(Object.keys(CATEGORIES).length, Object.keys(FORMS).length) }, (_, i) => {
                  const c = Object.entries(CATEGORIES)[i]
                  const f = Object.entries(FORMS)[i]
                  const s = Object.entries(STORAGE)[i]
                  const b = [["ใช่ / Y / 1"], ["ไม่ใช่ / N / 0"]][i]
                  return [c?.[1].label ?? "", c?.[0] ?? "", "", f?.[1].label ?? "", f?.[0] ?? "", f?.[1].unit ?? "", "", s?.[1].label ?? "", s?.[0] ?? "", "", b?.[0] ?? ""]
                }),
              ],
              widths: [26, 16, 3, 16, 14, 14, 3, 16, 12, 3, 16],
            },
          ],
        }),
        validate: (records) => {
          const seen = new Set<string>()
          return records.map(({ row, data }): CheckedRow<Item> => {
            const label = data.code || "-"
            const res = validateRow(data, seen)
            if ("error" in res) return { row, cells: [label], error: res.error }
            const it = res.item
            if (it.kind === "new") {
              const d = it.input
              return {
                row,
                item: it,
                tag: { label: "เพิ่มใหม่", tone: "new" },
                cells: [
                  <Name key="n" code={d.code} name={`${d.genericName} ${d.strength}`} />,
                  `${CATEGORIES[d.category].label} · ${FORMS[d.form].label}`,
                  `${baht2(d.cost)} / ${baht2(d.price)}`,
                  [d.highAlert && "High Alert", d.controlled && "ยาควบคุม", STORAGE[d.storage].label].filter(Boolean).join(" · "),
                ],
              }
            }
            const changed = Object.keys(it.patch)
            return {
              row,
              item: it,
              tag: changed.length ? { label: "แก้ไข", tone: "update" } : { label: "ไม่เปลี่ยนแปลง", tone: "skip" },
              cells: [
                <Name key="n" code={data.code} name={it.name} />,
                it.patch.category || it.patch.form ? `${it.patch.category ? CATEGORIES[it.patch.category].label : "–"} · ${it.patch.form ? FORMS[it.patch.form].label : "–"}` : "–",
                it.patch.cost !== undefined || it.patch.price !== undefined ? `${it.patch.cost !== undefined ? baht2(it.patch.cost) : "–"} / ${it.patch.price !== undefined ? baht2(it.patch.price) : "–"}` : "–",
                changed.length ? `แก้ไข ${changed.length} ช่อง: ${changed.map((k) => FIELDS.find((f) => f.key === k)?.label ?? k).join(", ")}` : "ข้อมูลเหมือนเดิม",
              ],
            }
          })
        },
        commit: (items) => {
          if (!pharmacy) throw new Error("ยังไม่ได้เลือกร้านยา")
          let added = 0
          let updated = 0
          commit((d) => {
            let next = d
            for (const it of items) {
              if (it.kind === "new") {
                next = addDrug(next, pharmacy.id, it.input, null, user.id)[0]
                added++
              } else {
                next = updateDrug(next, it.id, it.patch)
                updated++
              }
            }
            return next
          })
          return `นำเข้ารายการยาแล้ว · เพิ่มใหม่ ${added} · แก้ไข ${updated} รายการ`
        },
      }),
    ]
  }, [db, pharmacy, user.id, commit])

  return (
    <ImportDialog
      open={open}
      onOpenChange={onOpenChange}
      title="นำเข้ารายการยาจากไฟล์"
      description="นำเข้าข้อมูลยาจากไฟล์ CSV หรือ Excel · ข้อมูลยาใช้ร่วมกัน ทุกสาขาในร้านยา"
      modes={modes}
    />
  )
}

function Name({ code, name }: { code: string; name: string }) {
  return (
    <div className="leading-tight">
      <div className="font-medium">{name}</div>
      <div className="font-mono text-[11px] text-muted-foreground">{code}</div>
    </div>
  )
}
