"use client"

import { Crosshair, Loader2, MapPin, Search, X } from "lucide-react"
import { useEffect, useId, useRef, useState } from "react"
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group"
import { cn } from "@/lib/utils"

export type MapFocus = {
  lat: number
  lng: number
  /** [south, north, west, east] — when present the map fits these bounds */
  bounds?: [number, number, number, number]
  /** changes on every pick so the map moves even to the same spot */
  key: number
}

type Place = { id: string; title: string; detail: string; lat: number; lng: number; bounds?: MapFocus["bounds"]; coords?: boolean }

type PhotonFeature = {
  geometry: { coordinates: [number, number] }
  properties: {
    osm_type: string
    osm_id: number
    name?: string
    street?: string
    housenumber?: string
    district?: string
    city?: string
    county?: string
    state?: string
    /** [west, north, east, south] */
    extent?: [number, number, number, number]
  }
}

/** Thailand, as minLon,minLat,maxLon,maxLat */
const TH_BBOX = "97.3,5.6,105.7,20.5"
const DEBOUNCE_MS = 300
const MIN_CHARS = 2

const inRange = (lat: number, lng: number) => Math.abs(lat) <= 90 && Math.abs(lng) <= 180

/**
 * Reads coordinates from "16.4322, 102.8236", "16.4322 102.8236",
 * or a Google Maps link containing "@16.4322,102.8236". Swaps the pair
 * when it was typed lng-first (e.g. "102.82, 16.43").
 */
export function parseLatLng(text: string): { lat: number; lng: number } | null {
  const s = text.trim()
  const m = s.match(/^(-?\d+(?:\.\d+)?)\s*[,\s]\s*(-?\d+(?:\.\d+)?)$/) ?? s.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/)
  if (!m) return null
  let lat = Number(m[1])
  let lng = Number(m[2])
  if (Math.abs(lat) > 90 && Math.abs(lng) <= 90) [lat, lng] = [lng, lat]
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || !inRange(lat, lng)) return null
  return { lat: +lat.toFixed(5), lng: +lng.toFixed(5) }
}

const cache = new Map<string, Place[]>()

/** Photon (komoot) — OpenStreetMap geocoder built for search-as-you-type */
async function searchPlaces(q: string, near: { lat: number; lng: number } | undefined, signal: AbortSignal): Promise<Place[]> {
  const params = new URLSearchParams({ q, limit: "7", bbox: TH_BBOX })
  if (near) {
    params.set("lat", near.lat.toFixed(3))
    params.set("lon", near.lng.toFixed(3))
  }
  const key = params.toString()
  const hit = cache.get(key)
  if (hit) return hit
  const res = await fetch(`https://photon.komoot.io/api/?${key}`, { signal })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const data = (await res.json()) as { features: PhotonFeature[] }
  const seen = new Set<string>()
  const places = data.features.flatMap((f): Place[] => {
    const p = f.properties
    const [lng, lat] = f.geometry.coordinates
    const street = [p.housenumber, p.street].filter(Boolean).join(" ")
    const title = p.name || street || p.city || p.county || p.state || "ไม่มีชื่อ"
    const detail = [street, p.district, p.city, p.county, p.state].filter((x) => x && x !== title).join(", ")
    const dedupe = `${title}|${detail}`
    if (seen.has(dedupe)) return []
    seen.add(dedupe)
    const e = p.extent
    return [
      {
        id: `${p.osm_type}${p.osm_id}`,
        title,
        detail,
        lat: +lat.toFixed(5),
        lng: +lng.toFixed(5),
        bounds: e ? [e[3], e[1], e[0], e[2]] : undefined,
      },
    ]
  })
  cache.set(key, places)
  return places
}

/** Autocomplete search for the location picker: place names (OpenStreetMap) or lat, lng */
export function MapSearch({
  onPick,
  near,
  className,
}: {
  onPick: (f: MapFocus) => void
  /** results close to this point rank first */
  near?: { lat: number; lng: number }
  className?: string
}) {
  const listId = useId()
  const [q, setQ] = useState("")
  const [places, setPlaces] = useState<Place[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(false)
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  // read the latest pin position when a search fires, without re-searching when the pin moves
  const nearRef = useRef(near)
  useEffect(() => {
    nearRef.current = near
  })

  const text = q.trim()
  const coords = parseLatLng(text)
  const searching = !coords && text.length >= MIN_CHARS

  // debounced search as the user types; aborts the previous request
  useEffect(() => {
    if (!searching) return
    const ctrl = new AbortController()
    const t = setTimeout(async () => {
      setLoading(true)
      try {
        const found = await searchPlaces(text, nearRef.current, ctrl.signal)
        setPlaces(found)
        setError(false)
        setActive(0)
      } catch (e) {
        if ((e as Error).name !== "AbortError") setError(true)
      } finally {
        if (!ctrl.signal.aborted) setLoading(false)
      }
    }, DEBOUNCE_MS)
    return () => {
      clearTimeout(t)
      ctrl.abort()
    }
  }, [text, searching])

  const items: Place[] = coords
    ? [{ id: "coords", title: `${coords.lat}, ${coords.lng}`, detail: "ไปยังพิกัดนี้", ...coords, coords: true }]
    : searching
      ? places
      : []
  const showList = open && (items.length > 0 || (searching && !loading && (error || places.length === 0)))

  // Esc closes only the suggestions, not the dialog around us: Radix listens on
  // document in the capture phase, and window capture runs before that.
  useEffect(() => {
    if (!showList) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return
      e.stopPropagation()
      setOpen(false)
    }
    window.addEventListener("keydown", onKey, { capture: true })
    return () => window.removeEventListener("keydown", onKey, { capture: true })
  }, [showList])

  const pick = (p: Place) => {
    onPick({ lat: p.lat, lng: p.lng, bounds: p.bounds, key: Date.now() })
    setOpen(false)
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault()
      const item = items[active] ?? items[0]
      if (item) pick(item)
    } else if (e.key === "ArrowDown" && items.length) {
      e.preventDefault()
      setOpen(true)
      setActive((i) => (i + 1) % items.length)
    } else if (e.key === "ArrowUp" && items.length) {
      e.preventDefault()
      setOpen(true)
      setActive((i) => (i - 1 + items.length) % items.length)
    }
  }

  return (
    <div className={cn("relative", className)}>
      <InputGroup className="bg-background">
        <InputGroupAddon>{loading ? <Loader2 className="animate-spin" /> : <Search />}</InputGroupAddon>
        <InputGroupInput
          value={q}
          onChange={(e) => {
            setQ(e.target.value)
            setActive(0)
            setOpen(true)
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={onKeyDown}
          placeholder="ค้นหาชื่อสถานที่ หรือพิกัด เช่น 16.4322, 102.8236"
          aria-label="ค้นหาตำแหน่งบนแผนที่"
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={showList && items[active] ? `${listId}-${active}` : undefined}
          autoComplete="off"
        />
        {q && (
          <InputGroupAddon align="inline-end">
            <InputGroupButton
              size="icon-xs"
              aria-label="ล้างคำค้นหา"
              onClick={() => {
                setQ("")
                setPlaces([])
              }}
            >
              <X />
            </InputGroupButton>
          </InputGroupAddon>
        )}
      </InputGroup>

      {showList && (
        <div
          id={listId}
          role="listbox"
          className="absolute inset-x-0 top-full z-[1001] mt-1 max-h-72 overflow-y-auto rounded-lg border bg-popover p-1 text-sm shadow-lg"
          // keep focus in the input so blur doesn't close the list before the click lands
          onMouseDown={(e) => e.preventDefault()}
        >
          {items.length === 0 ? (
            <p className={cn("px-2 py-3 text-center text-xs", error ? "text-rose-600" : "text-muted-foreground")}>
              {error ? "ค้นหาไม่สำเร็จ ตรวจสอบการเชื่อมต่ออินเทอร์เน็ต" : "ไม่พบสถานที่ ลองใช้คำอื่นหรือใส่พิกัด lat, lng"}
            </p>
          ) : (
            items.map((r, i) => (
              <button
                key={r.id}
                id={`${listId}-${i}`}
                type="button"
                role="option"
                tabIndex={-1}
                aria-selected={i === active}
                onMouseMove={() => setActive(i)}
                onClick={() => pick(r)}
                className={cn("flex w-full items-start gap-2 rounded-[calc(var(--radius-lg)-4px)] px-2 py-1.5 text-left", i === active && "bg-accent text-accent-foreground")}
              >
                {r.coords ? <Crosshair className="mt-0.5 size-4 shrink-0 text-primary" /> : <MapPin className="mt-0.5 size-4 shrink-0 text-primary" />}
                <span className="min-w-0">
                  <span className={cn("block truncate font-medium", r.coords && "num font-mono")}>
                    <Highlight text={r.title} query={r.coords ? "" : text} />
                  </span>
                  {r.detail && <span className="block truncate text-xs text-muted-foreground">{r.detail}</span>}
                </span>
              </button>
            ))
          )}
          {!coords && <p className="px-2 pt-1 text-[10px] text-muted-foreground">ข้อมูลสถานที่ © OpenStreetMap contributors · Photon</p>}
        </div>
      )}
    </div>
  )
}

/** Bolds the part of a suggestion that matches what was typed */
function Highlight({ text, query }: { text: string; query: string }) {
  const i = query ? text.toLowerCase().indexOf(query.toLowerCase()) : -1
  if (i < 0) return <>{text}</>
  return (
    <>
      {text.slice(0, i)}
      <mark className="bg-transparent font-semibold text-primary">{text.slice(i, i + query.length)}</mark>
      {text.slice(i + query.length)}
    </>
  )
}
