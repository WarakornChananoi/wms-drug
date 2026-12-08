"use client"

import "leaflet/dist/leaflet.css"
import L from "leaflet"
import { Fragment, useEffect, useMemo, useRef } from "react"
import { Marker, Polyline, TileLayer, Tooltip, useMap } from "react-leaflet"
import { SafeMapContainer } from "./safe-map-container"
import { cn } from "@/lib/utils"
import type { Branch } from "@/lib/types"

export type HealthTone = "good" | "warn" | "bad" | "idle"

export interface MapBranchInfo {
  health: number
  tone: HealthTone
  label?: string
}

export interface MapRoute {
  toId: string
  status: "shipped" | "approved" | "pending" | "idle"
}

interface Props {
  branches: Branch[]
  info?: Record<string, MapBranchInfo>
  routes?: MapRoute[]
  selectedId?: string | null
  onSelect?: (id: string) => void
  onReady?: (map: L.Map) => void
  className?: string
  /** extra padding (px) for fitBounds, to keep markers clear of overlay panels */
  padding?: { top?: number; right?: number; bottom?: number; left?: number }
  showLabels?: boolean
  interactive?: boolean
}

const TONE: Record<HealthTone, { ring: string; dot: string; text: string; hex: string }> = {
  good: { ring: "ring-emerald-400", dot: "bg-emerald-500", text: "text-emerald-600", hex: "#10b981" },
  warn: { ring: "ring-amber-400", dot: "bg-amber-500", text: "text-amber-600", hex: "#f59e0b" },
  bad: { ring: "ring-rose-400", dot: "bg-rose-500", text: "text-rose-600", hex: "#f43f5e" },
  idle: { ring: "ring-slate-300", dot: "bg-slate-400", text: "text-slate-500", hex: "#94a3b8" },
}

const ICON_WAREHOUSE = `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 21V10a1 1 0 0 0-1-1H7a1 1 0 0 0-1 1v11"/><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8.35a2 2 0 0 1 1.26-1.86l8-3.2a2 2 0 0 1 1.48 0l8 3.2A2 2 0 0 1 22 8.35Z"/><path d="M6 13h12"/><path d="M6 17h12"/></svg>`
const ICON_CROSS = `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6z"/></svg>`
const ICON_TRUCK = `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/></svg>`

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!)
}

/** the branch's own logo, filling its marker */
function logoImg(b: Branch, className: string) {
  return `<img src="${escapeHtml(b.logo!)}" alt="" draggable="false" class="${className}" />`
}

function mainIcon(b: Branch, selected: boolean, showLabel: boolean) {
  return L.divIcon({
    className: "",
    iconSize: [56, 56],
    iconAnchor: [28, 28],
    html: `
      <div class="relative grid size-14 place-items-center">
        <span class="ping-ring absolute inset-0 rounded-full bg-indigo-500/30"></span>
        <span class="ping-ring absolute inset-0 rounded-full bg-indigo-500/20" style="animation-delay:1.1s"></span>
        <div class="relative grid size-12 place-items-center overflow-hidden rounded-2xl ${b.logo ? "bg-white" : "bg-gradient-to-br from-indigo-500 to-indigo-500 text-white"} shadow-[0_10px_25px_-8px_rgba(59,93,224,0.9)] ring-4 ${selected ? "ring-white scale-110" : "ring-white/80"} transition">
          ${b.logo ? logoImg(b, "size-full object-contain") : ICON_WAREHOUSE}
        </div>
        ${
          showLabel
            ? `<div class="absolute top-[58px] left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white shadow-lg">${escapeHtml(b.shortName.includes("คลังกลาง") ? b.shortName : `${b.shortName} · คลังกลาง`)}</div>`
            : ""
        }
      </div>`,
  })
}

function subIcon(b: Branch, info: MapBranchInfo | undefined, selected: boolean, showLabel: boolean) {
  const t = TONE[info?.tone ?? "idle"]
  return L.divIcon({
    className: "",
    iconSize: [40, 40],
    iconAnchor: [20, 20],
    html: `
      <div class="relative grid size-10 place-items-center">
        ${info?.tone === "bad" ? `<span class="ping-ring absolute inset-0 rounded-full bg-rose-500/30"></span>` : ""}
        <div class="relative grid ${selected ? "size-10" : "size-8"} place-items-center overflow-hidden rounded-full bg-white ring-[3px] ${selected ? "ring-indigo-500" : t.ring} shadow-[0_8px_18px_-8px_rgba(30,27,75,0.6)] transition-all">
          ${
            b.logo
              ? // the ring colour still shows stock health
                logoImg(b, "size-full rounded-full object-contain p-px")
              : `<div class="grid size-5 place-items-center rounded-full ${t.dot} text-white">${ICON_CROSS}</div>`
          }
        </div>
        ${
          showLabel
            ? `<div class="absolute top-[42px] left-1/2 flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-full bg-white/95 px-2 py-0.5 text-[11px] font-semibold text-slate-700 shadow-md ring-1 ring-slate-900/5">
                 ${escapeHtml(b.shortName)}
                 ${info ? `<span class="${t.text}">${info.label ?? `${info.health}%`}</span>` : ""}
               </div>`
            : ""
        }
      </div>`,
  })
}

const truckIcon = L.divIcon({
  className: "",
  iconSize: [28, 28],
  iconAnchor: [14, 14],
  html: `<div class="grid size-7 place-items-center rounded-full bg-sky-500 text-white shadow-[0_6px_14px_-4px_rgba(14,165,233,0.9)] ring-2 ring-white">${ICON_TRUCK}</div>`,
})

/** quadratic bezier curve between two points, bulging sideways */
export function curve(a: [number, number], b: [number, number], bend = 0.18, steps = 48): [number, number][] {
  const mid: [number, number] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
  const dx = b[1] - a[1]
  const dy = b[0] - a[0]
  const ctrl: [number, number] = [mid[0] + dx * bend, mid[1] - dy * bend]
  const pts: [number, number][] = []
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const u = 1 - t
    pts.push([u * u * a[0] + 2 * u * t * ctrl[0] + t * t * b[0], u * u * a[1] + 2 * u * t * ctrl[1] + t * t * b[1]])
  }
  return pts
}

function MovingTruck({ points, duration = 7000, offset = 0 }: { points: [number, number][]; duration?: number; offset?: number }) {
  const map = useMap()
  useEffect(() => {
    const marker = L.marker(points[0], { icon: truckIcon, interactive: false, zIndexOffset: 500 }).addTo(map)
    let raf = 0
    const start = performance.now() - offset * duration
    const tick = (now: number) => {
      // rAF timestamps can be slightly earlier than the performance.now() read above,
      // so wrap into [0, 1) instead of letting t go negative
      const t = ((((now - start) % duration) + duration) % duration) / duration
      const f = t * (points.length - 1)
      const i = Math.min(Math.max(Math.floor(f), 0), points.length - 1)
      const p = points[i]
      const q = points[Math.min(i + 1, points.length - 1)]
      const k = f - i
      marker.setLatLng([p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k])
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(raf)
      marker.remove()
    }
  }, [map, points, duration, offset])
  return null
}

function Controller({
  branches,
  selectedId,
  onReady,
  padding,
}: {
  branches: Branch[]
  selectedId?: string | null
  onReady?: (m: L.Map) => void
  padding: Required<NonNullable<Props["padding"]>>
}) {
  const map = useMap()
  const fitted = useRef(false)
  const key = branches.map((b) => `${b.id}:${b.lat},${b.lng}`).join("|")
  useEffect(() => {
    onReady?.(map)
  }, [map, onReady])
  useEffect(() => {
    const el = map.getContainer()
    const ro = new ResizeObserver(() => map.invalidateSize())
    ro.observe(el)
    return () => ro.disconnect()
  }, [map])
  useEffect(() => {
    if (!branches.length) return
    const bounds = L.latLngBounds(branches.map((b) => [b.lat, b.lng]))
    map.fitBounds(bounds, {
      paddingTopLeft: [padding.left, padding.top],
      paddingBottomRight: [padding.right, padding.bottom],
      maxZoom: 11,
      animate: fitted.current,
    })
    fitted.current = true
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, key])
  useEffect(() => {
    if (!selectedId) return
    const b = branches.find((x) => x.id === selectedId)
    if (b) map.flyTo([b.lat, b.lng], Math.max(map.getZoom(), 10), { duration: 0.8 })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId])
  return null
}

export default function NetworkMap({
  branches,
  info = {},
  routes = [],
  selectedId,
  onSelect,
  onReady,
  className,
  padding,
  showLabels = true,
  interactive = true,
}: Props) {
  const main = branches.find((b) => b.type === "main")
  const pad = { top: 40, right: 40, bottom: 40, left: 40, ...padding }

  const lines = useMemo(() => {
    if (!main) return []
    return branches
      .filter((b) => b.type === "sub")
      .map((b, i) => {
        const r = routes.find((x) => x.toId === b.id)
        return {
          id: b.id,
          status: r?.status ?? "idle",
          points: curve([main.lat, main.lng], [b.lat, b.lng], i % 2 ? 0.16 : -0.16),
        }
      })
  }, [branches, routes, main])

  const center: [number, number] = main ? [main.lat, main.lng] : [13.7563, 100.5018]

  return (
    <SafeMapContainer
      center={center}
      zoom={9}
      zoomControl={false}
      attributionControl
      scrollWheelZoom={interactive}
      dragging={interactive}
      doubleClickZoom={interactive}
      className={cn("wms-map h-full w-full", className)}
    >
      <TileLayer
        url="https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}"
        attribution='Tiles &copy; <a href="https://www.esri.com/">Esri</a> &mdash; Esri, HERE, Garmin, &copy; OpenStreetMap contributors'
        maxZoom={16}
      />
      <TileLayer
        url="https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}"
        maxZoom={16}
        opacity={0.7}
      />
      <Controller branches={branches} selectedId={selectedId} onReady={onReady} padding={pad} />
      {lines.map((l) => {
        const color = l.status === "shipped" ? "#0ea5e9" : l.status === "approved" ? "#3b5de0" : l.status === "pending" ? "#f59e0b" : "#7092f3"
        const active = l.status !== "idle"
        return (
          <Fragment key={l.id}>
            <Polyline positions={l.points} pathOptions={{ color: "#ffffff", weight: active ? 7 : 5, opacity: 0.9, lineCap: "round" }} />
            <Polyline
              positions={l.points}
              pathOptions={{
                color,
                weight: active ? 3.5 : 2.5,
                opacity: active ? 0.95 : 0.55,
                lineCap: "round",
                dashArray: active ? undefined : "1 7",
              }}
            />
            {active && <Polyline positions={l.points} pathOptions={{ color: "#ffffff", weight: 3, opacity: 0.85, className: "route-flow", lineCap: "round" }} />}
            {l.status === "shipped" && <MovingTruck points={l.points} offset={(l.id.length % 5) / 5} />}
          </Fragment>
        )
      })}
      {branches.map((b) => (
        <Marker
          key={b.id}
          position={[b.lat, b.lng]}
          icon={b.type === "main" ? mainIcon(b, selectedId === b.id, showLabels) : subIcon(b, info[b.id], selectedId === b.id, showLabels)}
          zIndexOffset={b.type === "main" ? 1000 : selectedId === b.id ? 900 : 0}
          eventHandlers={{ click: () => onSelect?.(b.id) }}
        >
          {!showLabels && (
            <Tooltip direction="top" offset={[0, -18]} className="wms-tooltip">
              <div className="text-xs font-semibold">{b.shortName}</div>
              {info[b.id] && <div className="text-[11px] text-slate-500">สุขภาพสต็อก {info[b.id].health}%</div>}
            </Tooltip>
          )}
        </Marker>
      ))}
    </SafeMapContainer>
  )
}
