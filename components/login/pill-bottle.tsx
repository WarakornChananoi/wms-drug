"use client"

import { useId } from "react"
import { luminance, mix, tint } from "@/lib/color"

interface BottleProps {
  /** main label color */
  color: string
  /** shadow tone of the label (keeps yellow from going muddy) */
  deep: string
  /** what is seen through the clear bottom */
  pill: PillKind
  /** tablet color, or [cap, body] halves for a capsule */
  pillColors: [string, string?]
  name: string
  dose: string
  count?: number
  className?: string
}

export type PillKind = "tablet" | "capsule"

// pills visible through the window: [x, y, rotation, back-row]
const PILLS: [number, number, number, boolean][] = [
  [44, 244, -18, true],
  [78, 240, 12, true],
  [112, 243, -6, true],
  [146, 240, 22, true],
  [168, 252, -40, true],
  [32, 266, 30, false],
  [62, 262, -10, false],
  [96, 268, 18, false],
  [128, 262, -24, false],
  [160, 270, 8, false],
  [46, 288, -4, false],
  [82, 290, 26, false],
  [116, 291, -14, false],
  [150, 290, 34, false],
]

/**
 * Soft 3D supplement bottle: matte white cap, glossy colored label and a
 * clear bottom showing the softgels inside. Pure SVG so it stays crisp.
 */
export function PillBottle({ color, deep, pill, pillColors, name, dose, count = 30, className }: BottleProps) {
  const raw = useId().replace(/[^a-zA-Z0-9]/g, "")
  const id = (s: string) => `${raw}-${s}`
  const url = (s: string) => `url(#${id(s)})`

  const ink = luminance(color) > 0.62 ? mix(deep, "#1c1917", 0.55) : "#ffffff"
  // shrink long names so they stay inside the label (~150 units wide)
  const nameSize = Math.min(25, 205 / Math.max(name.length, 1))
  const body = "M54,82 H146 Q176,82 177,110 V266 Q177,300 146,300 H54 Q23,300 23,266 V110 Q24,82 54,82 Z"

  return (
    <svg viewBox="0 0 200 318" className={className} role="img" aria-label={name}>
      <defs>
        <filter id={id("blur")} x="-30%" y="-100%" width="160%" height="300%">
          <feGaussianBlur stdDeviation="6" />
        </filter>
        <filter id={id("soft")} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="2.5" />
        </filter>
        <clipPath id={id("body")}>
          <path d={body} />
        </clipPath>
        <linearGradient id={id("label")} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor={mix(color, deep, 0.85)} />
          <stop offset="0.14" stopColor={mix(color, deep, 0.3)} />
          <stop offset="0.32" stopColor={tint(color, 0.14)} />
          <stop offset="0.5" stopColor={color} />
          <stop offset="0.8" stopColor={mix(color, deep, 0.35)} />
          <stop offset="1" stopColor={mix(color, deep, 0.9)} />
        </linearGradient>
        <linearGradient id={id("labelV")} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#000" stopOpacity="0.18" />
          <stop offset="0.12" stopColor="#000" stopOpacity="0" />
          <stop offset="0.85" stopColor="#000" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity="0.15" />
        </linearGradient>
        <linearGradient id={id("cap")} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#c9d0da" />
          <stop offset="0.18" stopColor="#eef1f5" />
          <stop offset="0.38" stopColor="#ffffff" />
          <stop offset="0.7" stopColor="#f2f4f7" />
          <stop offset="1" stopColor="#bcc4cf" />
        </linearGradient>
        <linearGradient id={id("window")} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor={mix(deep, "#000", 0.55)} />
          <stop offset="0.4" stopColor={mix(deep, "#000", 0.2)} />
          <stop offset="1" stopColor={mix(deep, "#000", 0.6)} />
        </linearGradient>
        <PillDefs id={id} />
        <linearGradient id={id("gloss")} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.22" stopColor="#fff" stopOpacity="0.38" />
          <stop offset="0.3" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.86" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.9" stopColor="#fff" stopOpacity="0.18" />
          <stop offset="0.95" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>

      {/* ground shadow */}
      <ellipse cx="100" cy="304" rx="74" ry="9" fill="#0f172a" opacity="0.32" filter={url("blur")} />

      {/* body + label */}
      <path d={body} fill={url("label")} />
      <g clipPath={url("body")}>
        <rect x="0" y="80" width="200" height="230" fill={url("labelV")} />

        {/* clear bottom with tablets / capsules */}
        <path d="M18,232 Q100,250 182,232 V310 H18 Z" fill={url("window")} />
        {PILLS.map(([x, y, r, back], i) => (
          <g key={i} transform={`translate(${x} ${y}) rotate(${r})`} opacity={back ? 0.6 : 1}>
            <PillShape kind={pill} colors={pillColors} id={id} flip={i % 3 === 0} />
          </g>
        ))}
        <path d="M18,232 Q100,250 182,232" fill="none" stroke={mix(color, deep, 0.6)} strokeWidth="3" />
        <path d="M18,234 Q100,252 182,234" fill="none" stroke="#fff" strokeOpacity="0.25" strokeWidth="1" />

        {/* cap shadow on shoulder */}
        <ellipse cx="100" cy="84" rx="70" ry="8" fill="#000" opacity="0.25" filter={url("soft")} />
        {/* gloss */}
        <rect x="0" y="80" width="200" height="230" fill={url("gloss")} />
      </g>

      {/* label artwork */}
      <g fill={ink} style={{ fontFamily: "var(--font-geist), var(--font-anuphan), sans-serif" }}>
        <g transform="translate(100 128) rotate(-35)" opacity="0.95">
          <rect x="-17" y="-7.5" width="34" height="15" rx="7.5" fill="none" stroke={ink} strokeWidth="3" />
          <path d="M-17,0 a7.5,7.5 0 0 1 7.5,-7.5 H0 V7.5 H-9.5 a7.5,7.5 0 0 1 -7.5,-7.5 Z" />
        </g>
        <text x="100" y="172" textAnchor="middle" fontSize={nameSize} fontWeight="600" letterSpacing="-0.5">
          {name}
        </text>
        <text x="100" y="186" textAnchor="middle" fontSize="7.5" opacity="0.75">
          by PharmaHub
        </text>
        <text x="38" y="220" fontSize="8" fontWeight="500" opacity="0.85">
          {dose}
        </text>
        <text transform="translate(37 112) rotate(90)" fontSize="4.6" opacity="0.5" letterSpacing="0.3">
          QUALITY CHECKED · GMP
        </text>
        <circle cx="38" cy="166" r="2.4" fill="none" stroke={ink} strokeWidth="0.8" opacity="0.5" />
      </g>
      <circle cx="158" cy="217" r="8" fill={mix(color, deep, 0.75)} />
      <circle cx="158" cy="217" r="8" fill="none" stroke="#fff" strokeOpacity="0.25" />
      <text x="158" y="219.6" textAnchor="middle" fontSize="7" fontWeight="600" fill="#fff" style={{ fontFamily: "var(--font-geist), sans-serif" }}>
        {count}
      </text>

      {/* neck + cap */}
      <rect x="50" y="70" width="100" height="16" rx="3" fill="#cdd4de" />
      <rect x="42" y="8" width="116" height="68" rx="9" fill={url("cap")} />
      <rect x="42" y="8" width="116" height="10" rx="5" fill="#fff" opacity="0.7" />
      <rect x="42" y="66" width="116" height="10" rx="4" fill="#94a3b8" opacity="0.18" />
    </svg>
  )
}

/** gradients shared by the pill shapes (light from the top-left) */
function PillDefs({ id }: { id: (s: string) => string }) {
  return (
    <>
      <linearGradient id={id("shine")} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#fff" stopOpacity="0.55" />
        <stop offset="0.35" stopColor="#fff" stopOpacity="0.08" />
        <stop offset="0.7" stopColor="#000" stopOpacity="0" />
        <stop offset="1" stopColor="#000" stopOpacity="0.32" />
      </linearGradient>
      <radialGradient id={id("face")} cx="0.38" cy="0.32" r="0.75">
        <stop offset="0" stopColor="#fff" stopOpacity="0.7" />
        <stop offset="0.6" stopColor="#fff" stopOpacity="0" />
        <stop offset="1" stopColor="#000" stopOpacity="0.12" />
      </radialGradient>
    </>
  )
}

/** one tablet or capsule centred on 0,0 (capsule ~36×14, tablet ~28×20) */
function PillShape({ kind, colors, id, flip }: { kind: PillKind; colors: [string, string?]; id: (s: string) => string; flip?: boolean }) {
  const [a, b = a] = colors
  if (kind === "capsule") {
    const [left, right] = flip ? [b, a] : [a, b]
    return (
      <g>
        <rect x="-1" y="-6.6" width="19" height="13.2" rx="6.6" fill={right} />
        <rect x="-18" y="-7.2" width="20" height="14.4" rx="7.2" fill={left} />
        <rect x="1.2" y="-7.2" width="0.9" height="14.4" fill="#000" opacity="0.18" />
        <rect x="-18" y="-7.2" width="36" height="14.4" rx="7.2" fill={`url(#${id("shine")})`} />
        <rect x="-14" y="-5" width="24" height="2.6" rx="1.3" fill="#fff" opacity="0.5" />
      </g>
    )
  }
  const light = luminance(a) > 0.8
  const edge = light ? mix(a, "#64748b", 0.5) : mix(a, "#000", 0.35)
  const face = light ? mix(a, "#94a3b8", 0.12) : a
  return (
    <g>
      <ellipse cy="3.2" rx="14" ry="9.4" fill={edge} />
      <ellipse rx="14" ry="9.4" fill={face} />
      <ellipse rx="14" ry="9.4" fill={`url(#${id("face")})`} />
      <path d="M-9.5,1.4 L9.5,-1.4" stroke={edge} strokeWidth="1.1" strokeLinecap="round" opacity="0.55" />
      <ellipse cx="-4.5" cy="-4.6" rx="5.5" ry="1.7" fill="#fff" opacity="0.6" />
    </g>
  )
}

/** a single loose tablet or capsule, used as floating decoration */
export function LoosePill({ kind, colors, className }: { kind: PillKind; colors: [string, string?]; className?: string }) {
  const raw = useId().replace(/[^a-zA-Z0-9]/g, "")
  const id = (s: string) => `${raw}-${s}`
  return (
    <svg viewBox={kind === "capsule" ? "-20 -10 40 22" : "-16 -12 32 26"} className={className} aria-hidden>
      <defs>
        <PillDefs id={id} />
      </defs>
      <PillShape kind={kind} colors={colors} id={id} />
    </svg>
  )
}
