/**
 * Display helpers derived from the free-text drug fields of the drug list file.
 */
import type { Drug } from "./types"

/** illustration kinds drawn by components/drug/drug-illustration */
export type FormKind =
  | "tablet"
  | "capsule"
  | "syrup"
  | "injection"
  | "cream"
  | "drops"
  | "inhaler"
  | "iv"
  | "sachet"
  | "suppository"
  | "patch"
  | "pen"

/** keyword → kind, checked in order (more specific words first) */
const FORM_RULES: [RegExp, FormKind][] = [
  [/หยอด|สำหรับตา|drop/i, "drops"],
  [/พ่น|สูด|inhal|spray/i, "inhaler"],
  [/ฉีด|inject|amp/i, "injection"],
  [/ครีม|เจล|ขี้ผึ้ง|โลชั่น|ทา|แชมพู|เครื่องสำอาง|cream|gel|oint|lotion/i, "cream"],
  [/เหน็บ|suppos/i, "suppository"],
  [/แผ่นแปะ|patch|plaster/i, "patch"],
  [/ผง|ซอง|ฟู่|powder|sachet/i, "sachet"],
  [/แคปซูล|capsule|cap\b/i, "capsule"],
  [/น้ำเกลือ|iv\b/i, "iv"],
  [/น้ำ|syrup|susp|sol/i, "syrup"],
  [/ปากกา|pen\b/i, "pen"],
  [/เม็ด|อม|tab/i, "tablet"],
]

export function formKind(form: string, unit = ""): FormKind {
  for (const [re, kind] of FORM_RULES) if (re.test(form)) return kind
  if (/ขวด/.test(unit)) return "syrup"
  if (/หลอด/.test(unit)) return "cream"
  if (/ซอง/.test(unit)) return "sachet"
  return "tablet"
}

const PALETTE = [
  "#60a5fa",
  "#f97316",
  "#8b5cf6",
  "#ec4899",
  "#14b8a6",
  "#f59e0b",
  "#0ea5e9",
  "#10b981",
  "#ef4444",
  "#6366f1",
  "#84cc16",
  "#06b6d4",
]

/** stable accent color per drug (no color is stored in the drug list) */
export function drugColor(d: Pick<Drug, "code">): string {
  let h = 0
  for (const ch of d.code) h = (h * 31 + ch.charCodeAt(0)) | 0
  return PALETTE[Math.abs(h) % PALETTE.length]
}

/** main display name: the trade name (always present in the drug list) */
export function drugName(d: Pick<Drug, "tradeName" | "genericName">): string {
  return d.tradeName || d.genericName
}

/** secondary line: generic name, else drug type */
export function drugSub(d: Pick<Drug, "genericName" | "drugType" | "tradeName">): string {
  if (d.genericName && d.genericName !== d.tradeName) return d.genericName
  return d.drugType
}

/** text searched by the drug filters */
export function drugSearchText(d: Drug): string {
  return `${d.code} ${d.tradeName} ${d.genericName} ${d.drugType} ${d.barcode}`.toLowerCase()
}

/** label of a price unit: "" is the drug's base unit */
export function uomLabel(d: Pick<Drug, "unit"> | undefined, uom: string): string {
  return uom || d?.unit || "หน่วย"
}
