"use client"

import "leaflet/dist/leaflet.css"
import L from "leaflet"
import { useEffect } from "react"
import { Marker, TileLayer, useMap, useMapEvents } from "react-leaflet"
import { SafeMapContainer } from "./safe-map-container"
import type { Branch } from "@/lib/types"
import type { MapFocus } from "./map-search"

const pin = L.divIcon({
  className: "",
  iconSize: [34, 44],
  iconAnchor: [17, 42],
  html: `<svg width="34" height="44" viewBox="0 0 34 44"><defs><linearGradient id="lp" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="#7092f3"/><stop offset="1" stop-color="#2f4ac4"/></linearGradient></defs><path d="M17 43C17 43 32 27.5 32 16.5A15 15 0 0 0 2 16.5C2 27.5 17 43 17 43Z" fill="url(#lp)" stroke="white" stroke-width="2.5"/><circle cx="17" cy="16.5" r="6" fill="white"/></svg>`,
})

const other = L.divIcon({
  className: "",
  iconSize: [14, 14],
  iconAnchor: [7, 7],
  html: `<div style="width:14px;height:14px;border-radius:999px;background:#c5d3fd;border:2px solid white;box-shadow:0 2px 6px rgba(30,27,75,.35)"></div>`,
})

function ClickHandler({ onPick }: { onPick: (lat: number, lng: number) => void }) {
  useMapEvents({ click: (e) => onPick(+e.latlng.lat.toFixed(5), +e.latlng.lng.toFixed(5)) })
  return null
}

function Recenter({ lat, lng }: { lat: number; lng: number }) {
  const map = useMap()
  useEffect(() => {
    map.setView([lat, lng], Math.max(map.getZoom(), 9))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    setTimeout(() => map.invalidateSize(), 150)
  }, [map])
  return null
}

/** Moves the map to a search result */
function FlyTo({ focus }: { focus?: MapFocus | null }) {
  const map = useMap()
  useEffect(() => {
    if (!focus) return
    const b = focus.bounds
    if (b && b[1] - b[0] > 0.002 && b[3] - b[2] > 0.002) {
      map.flyToBounds([[b[0], b[2]], [b[1], b[3]]], { maxZoom: 16, duration: 0.8 })
    } else {
      map.flyTo([focus.lat, focus.lng], Math.max(map.getZoom(), 15), { duration: 0.8 })
    }
  }, [focus, map])
  return null
}

export default function LocationPicker({
  lat,
  lng,
  onChange,
  others = [],
  focus,
}: {
  lat: number
  lng: number
  onChange: (lat: number, lng: number) => void
  others?: Branch[]
  focus?: MapFocus | null
}) {
  return (
    <SafeMapContainer center={[lat, lng]} zoom={9} className="wms-map h-full w-full" zoomControl>
      <TileLayer
        url="https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}"
        attribution='Tiles &copy; <a href="https://www.esri.com/">Esri</a> &mdash; Esri, HERE, Garmin, &copy; OpenStreetMap contributors'
        maxZoom={16}
      />
      <TileLayer url="https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}" maxZoom={16} />
      <Recenter lat={lat} lng={lng} />
      <FlyTo focus={focus} />
      <ClickHandler onPick={onChange} />
      {others.map((b) => (
        <Marker key={b.id} position={[b.lat, b.lng]} icon={other} />
      ))}
      <Marker
        position={[lat, lng]}
        icon={pin}
        draggable
        eventHandlers={{
          dragend: (e) => {
            const p = (e.target as L.Marker).getLatLng()
            onChange(+p.lat.toFixed(5), +p.lng.toFixed(5))
          },
        }}
      />
    </SafeMapContainer>
  )
}
