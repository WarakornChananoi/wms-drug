"use client"

import { useMemo } from "react"
import { CheckedRow, defineMode, ImportDialog, type ImportMode } from "@/components/import/import-dialog"
import { useCurrent } from "@/hooks/use-current"
import { receiveStock, recordCount, setBranchItem } from "@/lib/actions"
import { addDaysIso, baht2, dateShort, num, todayIso } from "@/lib/format"
import { branchStock } from "@/lib/selectors"
import { guideSheet, parseDate, parseNumber, templateHeader, type FieldSpec, type RawRecord } from "@/lib/spreadsheet"
import { useDatabase, useDB } from "@/lib/store"
import type { Drug } from "@/lib/types"

const CODE: FieldSpec = { key: "code", label: "รหัสยา", required: true, hint: "รหัสยาตามหน้ารายการยา", width: 12 }
const NAME: FieldSpec = { key: "name", label: "ชื่อยา", hint: "ไว้อ้างอิงเท่านั้น ระบบไม่ได้ใช้ค่านี้", aliases: ["ชื่อสามัญ", "genericName"], width: 28 }

const RECEIVE_FIELDS: FieldSpec[] = [
  CODE,
  NAME,
  { key: "lotNo", label: "เลขล็อต", required: true, hint: "Lot No. ถ้าล็อตและวันหมดอายุตรงกับที่มีอยู่ จะรวมยอดเข้าล็อตเดิม", aliases: ["lot", "ล็อต"], width: 14 },
  { key: "expiryDate", label: "วันหมดอายุ", required: true, hint: "รูปแบบ ปปปป-ดด-วว เช่น 2027-12-31 หรือ วว/ดด/ปปปป (รองรับ พ.ศ.)", aliases: ["exp", "expiry"], width: 14 },
  { key: "qty", label: "จำนวนรับเข้า", required: true, hint: "จำนวนเต็มมากกว่า 0 ตามหน่วยนับของยา", aliases: ["จำนวน"], width: 14 },
  { key: "cost", label: "ต้นทุนต่อหน่วย", hint: "บาท (เว้นว่าง = ต้นทุนในข้อมูลยา)", aliases: ["ต้นทุน"], width: 14 },
  { key: "note", label: "หมายเหตุ", hint: "เช่น เลขที่ใบส่งของ / ผู้จำหน่าย", width: 24 },
]

const COUNT_FIELDS: FieldSpec[] = [
  CODE,
  NAME,
  { key: "unit", label: "หน่วย", hint: "ไว้อ้างอิงเท่านั้น", width: 10 },
  { key: "systemQty", label: "ยอดในระบบ", hint: "ไว้อ้างอิงเท่านั้น (ยอด ณ วันที่ดาวน์โหลดแบบฟอร์ม)", width: 12 },
  { key: "counted", label: "ยอดนับได้", required: true, hint: "จำนวนที่นับได้จริง เว้นว่าง = ไม่ได้นับ (ข้ามแถวนี้)", aliases: ["นับได้", "count"], width: 12 },
]

const SETTING_FIELDS: FieldSpec[] = [
  CODE,
  NAME,
  { key: "min", label: "จุดสั่งซื้อ (min)", required: true, hint: "ระดับต่ำสุดก่อนต้องเติมสต็อก", aliases: ["min", "จุดสั่งซื้อ"], width: 16 },
  { key: "max", label: "สต็อกสูงสุด (max)", required: true, hint: "ต้องไม่น้อยกว่า min", aliases: ["max", "สต็อกสูงสุด"], width: 16 },
  { key: "location", label: "ตำแหน่งจัดเก็บ", hint: "เช่น A-01-02 · ถ้ามีคอลัมน์นี้แต่เว้นว่าง = ล้างตำแหน่ง", aliases: ["ตำแหน่ง"], width: 16 },
]

type Receive = { drug: Drug; lotNo: string; expiryDate: string; qty: number; cost: number; note: string }
type Count = { drug: Drug; systemQty: number; counted: number }
type Setting = { drug: Drug; min: number; max: number; location: string }

type Num = { value: number; error?: undefined } | { value?: undefined; error: string }

const wholeNumber = (raw: string | undefined, label: string, { positive = false } = {}): Num => {
  const n = parseNumber(raw)
  if (n === null) return { error: `ไม่ได้กรอก${label}` }
  if (Number.isNaN(n) || !Number.isInteger(n) || n < 0 || (positive && n === 0)) return { error: `${label} "${raw}" ต้องเป็นจำนวนเต็ม${positive ? "มากกว่า 0" : "ไม่ติดลบ"}` }
  return { value: n }
}

function DrugCell({ drug }: { drug: Drug }) {
  return (
    <div className="leading-tight">
      <div className="font-medium">
        {drug.genericName} <span className="text-muted-foreground">{drug.strength}</span>
      </div>
      <div className="font-mono text-[11px] text-muted-foreground">{drug.code}</div>
    </div>
  )
}

export function StockImportDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const db = useDatabase()
  const commit = useDB((s) => s.commit)
  const { branch, pharmacy, user, isMain, can } = useCurrent()

  const modes = useMemo(() => {
    if (!branch) return []
    const b = branch
    const byCode = new Map(db.drugs.filter((d) => d.pharmacyId === pharmacy?.id && d.active).map((d) => [d.code.trim().toLowerCase(), d]))
    const rows = branchStock(db, b.id).sort((x, y) => x.drug.code.localeCompare(y.drug.code))
    const rowOf = new Map(rows.map((r) => [r.drug.id, r]))
    const slug = `${b.code}-${todayIso()}`

    /** resolves the drug code and rejects duplicates within the file */
    const lookup = (data: RawRecord, seen: Set<string> | null, row: number): { drug: Drug } | CheckedRow<never> => {
      const code = data.code?.trim()
      if (!code) return { row, cells: ["-"], error: "ไม่ได้กรอกรหัสยา" }
      const drug = byCode.get(code.toLowerCase())
      if (!drug) return { row, cells: [code], error: `ไม่พบรหัสยา ${code} ในรายการยา` }
      if (seen) {
        if (seen.has(drug.id)) return { row, cells: [code], error: `รหัสยา ${code} ซ้ำในไฟล์` }
        seen.add(drug.id)
      }
      return { drug }
    }

    const list: ImportMode<unknown>[] = []

    if (isMain && can("inventory.receive")) {
      list.push(
        defineMode<Receive>({
          value: "receive",
          label: "รับยาเข้าคลัง",
          description: "รับยาจากผู้จำหน่าย เข้าคลังกลาง ทีละล็อต พร้อมวันหมดอายุ",
          fields: RECEIVE_FIELDS,
          templateName: `แบบฟอร์มรับยาเข้าคลัง-${slug}`,
          previewHead: ["ยา", "ล็อต", "หมดอายุ", "จำนวน", "ต้นทุน/หน่วย", "มูลค่า"],
          template: () => {
            const sample = (rows.length ? rows.map((r) => r.drug) : [...byCode.values()]).slice(0, 3)
            return {
              data: {
                name: "รับยาเข้าคลัง",
                rows: [
                  templateHeader(RECEIVE_FIELDS),
                  ...sample.map((d, i) => [d.code, `${d.genericName} ${d.strength}`, `LOT-${todayIso().slice(2, 7).replace("-", "")}${String.fromCharCode(65 + i)}`, addDaysIso(540 + i * 90), (i + 1) * 100, d.cost, "INV-0001"]),
                ],
              },
              extra: [
                guideSheet(RECEIVE_FIELDS, [
                  "ลบแถวตัวอย่างออกก่อนนำเข้า แถวแรกต้องเป็นหัวคอลัมน์",
                  "ยาหนึ่งรายการรับได้หลายล็อต ให้กรอกแยกแถวละล็อต",
                  `ยาที่นำเข้าจะเข้าสต็อกของ ${b.name}`,
                ]),
                drugListSheet(),
              ],
            }
          },
          validate: (records) => {
            const today = todayIso()
            return records.map(({ row, data }): CheckedRow<Receive> => {
              const found = lookup(data, null, row)
              if (!("drug" in found)) return found
              const { drug } = found
              const errs: string[] = []
              const lotNo = data.lotNo?.trim() ?? ""
              if (!lotNo) errs.push("ไม่ได้กรอกเลขล็อต")
              const expiryDate = parseDate(data.expiryDate)
              if (!data.expiryDate) errs.push("ไม่ได้กรอกวันหมดอายุ")
              else if (!expiryDate) errs.push(`วันหมดอายุ "${data.expiryDate}" ไม่ถูกต้อง`)
              else if (expiryDate <= today) errs.push(`ยาหมดอายุแล้ว (${dateShort(expiryDate)})`)
              const qty = wholeNumber(data.qty, "จำนวนรับเข้า", { positive: true })
              if (qty.error !== undefined) errs.push(qty.error)
              let cost = drug.cost
              const c = parseNumber(data.cost)
              if (c !== null) {
                if (Number.isNaN(c) || c < 0) errs.push(`ต้นทุน "${data.cost}" ไม่ถูกต้อง`)
                else cost = c
              }
              if (errs.length) return { row, cells: [drug.code], error: errs.join(" · ") }
              const item: Receive = { drug, lotNo, expiryDate: expiryDate!, qty: qty.value!, cost, note: data.note?.trim() ?? "" }
              const exists = db.lots.some((l) => l.branchId === b.id && l.drugId === drug.id && l.lotNo === lotNo && l.expiryDate === item.expiryDate)
              return {
                row,
                item,
                tag: exists ? { label: "เพิ่มเข้าล็อตเดิม", tone: "update" } : { label: "ล็อตใหม่", tone: "new" },
                cells: [
                  <DrugCell key="d" drug={drug} />,
                  <span key="l" className="font-mono">{lotNo}</span>,
                  dateShort(item.expiryDate),
                  `${num(item.qty)} ${drug.unit}`,
                  baht2(cost),
                  baht2(cost * item.qty),
                ],
              }
            })
          },
          commit: (items) => {
            commit((d) => items.reduce((next, it) => receiveStock(next, { branchId: b.id, drugId: it.drug.id, lotNo: it.lotNo, expiryDate: it.expiryDate, qty: it.qty, cost: it.cost, note: it.note || "นำเข้าจากไฟล์" }, user.id), d))
            return `รับยาเข้าคลังแล้ว ${items.length} ล็อต · รวม ${num(items.reduce((s, i) => s + i.qty, 0))} หน่วย`
          },
        })
      )
    }

    if (!isMain && can("inventory.update")) {
      list.push(
        defineMode<Count>({
          value: "count",
          label: "ยอดนับสต็อก",
          description: "นำเข้ายอดนับจริง ระบบจะปรับยอดส่วนต่าง ให้อัตโนมัติ",
          fields: COUNT_FIELDS,
          templateName: `แบบฟอร์มนับสต็อก-${slug}`,
          previewHead: ["ยา", "ยอดในระบบ", "ยอดนับได้", "ส่วนต่าง"],
          template: () => ({
            data: {
              name: "นับสต็อก",
              rows: [templateHeader(COUNT_FIELDS), ...rows.map((r) => [r.drug.code, `${r.drug.genericName} ${r.drug.strength}`, r.drug.unit, r.qty, ""])],
            },
            extra: [
              guideSheet(COUNT_FIELDS, [
                `แบบฟอร์มนี้มีรายการยาทั้งหมดของ ${b.name} ณ วันที่ ${dateShort(todayIso())}`,
                "กรอกเฉพาะคอลัมน์ \"ยอดนับได้\" แถวที่เว้นว่างจะถูกข้าม",
                "ถ้านับได้น้อยกว่าระบบ จะตัดยอดจากล็อตที่หมดอายุก่อน (FEFO) · ถ้ามากกว่า จะเพิ่มเข้าล็อตล่าสุด",
              ]),
            ],
          }),
          validate: (records) => {
            const seen = new Set<string>()
            return records
              .filter((r) => r.data.counted !== undefined)
              .map(({ row, data }): CheckedRow<Count> => {
                const found = lookup(data, seen, row)
                if (!("drug" in found)) return found
                const { drug } = found
                const n = wholeNumber(data.counted, "ยอดนับได้")
                if (n.error !== undefined) return { row, cells: [drug.code], error: n.error }
                const systemQty = rowOf.get(drug.id)?.qty ?? 0
                const diff = n.value - systemQty
                return {
                  row,
                  item: { drug, systemQty, counted: n.value },
                  tag: diff === 0 ? { label: "ตรงกับระบบ", tone: "skip" } : { label: "ปรับยอด", tone: "update" },
                  cells: [
                    <DrugCell key="d" drug={drug} />,
                    `${num(systemQty)} ${drug.unit}`,
                    `${num(n.value)} ${drug.unit}`,
                    <span key="x" className={diff < 0 ? "font-medium text-rose-600" : diff > 0 ? "font-medium text-emerald-600" : "text-muted-foreground"}>
                      {diff > 0 ? "+" : ""}
                      {num(diff)}
                    </span>,
                  ],
                }
              })
          },
          commit: (items) => {
            commit((d) => recordCount(d, b.id, items.map((i) => ({ drugId: i.drug.id, counted: i.counted })), "นำเข้ายอดนับจากไฟล์", user.id))
            return `บันทึกยอดนับแล้ว · ปรับยอด ${items.length} รายการ`
          },
        })
      )
    }

    if (can("inventory.adjust")) {
      list.push(
        defineMode<Setting>({
          value: "settings",
          label: "ตั้งค่า min/max และตำแหน่ง",
          description: "กำหนดจุดสั่งซื้อ สต็อกสูงสุด และตำแหน่งจัดเก็บ ของสาขานี้",
          fields: SETTING_FIELDS,
          templateName: `แบบฟอร์มตั้งค่าสต็อก-${slug}`,
          previewHead: ["ยา", "min", "max", "ตำแหน่ง"],
          template: () => ({
            data: {
              name: "ตั้งค่าสต็อก",
              rows: [templateHeader(SETTING_FIELDS), ...rows.map((r) => [r.drug.code, `${r.drug.genericName} ${r.drug.strength}`, r.min, r.max, r.item?.location ?? ""])],
            },
            extra: [
              guideSheet(SETTING_FIELDS, [
                `แบบฟอร์มนี้มีค่าปัจจุบันของ ${b.name} แก้ไขเฉพาะช่องที่ต้องการแล้วนำเข้า`,
                "แถวที่ค่าไม่เปลี่ยนจะถูกข้าม · เพิ่มแถวยาที่ยังไม่มีในสาขาได้ (ดูรหัสในชีตรายการยา)",
              ]),
              drugListSheet(),
            ],
          }),
          validate: (records, present) => {
            const seen = new Set<string>()
            return records.map(({ row, data }): CheckedRow<Setting> => {
              const found = lookup(data, seen, row)
              if (!("drug" in found)) return found
              const { drug } = found
              const min = wholeNumber(data.min, "min")
              const max = wholeNumber(data.max, "max")
              const errs = [min.error, max.error].filter((e): e is string => !!e)
              if (!errs.length && max.value! < min.value!) errs.push("max ต้องไม่น้อยกว่า min")
              if (errs.length) return { row, cells: [drug.code], error: errs.join(" · ") }
              const cur = rowOf.get(drug.id)
              const location = present.has("location") ? (data.location?.trim() ?? "") : (cur?.item?.location ?? "")
              const same = cur?.item && cur.item.min === min.value && cur.item.max === max.value && cur.item.location === location
              return {
                row,
                item: { drug, min: min.value!, max: max.value!, location },
                tag: same ? { label: "ไม่เปลี่ยนแปลง", tone: "skip" } : cur?.item ? { label: "แก้ไข", tone: "update" } : { label: "เพิ่มในสาขา", tone: "new" },
                cells: [
                  <DrugCell key="d" drug={drug} />,
                  <Change key="min" from={cur?.item?.min} to={min.value!} />,
                  <Change key="max" from={cur?.item?.max} to={max.value!} />,
                  <Change key="loc" from={cur?.item?.location} to={location} />,
                ],
              }
            })
          },
          commit: (items) => {
            commit((d) => items.reduce((next, it) => setBranchItem(next, b.id, it.drug.id, { min: it.min, max: it.max, location: it.location }), d))
            return `บันทึกการตั้งค่าสต็อกแล้ว ${items.length} รายการ`
          },
        })
      )
    }
    return list

    function drugListSheet() {
      return {
        name: "รายการยา",
        rows: [
          ["รหัสยา", "ชื่อสามัญ", "ชื่อภาษาไทย", "ความแรง", "หน่วยนับ", "ต้นทุนต่อหน่วย"],
          ...[...byCode.values()].sort((x, y) => x.code.localeCompare(y.code)).map((d) => [d.code, d.genericName, d.thaiName, d.strength, d.unit, d.cost]),
        ],
        widths: [12, 28, 24, 14, 10, 14],
      }
    }
  }, [db, branch, pharmacy?.id, user.id, isMain, can, commit])

  if (!branch) return null
  return (
    <ImportDialog
      open={open}
      onOpenChange={onOpenChange}
      title="นำเข้าสต็อกยาจากไฟล์"
      description={`นำเข้าข้อมูลสต็อกของ ${branch.name} จากไฟล์ CSV หรือ Excel`}
      modes={modes}
    />
  )
}

function Change({ from, to }: { from: string | number | undefined; to: string | number }) {
  const show = (v: string | number | undefined) => (v === undefined || v === "" ? "–" : typeof v === "number" ? num(v) : v)
  if (from === to) return <span className="text-muted-foreground">{show(to)}</span>
  return (
    <span>
      {from !== undefined && <span className="text-muted-foreground line-through">{show(from)}</span>} <b>{show(to)}</b>
    </span>
  )
}
