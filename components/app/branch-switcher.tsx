"use client";

import { useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ChevronRight, ChevronsUpDown, Globe } from "lucide-react";
import { toast } from "sonner";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { BranchLogo, PharmacyLogo } from "@/components/app/pharmacy-logo";
import { useCurrent } from "@/hooks/use-current";
import { useDatabase, useSession } from "@/lib/store";
import type { Branch, Pharmacy } from "@/lib/types";
import { cn } from "@/lib/utils";

/** pages that work on the whole pharmacy, not one branch: the switcher shows (and switches) the pharmacy there */
const PHARMACY_SCOPED = ["/admin/branches", "/admin/users"];
/** system-wide pages (all pharmacies, shared roles, whole-database settings): no pharmacy or branch applies,
 *  so a static "whole system" chip stands in for the switcher */
const SYSTEM_SCOPED = ["/admin/pharmacies", "/admin/roles", "/settings"];

const onPage = (pathname: string, pages: string[]) =>
  pages.some((p) => pathname === p || pathname.startsWith(`${p}/`));

/** detail pages of a record that belongs to one pharmacy, and the list page to fall back to when the pharmacy changes
 *  (the record is not in the new pharmacy, so staying would only show "not found") */
const DETAIL_PAGES: { match: RegExp; list: string }[] = [
  { match: /^\/drugs\/[^/]+/, list: "/inventory" },
  { match: /^\/requisitions\/(?!new(?:\/|$))[^/]+/, list: "/requisitions" },
];

const sortBranches = (a: Branch, b: Branch) =>
  a.type === b.type ? a.code.localeCompare(b.code) : a.type === "main" ? -1 : 1;

export function BranchSwitcher() {
  const { branch, branches, multiBranch, pharmacies, pharmacy, isSystem } =
    useCurrent();
  const db = useDatabase();
  const setBranch = useSession((s) => s.setBranch);
  const setPharmacy = useSession((s) => s.setPharmacy);

  const [open, setOpen] = useState(false);
  /** pharmacy whose branches are shown in the right pane (not yet committed) */
  const [viewId, setViewId] = useState<string | null>(pharmacy?.id ?? null);
  const [branchQuery, setBranchQuery] = useState("");
  const branchInputRef = useRef<HTMLInputElement>(null);
  const pharmacyInputRef = useRef<HTMLInputElement>(null);
  const pathname = usePathname();
  const router = useRouter();

  /** commit a pharmacy change; on a record's detail page, move to its list page in the new pharmacy */
  function changePharmacy(id: string) {
    setPharmacy(id);
    const detail = DETAIL_PAGES.find((d) => d.match.test(pathname));
    if (detail) router.push(detail.list);
  }

  const showPharmacies = isSystem && pharmacies.length > 1;
  const systemPage = SYSTEM_SCOPED.find((p) => onPage(pathname, [p]));
  const pharmacyMode = !!pharmacy && onPage(pathname, PHARMACY_SCOPED);
  const canSwitch = pharmacyMode ? showPharmacies : multiBranch || showPharmacies;

  /** active branch count per pharmacy */
  const branchCount = useMemo(() => {
    const m = new Map<string, number>();
    for (const b of db.branches)
      if (b.active) m.set(b.pharmacyId, (m.get(b.pharmacyId) ?? 0) + 1);
    return m;
  }, [db.branches]);

  const viewPharmacy: Pharmacy | null =
    pharmacies.find((p) => p.id === viewId) ?? pharmacy;
  const viewBranches = useMemo(() => {
    if (!viewPharmacy || viewPharmacy.id === pharmacy?.id) return branches;
    return db.branches
      .filter((b) => b.pharmacyId === viewPharmacy.id && b.active)
      .sort(sortBranches);
  }, [viewPharmacy, pharmacy?.id, branches, db.branches]);
  const mainBranches = viewBranches.filter((b) => b.type === "main");
  const subBranches = viewBranches.filter((b) => b.type !== "main");

  const isMain = branch?.type === "main";

  const trigger = (
    <button
      className={cn(
        "flex h-11 items-center gap-2.5 rounded-2xl bg-white/85 py-1.5 pr-3 pl-1.5 text-left ring-1 ring-slate-900/5 transition",
        canSwitch &&
          "cursor-pointer hover:bg-white hover:shadow-sm data-[state=open]:bg-white data-[state=open]:shadow-sm",
      )}
    >
      {pharmacyMode && pharmacy ? (
        <PharmacyLogo pharmacy={pharmacy} className="size-8 rounded-[calc(var(--radius-2xl)-6px)]" />
      ) : branch?.logo || !pharmacy ? (
        <BranchLogo
          branch={branch ?? { type: "main", name: "" }}
          className="size-8 rounded-[calc(var(--radius-2xl)-6px)]"
          iconClassName="size-4"
        />
      ) : (
        // branch without its own logo: the pharmacy's, badged with the branch type
        <div className="relative shrink-0">
          <PharmacyLogo pharmacy={pharmacy} className="size-8 rounded-[calc(var(--radius-2xl)-6px)]" />
          <BranchLogo
            branch={{ type: branch?.type ?? "main", name: "" }}
            className="absolute -right-1 -bottom-1 size-4 rounded-md ring-2 ring-white"
            iconClassName="size-2.5"
          />
        </div>
      )}
      <div className="min-w-0 leading-tight">
        <div className="max-w-[180px] truncate text-[13px] font-semibold sm:max-w-[280px]">
          {pharmacyMode && pharmacy ? pharmacy.name : (branch?.name ?? "ไม่มีสาขา")}
        </div>
        <div className="max-w-[180px] truncate text-[11px] text-muted-foreground sm:max-w-[280px]">
          {pharmacyMode && pharmacy ? (
            `ร้านยา · ${branchCount.get(pharmacy.id) ?? 0} สาขา`
          ) : (
            <>
              {isMain ? "คลังกลาง" : "สาขาย่อย"}{" "}
              {pharmacy ? `· ${pharmacy.shortName}` : ""}
            </>
          )}
        </div>
      </div>
      {canSwitch && (
        <ChevronsUpDown className="ml-1 size-4 shrink-0 text-muted-foreground" />
      )}
    </button>
  );

  if (systemPage) {
    const note =
      systemPage === "/admin/pharmacies"
        ? `ทุกร้านยา · ${db.pharmacies.length} ร้าน`
        : systemPage === "/admin/roles"
          ? "ใช้ร่วมกันทุกร้านยาและสาขา"
          : "มีผลกับข้อมูลทั้งระบบ";
    return (
      <div
        className="flex h-11 items-center gap-2.5 rounded-2xl bg-white/85 py-1.5 pr-4 pl-1.5 ring-1 ring-slate-900/5"
        title="หน้านี้ไม่ขึ้นกับร้านยาหรือสาขาที่เลือก"
      >
        <div className="grid size-8 shrink-0 place-items-center rounded-[calc(var(--radius-2xl)-6px)] bg-primary/10 text-primary">
          <Globe className="size-4" />
        </div>
        <div className="min-w-0 leading-tight">
          <div className="text-[13px] font-semibold">ทั้งระบบ</div>
          <div className="max-w-[180px] truncate text-[11px] text-muted-foreground sm:max-w-[280px]">
            {note}
          </div>
        </div>
      </div>
    );
  }
  if (!canSwitch) return trigger;

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (next) {
      setViewId(pharmacy?.id ?? null);
      setBranchQuery("");
    }
  }

  /** switch to another pharmacy right away (lands on its main branch); the popover stays open to pick a sub-branch */
  function switchPharmacy(p: Pharmacy) {
    setViewId(p.id);
    setBranchQuery("");
    if (pharmacyMode) setOpen(false);
    if (p.id === pharmacy?.id) return;
    changePharmacy(p.id);
    const main = db.branches.find(
      (b) => b.pharmacyId === p.id && b.active && b.type === "main",
    );
    toast.success(`สลับไปที่ ${p.name}`, {
      description: pharmacyMode
        ? `${branchCount.get(p.id) ?? 0} สาขา`
        : main
          ? `${main.shortName} · แดชบอร์ดคลังกลาง`
          : undefined,
    });
  }

  function selectBranch(b: Branch) {
    const p = viewPharmacy;
    if (p && p.id !== pharmacy?.id) changePharmacy(p.id);
    setBranch(b.id);
    setOpen(false);
    toast.success(`สลับไปที่ ${b.shortName}`, {
      description: [
        p && p.id !== pharmacy?.id ? p.name : null,
        b.type === "main" ? "แดชบอร์ดคลังกลาง" : "แดชบอร์ดสาขาย่อย",
      ]
        .filter(Boolean)
        .join(" · "),
    });
  }

  const renderBranch = (b: Branch) => {
    const current = b.id === branch?.id;
    return (
      <CommandItem
        key={b.id}
        value={`${b.id} ${b.code} ${b.name} ${b.shortName} ${b.district} ${b.province}`}
        data-checked={current}
        onSelect={() => selectBranch(b)}
        className={cn(
          "cursor-pointer gap-2.5 py-1.5 [&>svg:last-child]:text-primary",
          current && "bg-primary/5",
        )}
      >
        <BranchLogo
          branch={b}
          className="size-7 rounded-lg"
          iconClassName="size-3.5"
        />
        <div className="min-w-0 flex-1 leading-tight">
          <div
            className={cn(
              "truncate text-[13px] font-medium",
              current && "text-primary",
            )}
          >
            {b.shortName}
          </div>
          <div className="truncate text-[11px] text-muted-foreground">
            {b.type === "main"
              ? `คลังกลาง · ${b.province}`
              : `${b.district} · ${b.province}`}
          </div>
        </div>
        <span className="shrink-0 rounded-md bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
          {b.code}
        </span>
      </CommandItem>
    );
  };

  const branchPane = (
    <Command className="rounded-none! bg-transparent p-0 [--cmd-radius:var(--radius-2xl)]" loop>
      {showPharmacies && viewPharmacy && (
        <div className="flex items-center gap-2.5 border-b px-3 py-2.5">
          <PharmacyLogo pharmacy={viewPharmacy} className="size-8 rounded-[calc(var(--radius-2xl)-6px)]" />
          <div className="min-w-0 flex-1 leading-tight">
            <div className="truncate text-[13px] font-semibold">
              {viewPharmacy.name}
            </div>
            <div className="text-[11px] text-muted-foreground">
              {viewBranches.length} สาขา
              {viewPharmacy.id === pharmacy?.id ? " · ร้านปัจจุบัน" : ""}
            </div>
          </div>
        </div>
      )}
      <div className="px-1 pt-1">
        <CommandInput
          ref={branchInputRef}
          value={branchQuery}
          onValueChange={setBranchQuery}
          placeholder="ค้นหาสาขา ชื่อ รหัส หรืออำเภอ…"
        />
      </div>
      <CommandList className="max-h-[min(380px,50vh)] px-1 pb-1">
        <CommandEmpty className="text-muted-foreground">
          {viewBranches.length === 0 ? "ร้านยานี้ยังไม่มีสาขา" : "ไม่พบสาขาที่ค้นหา"}
        </CommandEmpty>
        {mainBranches.length > 0 && (
          <CommandGroup heading="คลังกลาง">
            {mainBranches.map(renderBranch)}
          </CommandGroup>
        )}
        {subBranches.length > 0 && (
          <CommandGroup heading={`สาขาย่อย (${subBranches.length})`}>
            {subBranches.map(renderBranch)}
          </CommandGroup>
        )}
      </CommandList>
    </Command>
  );

  const pharmacyPane = (
    <Command className="h-auto rounded-none! bg-transparent p-0 [--cmd-radius:var(--radius-2xl)]" loop>
      <div className="px-1 pt-1">
        <CommandInput ref={pharmacyInputRef} placeholder="ค้นหาร้านยา…" />
      </div>
      <CommandList
        className={cn(
          "px-1 pb-1",
          pharmacyMode
            ? "max-h-[min(440px,55vh)]"
            : "max-h-40 sm:max-h-[min(440px,55vh)]",
        )}
      >
        <CommandEmpty className="text-muted-foreground">
          ไม่พบร้านยา
        </CommandEmpty>
        <CommandGroup heading={`ร้านยา (${pharmacies.length})`}>
          {pharmacies.map((p) => {
            const viewing = p.id === viewPharmacy?.id;
            const current = p.id === pharmacy?.id;
            return (
              <CommandItem
                key={p.id}
                value={`${p.id} ${p.code} ${p.name} ${p.shortName}`}
                onSelect={() => {
                  switchPharmacy(p);
                  if (!pharmacyMode) branchInputRef.current?.focus();
                }}
                className={cn(
                  "cursor-pointer gap-2.5 py-1.5 [&>svg:last-child]:hidden",
                  viewing &&
                    "bg-white! shadow-sm ring-1 ring-slate-900/5",
                )}
              >
                <PharmacyLogo pharmacy={p} className="size-7 rounded-lg" />
                <div className="min-w-0 flex-1 leading-tight">
                  <div
                    className={cn(
                      "truncate text-[13px] font-medium",
                      viewing && "text-primary",
                    )}
                  >
                    {p.name}
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                    <span>{branchCount.get(p.id) ?? 0} สาขา</span>
                    {current && (
                      <span className="inline-flex items-center gap-1 text-emerald-600">
                        <span className="size-1.5 rounded-full bg-emerald-500" />
                        ปัจจุบัน
                      </span>
                    )}
                  </div>
                </div>
                <ChevronRight
                  className={cn(
                    "size-3.5! text-muted-foreground",
                    (!viewing || pharmacyMode) && "opacity-0",
                  )}
                />
              </CommandItem>
            );
          })}
        </CommandGroup>
      </CommandList>
    </Command>
  );

  if (pharmacyMode) {
    return (
      <Popover open={open} onOpenChange={handleOpenChange}>
        <PopoverTrigger asChild>{trigger}</PopoverTrigger>
        <PopoverContent
          align="start"
          className="w-[min(320px,calc(100vw-1.5rem))] gap-0 overflow-hidden rounded-2xl p-0"
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            pharmacyInputRef.current?.focus();
          }}
        >
          {pharmacyPane}
        </PopoverContent>
      </Popover>
    );
  }

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent
        align="start"
        className={cn(
          "gap-0 overflow-hidden rounded-2xl p-0",
          showPharmacies
            ? "w-[min(680px,calc(100vw-1.5rem))]"
            : "w-[min(380px,calc(100vw-1.5rem))]",
        )}
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          branchInputRef.current?.focus();
        }}
      >
        <div
          className={cn(
            "flex",
            showPharmacies ? "flex-col sm:flex-row" : "flex-col",
          )}
        >
          {showPharmacies && (
            // wrapper div stretches to the full popover height so the tinted background fills the column
            <div className="border-b bg-slate-50 sm:w-64 sm:shrink-0 sm:border-r sm:border-b-0">
              {pharmacyPane}
            </div>
          )}
          <div className="min-w-0 flex-1">{branchPane}</div>
        </div>
        <div className="hidden items-center gap-3 border-t bg-muted/30 px-3 py-1.5 text-[11px] text-muted-foreground sm:flex">
          <span>
            <Kbd>↑</Kbd>
            <Kbd>↓</Kbd> เลื่อน
          </span>
          <span>
            <Kbd>Enter</Kbd> เลือก
          </span>
          {showPharmacies && (
            <span>
              <Kbd>Tab</Kbd> สลับช่องค้นหา
            </span>
          )}
          <span className="ml-auto">
            <Kbd>Esc</Kbd> ปิด
          </span>
        </div>
      </PopoverContent>
    </Popover>
  );
}

function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="mr-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded border bg-background px-1 font-sans text-[10px] font-medium">
      {children}
    </kbd>
  );
}
