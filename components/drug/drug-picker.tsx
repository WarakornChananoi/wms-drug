"use client"

import { useState } from "react"
import { Check, ChevronsUpDown } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { cn } from "@/lib/utils"
import type { Drug } from "@/lib/types"
import { DrugImage } from "./drug-image"

/** Searchable drug selector (popover + command list) */
export function DrugPicker({
  drugs,
  value,
  onChange,
  placeholder = "เลือกรายการยา…",
  meta,
  disabledIds,
  className,
  closeOnSelect = true,
  trigger,
}: {
  drugs: Drug[]
  value: string | null
  onChange: (id: string) => void
  placeholder?: string
  /** extra right-aligned info for each option, e.g. stock on hand */
  meta?: (d: Drug) => React.ReactNode
  disabledIds?: Set<string>
  className?: string
  closeOnSelect?: boolean
  /** custom trigger element (default: select-like button) */
  trigger?: React.ReactNode
}) {
  const [open, setOpen] = useState(false)
  const selected = drugs.find((d) => d.id === value)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        {trigger ?? (
          <Button variant="outline" role="combobox" aria-expanded={open} className={cn("h-10 w-full justify-between px-2.5 font-normal", className)}>
            {selected ? (
              <span className="flex min-w-0 items-center gap-2">
                <DrugImage drug={selected} variant="thumb" className="size-6 rounded-md" />
                <span className="truncate">
                  {selected.genericName} <span className="text-muted-foreground">{selected.strength}</span>
                </span>
              </span>
            ) : (
              <span className="text-muted-foreground">{placeholder}</span>
            )}
            <ChevronsUpDown className="opacity-50" />
          </Button>
        )}
      </PopoverTrigger>
      <PopoverContent className="w-[min(440px,calc(100vw-2rem))] p-0" align="start">
        <Command>
          <CommandInput placeholder="พิมพ์ชื่อยา รหัส หรือชื่อไทย…" />
          <CommandList className="max-h-[320px]">
            <CommandEmpty>ไม่พบรายการยา</CommandEmpty>
            <CommandGroup>
              {drugs.map((d) => {
                const disabled = disabledIds?.has(d.id)
                return (
                  <CommandItem
                    key={d.id}
                    value={`${d.code} ${d.genericName} ${d.strength} ${d.thaiName}`}
                    disabled={disabled}
                    onSelect={() => {
                      onChange(d.id)
                      if (closeOnSelect) setOpen(false)
                    }}
                    className="gap-2.5 py-1.5"
                  >
                    <DrugImage drug={d} variant="thumb" className="size-8 rounded-md" />
                    <div className="min-w-0 flex-1 leading-tight">
                      <div className="truncate text-[13px] font-medium">
                        {d.genericName} <span className="font-normal text-muted-foreground">{d.strength}</span>
                      </div>
                      <div className="truncate text-[11px] text-muted-foreground">
                        <span className="font-mono">{d.code}</span> · {d.thaiName}
                      </div>
                    </div>
                    {meta && <div className="shrink-0 text-right text-[11px] text-muted-foreground">{meta(d)}</div>}
                    {(value === d.id || disabled) && <Check className="size-4 text-primary" />}
                  </CommandItem>
                )
              })}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
