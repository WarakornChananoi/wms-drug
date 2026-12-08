"use client"

import * as React from "react"
import { cn } from "cn"
import { CheckIcon, ChevronDownIcon, PlusIcon, XIcon } from "lucide-react"
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"

/**
 * A text field picked from a searchable list of suggestions, styled like the app's other dropdowns.
 * A value that is not in the list can still be used: type it and pick "ใช้ …".
 */
function ComboboxInput({
  value,
  onChange,
  options,
  placeholder = "เลือก…",
  searchPlaceholder = "ค้นหาหรือพิมพ์ค่าใหม่…",
  emptyText = "ไม่พบรายการ",
  allowCustom = true,
  limit = 100,
  disabled,
  className,
  "aria-label": ariaLabel,
}: {
  value: string
  onChange: (v: string) => void
  options: string[]
  placeholder?: string
  searchPlaceholder?: string
  emptyText?: string
  allowCustom?: boolean
  /** most options shown at once (the list can be long) */
  limit?: number
  disabled?: boolean
  className?: string
  "aria-label"?: string
}) {
  const [open, setOpen] = React.useState(false)
  const [search, setSearch] = React.useState("")
  const q = search.trim()
  const ql = q.toLowerCase()
  const matches = React.useMemo(() => {
    const all = ql ? options.filter((o) => o.toLowerCase().includes(ql)) : options
    return all.slice(0, limit)
  }, [options, ql, limit])
  const exact = options.some((o) => o.toLowerCase() === ql)

  const pick = (v: string) => {
    onChange(v)
    setOpen(false)
  }

  return (
    <Popover
      modal
      open={open}
      onOpenChange={(o) => {
        setOpen(o)
        if (o) setSearch("")
      }}
    >
      <PopoverTrigger asChild disabled={disabled}>
        <button
          type="button"
          role="combobox"
          aria-expanded={open}
          aria-label={ariaLabel}
          data-slot="combobox-trigger"
          className={cn(
            "flex h-8 w-full min-w-0 items-center gap-1.5 rounded-lg border border-input bg-transparent pr-2 pl-2.5 text-left text-base transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 data-[state=open]:border-ring data-[state=open]:ring-3 data-[state=open]:ring-ring/50 md:text-sm dark:bg-input/30",
            className
          )}
        >
          <span className={cn("min-w-0 flex-1 truncate", !value && "text-muted-foreground")}>{value || placeholder}</span>
          <ChevronDownIcon className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-(--radix-popover-trigger-width) min-w-56 gap-0 overflow-hidden rounded-xl p-0">
        <Command shouldFilter={false} loop className="rounded-none! bg-transparent">
          <CommandInput value={search} onValueChange={setSearch} placeholder={searchPlaceholder} />
          <CommandList className="max-h-64">
            {!(allowCustom && q && !exact) && <CommandEmpty className="py-4 text-muted-foreground">{emptyText}</CommandEmpty>}
            {allowCustom && q && !exact && (
              <CommandGroup className="p-0">
                <CommandItem value={`__custom__${q}`} onSelect={() => pick(q)} className="[&>svg:last-child]:hidden">
                  <PlusIcon className="text-primary" />
                  <span className="truncate">
                    ใช้ “<span className="font-medium">{q}</span>”
                  </span>
                </CommandItem>
              </CommandGroup>
            )}
            {matches.length > 0 && (
              <CommandGroup className="p-0">
                {matches.map((o) => (
                  <CommandItem key={o} value={o} onSelect={() => pick(o)} className="[&>svg:last-child]:hidden">
                    <span className="min-w-0 flex-1 truncate">{o}</span>
                    {o === value && <CheckIcon className="text-primary" />}
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
            {value && !q && (
              <CommandGroup className="mt-1 border-t p-0 pt-1">
                <CommandItem value="__clear__" onSelect={() => pick("")} className="text-muted-foreground [&>svg:last-child]:hidden">
                  <XIcon /> ล้างค่า
                </CommandItem>
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}

export { ComboboxInput }
