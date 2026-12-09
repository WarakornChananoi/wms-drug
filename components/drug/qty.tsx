"use client"

import { useState } from "react"
import { Minus, Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { baht2, num } from "@/lib/format"
import { useDatabase } from "@/lib/store"
import type { Drug } from "@/lib/types"
import { branchUnitPrices, packIndex, splitQty, unitPrices, type PackUnit } from "@/lib/units"
import { cn } from "@/lib/utils"

/** pack units of a drug from the central price list (e.g. กล่อง(50) = 50 แผง) */
export function usePacks() {
  const db = useDatabase()
  const idx = packIndex(db.prices)
  return (drugId: string): PackUnit[] => idx.get(drugId) ?? []
}

/** "= 3 กล่อง 13 แผง" under a quantity in base units; nothing when under one pack */
export function QtyHint({ qty, drug, className }: { qty: number; drug: Pick<Drug, "id" | "unit">; className?: string }) {
  const packs = usePacks()(drug.id)
  const text = splitQty(qty, drug.unit, packs)
  if (!text) return null
  return <span className={cn("block text-[11px] font-normal text-muted-foreground", className)}>= {text}</span>
}

/**
 * selling price per unit, base unit first: "฿13/แผง · ฿580/กล่อง(50)". With `branchId` (a sub
 * branch): the prices that branch has accepted; otherwise the central prices.
 */
export function UnitPriceList({ drug, branchId, className, stacked }: { drug: Pick<Drug, "id" | "unit" | "price">; branchId?: string; className?: string; stacked?: boolean }) {
  const db = useDatabase()
  const list = branchId ? branchUnitPrices(db.branchPrices, branchId, drug) : unitPrices(db.prices, drug)
  if (!list.length) return <span className={cn("text-muted-foreground", className)}>-</span>
  return (
    <div className={cn(stacked ? "space-y-0.5" : "flex flex-wrap gap-x-2 gap-y-0.5", className)}>
      {list.map((p) => (
        <div key={p.uom} className="whitespace-nowrap">
          <span className="num font-medium">{baht2(p.price)}</span>
          <span className="text-muted-foreground">/{p.label}</span>
        </div>
      ))}
    </div>
  )
}

const BASE = "__base"
const shownCount = (base: number, factor: number) => {
  const x = base / factor
  return Number.isInteger(x) ? String(x) : String(+x.toFixed(2))
}

/**
 * Quantity entry in the drug's base unit or one of its packs. `value` / `onChange` are always
 * the quantity in base units (as text, "" = empty), so callers keep working in base units.
 */
export function QtyInput({
  value,
  onChange,
  drug,
  max,
  stepper,
  invalid,
  disabled,
  placeholder,
  autoFocus,
  ariaLabel,
  className,
}: {
  value: string
  onChange: (baseQty: string) => void
  drug: Pick<Drug, "id" | "unit">
  /** upper bound for the stepper buttons */
  max?: number
  stepper?: boolean
  invalid?: boolean
  disabled?: boolean
  placeholder?: string
  autoFocus?: boolean
  ariaLabel?: string
  className?: string
}) {
  const packs = usePacks()(drug.id)
  const [uom, setUom] = useState("")
  const pack = packs.find((p) => p.uom === uom) ?? null
  const f = pack?.factor ?? 1
  const base = value === "" ? null : Number(value)
  const shown = base === null ? "" : f === 1 ? value : shownCount(base, f)
  const emit = (count: string, factor: number) => onChange(count === "" ? "" : String(Math.round(Number(count) * factor)))
  const step = (d: number) => {
    const next = Math.max(0, (base ?? 0) + d * f)
    onChange(String(max !== undefined ? Math.min(max, next) : next))
  }
  const unit = drug.unit || "หน่วย"

  return (
    <div className={cn("flex flex-col items-center gap-0.5", className)}>
      <div className="flex items-center gap-1">
        {stepper && (
          <Button variant="outline" size="icon" className="size-8" aria-label="ลด" disabled={disabled} onClick={() => step(-1)}>
            <Minus />
          </Button>
        )}
        <div className="flex items-center">
          <Input
            value={shown}
            disabled={disabled}
            onChange={(e) => emit(e.target.value.replace(/\D/g, ""), f)}
            inputMode="numeric"
            placeholder={placeholder}
            autoFocus={autoFocus}
            aria-label={ariaLabel}
            className={cn("num h-8 text-center", packs.length ? "w-16 rounded-r-none" : "w-24", invalid && "border-rose-400 text-rose-600")}
          />
          {packs.length > 0 && (
            <Select
              value={uom || BASE}
              disabled={disabled}
              onValueChange={(v) => {
                const next = v === BASE ? "" : v
                setUom(next)
                if (shown !== "") emit(shown, packs.find((p) => p.uom === next)?.factor ?? 1)
              }}
            >
              <SelectTrigger className="h-8 w-[96px] rounded-l-none border-l-0 px-2 text-xs" aria-label="หน่วย">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={BASE}>{unit}</SelectItem>
                {packs.map((p) => (
                  <SelectItem key={p.uom} value={p.uom}>
                    {p.name}({num(p.factor)})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>
        {stepper && (
          <Button variant="outline" size="icon" className="size-8" aria-label="เพิ่ม" disabled={disabled} onClick={() => step(1)}>
            <Plus />
          </Button>
        )}
      </div>
      {f > 1 && base ? (
        <div className="text-[11px] text-muted-foreground">
          = {num(base)} {unit}
        </div>
      ) : !packs.length ? (
        <div className="text-[11px] text-muted-foreground">{unit}</div>
      ) : null}
    </div>
  )
}
