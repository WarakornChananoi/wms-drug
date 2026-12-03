"use client"

import dynamic from "next/dynamic"
import { Skeleton } from "@/components/ui/skeleton"

const Loading = () => <Skeleton className="h-full w-full rounded-none bg-indigo-50" />

/** Leaflet touches `window` on import, so the map modules are client-only. */
export const NetworkMap = dynamic(() => import("./network-map"), { ssr: false, loading: Loading })
export const LocationPicker = dynamic(() => import("./location-picker"), { ssr: false, loading: Loading })

export type { MapBranchInfo, MapRoute, HealthTone } from "./network-map"
