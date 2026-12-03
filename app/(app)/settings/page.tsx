"use client"

import { useEffect, useRef, useState } from "react"
import { BellRing, Database as DbIcon, FileJson, FileSpreadsheet, HardDrive, RotateCcw, Save, Upload, type LucideIcon } from "lucide-react"
import { toast } from "sonner"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Forbidden, MeterBar, PageHeader, Panel } from "@/components/app/bits"
import { useCurrent } from "@/hooks/use-current"
import { updateSettings } from "@/lib/actions"
import { csvToDatabase, databaseToCsv, downloadText } from "@/lib/backup-csv"
import { dateTime, num, todayIso } from "@/lib/format"
import { DB_VERSION } from "@/lib/seed"
import { storageUsage, useDatabase, useDB } from "@/lib/store"
import type { Database } from "@/lib/types"

function bytes(n: number) {
  if (n >= 1024 ** 3) return `${(n / 1024 ** 3).toFixed(1)} GB`
  return `${(n / 1024 / 1024).toFixed(2)} MB`
}

export default function SettingsPage() {
  const { can } = useCurrent()
  if (!can("settings.manage")) return <Forbidden />
  return <Settings />
}

function Settings() {
  const db = useDatabase()
  const commit = useDB((s) => s.commit)
  const replace = useDB((s) => s.replace)
  const reset = useDB((s) => s.reset)
  const [warn, setWarn] = useState(String(db.settings.expiryWarnDays))
  const [crit, setCrit] = useState(String(db.settings.expiryCriticalDays))
  const [stale, setStale] = useState(String(db.settings.staleUpdateDays))
  const [confirmReset, setConfirmReset] = useState(false)
  const [pending, setPending] = useState<Database | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const [usage, setUsage] = useState<{ used: number; quota: number } | null>(null)

  // re-measure after changes have been written (saves are debounced)
  useEffect(() => {
    let alive = true
    const t = setTimeout(() => {
      storageUsage()
        .then((u) => alive && setUsage(u))
        .catch(() => {})
    }, 500)
    return () => {
      alive = false
      clearTimeout(t)
    }
  }, [db])

  const w = Math.round(Number(warn))
  const c = Math.round(Number(crit))
  const s = Math.round(Number(stale))
  const valid = w > 0 && c > 0 && c <= w && s > 0
  const dirty = w !== db.settings.expiryWarnDays || c !== db.settings.expiryCriticalDays || s !== db.settings.staleUpdateDays

  const counts = [
    { label: "ร้านยา", v: db.pharmacies.length },
    { label: "สาขา", v: db.branches.length },
    { label: "รายการยา", v: db.drugs.length },
    { label: "ล็อตยา", v: db.lots.length },
    { label: "รายการเคลื่อนไหว", v: db.transactions.length },
    { label: "ใบเบิก", v: db.requisitions.length },
    { label: "ผู้ใช้", v: db.users.length },
    { label: "การแจ้งเตือน", v: db.notifications.length },
  ]

  const exportDb = (format: "json" | "csv") => {
    const name = `pharmahub-wms-backup-${todayIso()}.${format}`
    if (format === "json") downloadText(name, JSON.stringify(db), "application/json")
    else downloadText(name, databaseToCsv(db), "text/csv;charset=utf-8")
    toast.success(`ดาวน์โหลดไฟล์สำรองข้อมูล (${format.toUpperCase()}) แล้ว`)
  }

  const pickFile = (format: "json" | "csv") => {
    if (!fileRef.current) return
    fileRef.current.accept = format === "json" ? "application/json,.json" : "text/csv,.csv"
    fileRef.current.click()
  }

  const onFile = async (f: File | undefined) => {
    if (!f) return
    try {
      const text = await f.text()
      const isCsv = /\.csv$/i.test(f.name) || (!/\.json$/i.test(f.name) && !text.trimStart().startsWith("{"))
      let data: Database
      try {
        data = isCsv ? csvToDatabase(text) : (JSON.parse(text) as Database)
      } catch (e) {
        throw new Error(isCsv ? (e instanceof Error ? e.message : String(e)) : "ไฟล์ JSON ไม่ถูกต้อง")
      }
      const keys: (keyof Database)[] = ["pharmacies", "branches", "drugs", "branchItems", "lots", "transactions", "requisitions", "stockUpdates", "users", "roles", "notifications"]
      if (!data || keys.some((k) => !Array.isArray(data[k])) || !data.settings || !data.counters) throw new Error("โครงสร้างไฟล์ไม่ถูกต้อง")
      if (data.version !== DB_VERSION) throw new Error(`เวอร์ชันข้อมูลไม่ตรงกัน (ไฟล์ v${data.version}, ระบบ v${DB_VERSION})`)
      setPending(data)
    } catch (e) {
      toast.error("นำเข้าข้อมูลไม่สำเร็จ", { description: e instanceof Error ? e.message : String(e) })
    } finally {
      if (fileRef.current) fileRef.current.value = ""
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader title="ตั้งค่าระบบ" description="เกณฑ์การแจ้งเตือน การสำรองข้อมูล และข้อมูลสาธิต" />

      <div className="grid gap-5 xl:grid-cols-2">
        <Panel title="เกณฑ์การแจ้งเตือน" description="ใช้คำนวณสถานะและการแจ้งเตือนทุกสาขา" icon={BellRing}>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="grid gap-1.5">
              <Label htmlFor="warn">เตือนยาใกล้หมดอายุ (วัน)</Label>
              <Input id="warn" type="number" min={1} value={warn} onChange={(e) => setWarn(e.target.value)} />
              <span className="text-xs text-muted-foreground">ระดับเฝ้าระวัง</span>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="crit">ระดับวิกฤต (วัน)</Label>
              <Input id="crit" type="number" min={1} value={crit} onChange={(e) => setCrit(e.target.value)} />
              <span className="text-xs text-muted-foreground">ต้องไม่เกินระดับเฝ้าระวัง</span>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="stale">สาขาไม่อัปเดตสต็อก (วัน)</Label>
              <Input id="stale" type="number" min={1} value={stale} onChange={(e) => setStale(e.target.value)} />
              <span className="text-xs text-muted-foreground">แจ้งคลังกลางเมื่อเกินกำหนด</span>
            </div>
          </div>
          <div className="mt-4 flex items-center justify-between gap-3 border-t pt-4">
            <span className="text-xs text-rose-600">{!valid && "กรุณาตรวจสอบค่า: ระดับวิกฤตต้องน้อยกว่าหรือเท่ากับระดับเฝ้าระวัง"}</span>
            <Button
              disabled={!valid || !dirty}
              onClick={() => {
                commit((d) => updateSettings(d, { expiryWarnDays: w, expiryCriticalDays: c, staleUpdateDays: s }))
                toast.success("บันทึกการตั้งค่าแล้ว")
              }}
            >
              <Save /> บันทึก
            </Button>
          </div>
        </Panel>

        <Panel title="พื้นที่จัดเก็บในเบราว์เซอร์" description="ระบบสาธิตเก็บข้อมูลทั้งหมดใน IndexedDB ของเบราว์เซอร์" icon={HardDrive}>
          <div className="flex items-baseline justify-between text-sm">
            <span className="num text-2xl font-semibold">{usage ? bytes(usage.used) : "—"}</span>
            <span className="text-muted-foreground">{usage?.quota ? `จาก ~${bytes(usage.quota)}` : "ไม่ทราบพื้นที่ทั้งหมด"}</span>
          </div>
          {usage?.quota ? (
            <MeterBar
              value={usage.used}
              max={usage.quota}
              className="mt-2 h-2"
              barClassName={usage.used / usage.quota > 0.85 ? "bg-rose-500" : usage.used / usage.quota > 0.65 ? "bg-amber-400" : "bg-primary"}
            />
          ) : null}
          <div className="mt-4 grid grid-cols-2 gap-x-6 gap-y-1.5 text-sm sm:grid-cols-4">
            {counts.map((x) => (
              <div key={x.label} className="flex flex-col">
                <span className="text-xs text-muted-foreground">{x.label}</span>
                <span className="num font-medium">{num(x.v)}</span>
              </div>
            ))}
          </div>
          <div className="mt-4 text-xs text-muted-foreground">
            สร้างข้อมูลเมื่อ {dateTime(db.seededAt)} · เวอร์ชันข้อมูล v{db.version}
          </div>
        </Panel>

        <Panel title="สำรองและนำเข้าข้อมูล" description="ย้ายข้อมูลสาธิตไปยังเครื่องหรือเบราว์เซอร์อื่น" icon={DbIcon}>
          <div className="grid gap-3 sm:grid-cols-2">
            <BackupAction icon={FileJson} tone="bg-indigo-50 text-indigo-600" title="ส่งออกข้อมูล (JSON)" desc="ดาวน์โหลดฐานข้อมูลทั้งหมดเป็นไฟล์เดียว" onClick={() => exportDb("json")} />
            <BackupAction icon={FileSpreadsheet} tone="bg-emerald-50 text-emerald-600" title="ส่งออกข้อมูล (CSV)" desc="ไฟล์เดียวแบ่งเป็นตาราง เปิดดูใน Excel ได้" onClick={() => exportDb("csv")} />
            <BackupAction icon={Upload} tone="bg-sky-50 text-sky-600" title="นำเข้าข้อมูล (JSON)" desc="แทนที่ข้อมูลปัจจุบันด้วยไฟล์สำรอง .json" onClick={() => pickFile("json")} />
            <BackupAction icon={Upload} tone="bg-teal-50 text-teal-600" title="นำเข้าข้อมูล (CSV)" desc="แทนที่ข้อมูลปัจจุบันด้วยไฟล์สำรอง .csv" onClick={() => pickFile("csv")} />
            <input ref={fileRef} type="file" accept="application/json,.json,text/csv,.csv" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
          </div>
        </Panel>

        <Panel title="รีเซ็ตข้อมูลสาธิต" description="คืนค่าข้อมูลโรงพยาบาลตัวอย่าง (วันที่จะปรับให้เป็นปัจจุบัน)" icon={RotateCcw}>
          <p className="text-sm text-muted-foreground">
            ข้อมูลทั้งหมดที่เพิ่มหรือแก้ไข (รายการยา สต็อก ใบเบิก ผู้ใช้ ฯลฯ) จะถูกลบและแทนที่ด้วยข้อมูลเริ่มต้น เหมาะสำหรับเริ่มการสาธิตใหม่
          </p>
          <Button variant="outline" className="mt-4 text-rose-600 hover:bg-rose-50 hover:text-rose-700" onClick={() => setConfirmReset(true)}>
            <RotateCcw /> รีเซ็ตข้อมูลทั้งหมด
          </Button>
        </Panel>
      </div>

      <AlertDialog open={confirmReset} onOpenChange={setConfirmReset}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>รีเซ็ตข้อมูลสาธิต?</AlertDialogTitle>
            <AlertDialogDescription>ข้อมูลปัจจุบันทั้งหมดในเบราว์เซอร์นี้จะถูกแทนที่ด้วยข้อมูลเริ่มต้น และไม่สามารถย้อนกลับได้ (แนะนำให้ส่งออกข้อมูลไว้ก่อน)</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>ยกเลิก</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={async () => {
                await reset()
                toast.success("รีเซ็ตข้อมูลสาธิตแล้ว")
              }}
            >
              รีเซ็ตข้อมูล
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!pending} onOpenChange={(o) => !o && setPending(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>นำเข้าข้อมูลจากไฟล์?</AlertDialogTitle>
            <AlertDialogDescription>
              ไฟล์มี {pending?.pharmacies.length} ร้านยา · {pending?.branches.length} สาขา · {pending?.drugs.length} รายการยา · {num(pending?.transactions.length ?? 0)} รายการเคลื่อนไหว — ข้อมูลปัจจุบันจะถูกแทนที่
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>ยกเลิก</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (pending) replace(pending)
                setPending(null)
                toast.success("นำเข้าข้อมูลเรียบร้อย")
              }}
            >
              นำเข้า
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

function BackupAction({ icon: Icon, tone, title, desc, onClick }: { icon: LucideIcon; tone: string; title: string; desc: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex items-start gap-3 rounded-2xl p-4 text-left ring-1 ring-border transition hover:bg-muted/50">
      <div className={`grid size-10 shrink-0 place-items-center rounded-xl ${tone}`}>
        <Icon className="size-5" />
      </div>
      <div>
        <div className="font-medium">{title}</div>
        <div className="text-xs text-muted-foreground">{desc}</div>
      </div>
    </button>
  )
}
