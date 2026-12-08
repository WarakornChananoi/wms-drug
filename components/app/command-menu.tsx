"use client"

import { useRouter } from "next/navigation"
import { useEffect, useMemo, useState } from "react"
import { Search } from "lucide-react"
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command"
import { DrugImage } from "@/components/drug/drug-image"
import { useCurrent } from "@/hooks/use-current"
import { drugName, drugSearchText, drugSub } from "@/lib/drug-meta"
import { useDatabase } from "@/lib/store"
import { NAV, navVisible } from "./nav"

export function CommandMenu() {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState("")
  const router = useRouter()
  const db = useDatabase()
  const current = useCurrent()
  const { can, pharmacy } = current

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault()
        setOpen((o) => !o)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])

  const go = (href: string) => {
    setOpen(false)
    router.push(href)
  }
  const all = useMemo(() => db.drugs.filter((d) => d.pharmacyId === pharmacy?.id && d.active), [db.drugs, pharmacy?.id])
  // thousands of drugs: match here and hand the list only the first few
  const drugs = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return []
    const out = []
    for (const d of all) {
      if (drugSearchText(d).includes(q)) out.push(d)
      if (out.length >= 30) break
    }
    return out
  }, [all, search])

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="hidden h-11 w-64 items-center gap-2 rounded-2xl bg-white/85 px-3.5 text-sm text-muted-foreground ring-1 ring-slate-900/5 transition hover:bg-white md:flex xl:w-80"
      >
        <Search className="size-4" />
        <span className="flex-1 text-left">ค้นหายา หน้า หรือเมนู…</span>
        <kbd className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">Ctrl K</kbd>
      </button>
      <button
        onClick={() => setOpen(true)}
        className="grid size-11 place-items-center rounded-2xl bg-white/85 ring-1 ring-slate-900/5 md:hidden"
        aria-label="ค้นหา"
      >
        <Search className="size-[18px]" />
      </button>
      <CommandDialog open={open} onOpenChange={setOpen} title="ค้นหา" description="ค้นหายาและเมนู" className="sm:max-w-lg">
        <Command>
        <CommandInput placeholder="พิมพ์ชื่อยา รหัสยา หรือชื่อเมนู…" value={search} onValueChange={setSearch} />
        <CommandList className="max-h-[420px]">
          <CommandEmpty>ไม่พบผลลัพธ์</CommandEmpty>
          <CommandGroup heading="เมนู">
            {NAV.flatMap((g) => g.items)
              .filter((i) => navVisible(i, current))
              .map((i) => (
                <CommandItem key={i.href} value={`menu ${i.label} ${i.href}`} onSelect={() => go(i.href)}>
                  <i.icon /> {i.label}
                </CommandItem>
              ))}
          </CommandGroup>
          {can("drug.view") && drugs.length > 0 && (
            <CommandGroup heading="รายการยา">
              {drugs.map((d) => (
                <CommandItem key={d.id} value={`${drugSearchText(d)} ${search}`} onSelect={() => go(`/drugs/${d.id}`)}>
                  <DrugImage drug={d} variant="thumb" className="size-8" />
                  <div className="min-w-0 leading-tight">
                    <div className="truncate text-[13px] font-medium">{drugName(d)}</div>
                    <div className="truncate text-[11px] text-muted-foreground">
                      {d.code} · {drugSub(d)}
                    </div>
                  </div>
                </CommandItem>
              ))}
            </CommandGroup>
          )}
        </CommandList>
        </Command>
      </CommandDialog>
    </>
  )
}
