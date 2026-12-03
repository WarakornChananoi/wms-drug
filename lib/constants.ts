import type {
  CategoryKey,
  DosageForm,
  Permission,
  ReqStatus,
  StorageCondition,
  TxType,
} from "./types"

export const CATEGORIES: Record<CategoryKey, { label: string; color: string }> = {
  analgesic: { label: "ยาแก้ปวด/ลดไข้", color: "#f97316" },
  antibiotic: { label: "ยาปฏิชีวนะ", color: "#ef4444" },
  antidiabetic: { label: "ยาเบาหวาน", color: "#8b5cf6" },
  cardiovascular: { label: "ยาหัวใจและหลอดเลือด", color: "#ec4899" },
  lipid: { label: "ยาลดไขมัน", color: "#f59e0b" },
  respiratory: { label: "ยาระบบทางเดินหายใจ", color: "#0ea5e9" },
  gastro: { label: "ยาระบบทางเดินอาหาร", color: "#14b8a6" },
  anticoagulant: { label: "ยาต้านการแข็งตัวของเลือด", color: "#dc2626" },
  vitamin: { label: "วิตามิน/เกลือแร่", color: "#eab308" },
  derm: { label: "ยาภายนอก/ผิวหนัง", color: "#10b981" },
  eye: { label: "ยาตา/หู", color: "#06b6d4" },
  hormone: { label: "ฮอร์โมน/สเตียรอยด์", color: "#a855f7" },
  cns: { label: "ยาระบบประสาท/จิตเวช", color: "#6366f1" },
  fluid: { label: "สารน้ำ/IV", color: "#3b82f6" },
  emergency: { label: "ยาฉุกเฉิน", color: "#e11d48" },
  antihistamine: { label: "ยาแก้แพ้", color: "#84cc16" },
}

export const FORMS: Record<DosageForm, { label: string; unit: string }> = {
  tablet: { label: "ยาเม็ด", unit: "เม็ด" },
  capsule: { label: "แคปซูล", unit: "แคปซูล" },
  syrup: { label: "ยาน้ำ", unit: "ขวด" },
  injection: { label: "ยาฉีด", unit: "ขวด" },
  cream: { label: "ครีม/ขี้ผึ้ง", unit: "หลอด" },
  drops: { label: "ยาหยอด", unit: "ขวด" },
  inhaler: { label: "ยาพ่น", unit: "หลอด" },
  iv: { label: "สารน้ำ IV", unit: "ถุง" },
  sachet: { label: "ผงซอง", unit: "ซอง" },
  suppository: { label: "ยาเหน็บ", unit: "แท่ง" },
  patch: { label: "แผ่นแปะ", unit: "แผ่น" },
  pen: { label: "ปากกาฉีดยา", unit: "ปากกา" },
}

export const STORAGE: Record<StorageCondition, { label: string; hint: string }> = {
  room: { label: "อุณหภูมิห้อง", hint: "ไม่เกิน 30°C" },
  cold: { label: "ตู้เย็น", hint: "2–8°C" },
  controlled: { label: "ตู้ยาควบคุม", hint: "ล็อกกุญแจ ทะเบียนควบคุม" },
}

export const TX_TYPES: Record<TxType, { label: string; color: string }> = {
  receive: { label: "รับเข้าจากผู้จำหน่าย", color: "#22c55e" },
  transfer_in: { label: "รับโอนจากคลัง", color: "#0ea5e9" },
  transfer_out: { label: "โอนออกไปสาขา", color: "#8b5cf6" },
  dispense: { label: "จ่ายยา/ใช้ยา", color: "#f97316" },
  adjust: { label: "ปรับปรุงยอด", color: "#64748b" },
  dispose: { label: "ตัดจำหน่าย/ทำลาย", color: "#ef4444" },
}

export const REQ_STATUS: Record<
  ReqStatus,
  { label: string; className: string; dot: string }
> = {
  pending: { label: "รออนุมัติ", className: "bg-amber-50 text-amber-700 ring-amber-200", dot: "bg-amber-500" },
  approved: { label: "อนุมัติแล้ว", className: "bg-indigo-50 text-indigo-700 ring-indigo-200", dot: "bg-indigo-500" },
  shipped: { label: "กำลังจัดส่ง", className: "bg-sky-50 text-sky-700 ring-sky-200", dot: "bg-sky-500" },
  received: { label: "รับของแล้ว", className: "bg-emerald-50 text-emerald-700 ring-emerald-200", dot: "bg-emerald-500" },
  rejected: { label: "ไม่อนุมัติ", className: "bg-rose-50 text-rose-700 ring-rose-200", dot: "bg-rose-500" },
  cancelled: { label: "ยกเลิก", className: "bg-slate-100 text-slate-600 ring-slate-200", dot: "bg-slate-400" },
}

export type StockStatus = "out" | "critical" | "low" | "healthy" | "over"

export const STOCK_STATUS: Record<
  StockStatus,
  { label: string; className: string; dot: string; bar: string }
> = {
  out: { label: "หมดสต็อก", className: "bg-slate-100 text-slate-700 ring-slate-200", dot: "bg-slate-500", bar: "bg-slate-400" },
  critical: { label: "วิกฤต", className: "bg-rose-50 text-rose-700 ring-rose-200", dot: "bg-rose-500", bar: "bg-rose-500" },
  low: { label: "ใกล้หมด", className: "bg-amber-50 text-amber-700 ring-amber-200", dot: "bg-amber-500", bar: "bg-amber-400" },
  healthy: { label: "ปกติ", className: "bg-emerald-50 text-emerald-700 ring-emerald-200", dot: "bg-emerald-500", bar: "bg-emerald-500" },
  over: { label: "เกินสต็อก", className: "bg-sky-50 text-sky-700 ring-sky-200", dot: "bg-sky-500", bar: "bg-sky-400" },
}

export const PERMISSION_GROUPS: {
  label: string
  items: { key: Permission; label: string; hint?: string }[]
}[] = [
  {
    label: "ภาพรวม",
    items: [
      { key: "dashboard.view", label: "ดูแดชบอร์ด" },
      { key: "monitor.view", label: "ดูแผนที่ติดตามเครือข่าย", hint: "Network monitor" },
      { key: "alert.view", label: "ดูการแจ้งเตือน" },
    ],
  },
  {
    label: "รายการยา",
    items: [
      { key: "drug.view", label: "ดูรายการยา" },
      { key: "drug.create", label: "เพิ่มรายการยา" },
      { key: "drug.edit", label: "แก้ไขรายการยา" },
      { key: "drug.delete", label: "ลบรายการยา" },
    ],
  },
  {
    label: "คลังยา",
    items: [
      { key: "inventory.view", label: "ดูสต็อกยา" },
      { key: "inventory.receive", label: "รับยาเข้าคลังจากผู้จำหน่าย" },
      { key: "inventory.adjust", label: "ปรับปรุงยอด/ตัดจำหน่าย" },
      { key: "inventory.update", label: "อัปเดตสต็อกสาขา", hint: "บันทึกการจ่ายยา/นับสต็อก" },
    ],
  },
  {
    label: "ใบเบิกยา",
    items: [
      { key: "requisition.view", label: "ดูใบเบิกยา" },
      { key: "requisition.create", label: "สร้างใบเบิกยา" },
      { key: "requisition.approve", label: "อนุมัติ/ไม่อนุมัติใบเบิก" },
      { key: "requisition.ship", label: "จัดส่งยาตามใบเบิก" },
      { key: "requisition.receive", label: "รับยาเข้าสาขา" },
    ],
  },
  {
    label: "รายงาน",
    items: [
      { key: "report.view", label: "ดูรายงาน" },
      { key: "report.export", label: "ส่งออกรายงาน (CSV/PDF)" },
    ],
  },
  {
    label: "ผู้ดูแลระบบ",
    items: [
      { key: "branch.manage", label: "จัดการสาขา" },
      { key: "pharmacy.manage", label: "จัดการร้านยา (ทุกร้าน)" },
      { key: "user.manage", label: "จัดการผู้ใช้งาน" },
      { key: "role.manage", label: "จัดการบทบาทและสิทธิ์" },
      { key: "settings.manage", label: "ตั้งค่าระบบ/รีเซ็ตข้อมูล" },
    ],
  },
]

export const ALL_PERMISSIONS: Permission[] = PERMISSION_GROUPS.flatMap((g) =>
  g.items.map((i) => i.key)
)

export const ROLE_SCOPE: Record<"system" | "pharmacy" | "branch", string> = {
  system: "ทั้งระบบ",
  pharmacy: "ทั้งร้านยา",
  branch: "เฉพาะสาขา",
}
