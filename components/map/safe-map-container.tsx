"use client"

import L from "leaflet"
import { createLeafletContext, LeafletContext } from "@react-leaflet/core"
import { useCallback, useEffect, useRef, useState } from "react"

type Props = Omit<L.MapOptions, "center" | "zoom"> & {
  center: L.LatLngExpression
  zoom: number
  className?: string
  children?: React.ReactNode
}

/**
 * Drop-in replacement for react-leaflet's <MapContainer>.
 *
 * With Cache Components, Next.js keeps visited routes alive inside a hidden
 * <Activity>: navigating away runs effect cleanups, coming back re-runs them
 * without remounting. MapContainer calls `map.remove()` in its effect cleanup
 * but only creates the map once (in a ref callback), so after returning to a
 * page every layer is added to a destroyed map and Leaflet throws
 * "Cannot read properties of undefined (reading 'appendChild')".
 *
 * Here the Leaflet map lives as long as the component instance. Only the
 * resize observer follows the effect lifecycle, and Leaflet's own window
 * resize listener is disabled, so nothing global is left behind on unmount.
 */
export function SafeMapContainer({ center, zoom, className, children, ...options }: Props) {
  const mapRef = useRef<L.Map | null>(null)
  const [context, setContext] = useState<ReturnType<typeof createLeafletContext> | null>(null)

  // biome-ignore lint/correctness/useExhaustiveDependencies: create once, like MapContainer
  const attach = useCallback((node: HTMLDivElement | null) => {
    if (!node || mapRef.current) return
    const map = new L.Map(node, { ...options, trackResize: false })
    map.setView(center, zoom)
    mapRef.current = map
    setContext(createLeafletContext(map))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // keep the map sized correctly, including when a hidden route becomes visible again
  useEffect(() => {
    const map = context?.map
    if (!map) return
    const el = map.getContainer()
    const ro = new ResizeObserver(() => {
      if (el.clientWidth > 0 && el.clientHeight > 0) map.invalidateSize({ pan: false })
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [context])

  return (
    <div ref={attach} className={className}>
      {context && <LeafletContext value={context}>{children}</LeafletContext>}
    </div>
  )
}
