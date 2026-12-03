"use client"

import { MapPin } from "lucide-react"
import { useState } from "react"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { LogoPicker } from "@/components/app/logo-picker"
import { BranchLogo } from "@/components/app/pharmacy-logo"
import { LocationPicker } from "@/components/map"
import { MapSearch, type MapFocus } from "@/components/map/map-search"
import type { Branch } from "@/lib/types"

export type BranchDraft = Pick<
  Branch,
  "code" | "name" | "shortName" | "address" | "district" | "province" | "lat" | "lng" | "phone" | "manager" | "openHours" | "logo"
>

export const emptyBranch = (lat = 16.4322, lng = 102.8236): BranchDraft => ({
  code: "",
  name: "",
  shortName: "",
  address: "",
  district: "",
  province: "",
  lat,
  lng,
  phone: "",
  manager: "",
  openHours: "08:00–20:00",
  logo: null,
})

export function branchDraftValid(d: BranchDraft) {
  return !!(d.code.trim() && d.name.trim() && d.shortName.trim() && Number.isFinite(d.lat) && Number.isFinite(d.lng))
}

function Field({ id, label, children, className }: { id: string; label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={`grid gap-1.5 ${className ?? ""}`}>
      <Label htmlFor={id}>{label}</Label>
      {children}
    </div>
  )
}

/** Branch info + map location picker */
export function BranchFields({
  value,
  onChange,
  others = [],
  idPrefix = "br",
  type = "sub",
}: {
  value: BranchDraft
  onChange: (v: BranchDraft) => void
  others?: Branch[]
  idPrefix?: string
  /** branch type, for the logo fallback icon */
  type?: Branch["type"]
}) {
  const set = <K extends keyof BranchDraft>(k: K, v: BranchDraft[K]) => onChange({ ...value, [k]: v })
  const id = (k: string) => `${idPrefix}-${k}`
  const [focus, setFocus] = useState<MapFocus | null>(null)
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="grid content-start gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <LogoPicker
            value={value.logo}
            onChange={(logo) => set("logo", logo)}
            label="โลโก้สาขา"
            hint={type === "main" ? "ไม่มีโลโก้จะใช้ไอคอนคลังยาแทน" : "ไม่มีโลโก้จะใช้ไอคอนสาขาแทน"}
            preview={(logo) => <BranchLogo branch={{ type, name: value.name || "สาขา", logo }} className="size-20 rounded-2xl" iconClassName="size-8" />}
          />
        </div>
        <Field id={id("code")} label="รหัสสาขา *">
          <Input id={id("code")} value={value.code} onChange={(e) => set("code", e.target.value.toUpperCase())} placeholder="เช่น NTH-BP" className="font-mono" />
        </Field>
        <Field id={id("short")} label="ชื่อย่อ *">
          <Input id={id("short")} value={value.shortName} onChange={(e) => set("shortName", e.target.value)} placeholder="เช่น บ้านไผ่" />
        </Field>
        <Field id={id("name")} label="ชื่อสาขา *" className="sm:col-span-2">
          <Input id={id("name")} value={value.name} onChange={(e) => set("name", e.target.value)} placeholder="เช่น ห้องยา สาขาบ้านไผ่" />
        </Field>
        <Field id={id("addr")} label="ที่อยู่" className="sm:col-span-2">
          <Input id={id("addr")} value={value.address} onChange={(e) => set("address", e.target.value)} />
        </Field>
        <Field id={id("dist")} label="อำเภอ/เขต">
          <Input id={id("dist")} value={value.district} onChange={(e) => set("district", e.target.value)} />
        </Field>
        <Field id={id("prov")} label="จังหวัด">
          <Input id={id("prov")} value={value.province} onChange={(e) => set("province", e.target.value)} />
        </Field>
        <Field id={id("mgr")} label="ผู้รับผิดชอบ">
          <Input id={id("mgr")} value={value.manager} onChange={(e) => set("manager", e.target.value)} />
        </Field>
        <Field id={id("phone")} label="โทรศัพท์">
          <Input id={id("phone")} value={value.phone} onChange={(e) => set("phone", e.target.value)} />
        </Field>
        <Field id={id("hours")} label="เวลาทำการ" className="sm:col-span-2">
          <Input id={id("hours")} value={value.openHours} onChange={(e) => set("openHours", e.target.value)} />
        </Field>
      </div>
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between text-sm">
          <Label className="flex items-center gap-1.5">
            <MapPin className="size-4 text-primary" /> ตำแหน่งบนแผนที่
          </Label>
          <span className="num font-mono text-xs text-muted-foreground">
            {value.lat.toFixed(4)}, {value.lng.toFixed(4)}
          </span>
        </div>
        <MapSearch
          near={{ lat: value.lat, lng: value.lng }}
          onPick={(f) => {
            setFocus(f)
            onChange({ ...value, lat: f.lat, lng: f.lng })
          }}
        />
        <div className="h-[300px] overflow-hidden rounded-xl ring-1 ring-border lg:h-full lg:min-h-95">
          <LocationPicker lat={value.lat} lng={value.lng} onChange={(lat, lng) => onChange({ ...value, lat, lng })} others={others} focus={focus} />
        </div>
        <p className="text-xs text-muted-foreground">ค้นหาสถานที่/พิกัด คลิกบนแผนที่ หรือลากหมุดเพื่อกำหนดตำแหน่ง · จุดสีอ่อนคือสาขาอื่นในเครือข่าย</p>
      </div>
    </div>
  )
}
