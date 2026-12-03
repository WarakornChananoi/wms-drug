const nf = new Intl.NumberFormat("th-TH")
const nf1 = new Intl.NumberFormat("th-TH", { maximumFractionDigits: 1 })
const cf = new Intl.NumberFormat("th-TH", { style: "currency", currency: "THB", maximumFractionDigits: 0 })
const cf2 = new Intl.NumberFormat("th-TH", { style: "currency", currency: "THB", minimumFractionDigits: 2, maximumFractionDigits: 2 })

export const num = (n: number) => nf.format(Math.round(n))
export const num1 = (n: number) => nf1.format(n)
export const baht = (n: number) => cf.format(n)
export const baht2 = (n: number) => cf2.format(n)

export function compactBaht(n: number) {
  if (Math.abs(n) >= 1_000_000) return `฿${nf1.format(n / 1_000_000)}M`
  if (Math.abs(n) >= 1_000) return `฿${nf1.format(n / 1_000)}K`
  return `฿${nf.format(Math.round(n))}`
}

function toDate(v: string | Date) {
  if (v instanceof Date) return v
  return new Date(v.length === 10 ? `${v}T00:00:00` : v)
}

/** 2 ธ.ค. 69 */
export function dateShort(v: string | Date) {
  return toDate(v).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit" })
}
/** 2 ธ.ค. 2569 */
export function dateMed(v: string | Date) {
  return toDate(v).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "numeric" })
}
/** 2 ธ.ค. 69 14:30 */
export function dateTime(v: string | Date) {
  const d = toDate(v)
  return `${dateShort(d)} ${d.toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" })}`
}
export function time(v: string | Date) {
  return toDate(v).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" })
}
/** 2 ธ.ค. */
export function dayMonth(v: string | Date) {
  return toDate(v).toLocaleDateString("th-TH", { day: "numeric", month: "short" })
}

export function timeAgo(v: string | Date, now = new Date()) {
  const diff = (now.getTime() - toDate(v).getTime()) / 1000
  if (diff < 60) return "เมื่อสักครู่"
  if (diff < 3600) return `${Math.floor(diff / 60)} นาทีที่แล้ว`
  if (diff < 86400) return `${Math.floor(diff / 3600)} ชั่วโมงที่แล้ว`
  if (diff < 86400 * 30) return `${Math.floor(diff / 86400)} วันที่แล้ว`
  return dateShort(v)
}

export function initials(name: string) {
  const clean = name.replace(/^(ภก\.|ภญ\.|นาย|นางสาว|นาง|ดร\.)/, "").trim()
  return clean.slice(0, 2)
}

export function todayIso() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}

export function addDaysIso(days: number) {
  const d = new Date(Date.now() + days * 86400000)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}
