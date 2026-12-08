"use client"

import { useId } from "react"
import { luminance, mix, shade, tint } from "@/lib/color"
import type { FormKind } from "@/lib/drug-meta"

interface Props {
  form: FormKind
  color: string
  className?: string
}

/**
 * Hand-drawn, soft 3D style illustrations used as a placeholder picture
 * for drugs without a photo. One illustration per dosage form, tinted with
 * the drug's accent color.
 */
export function DrugIllustration({ form, color, className }: Props) {
  const raw = useId().replace(/[^a-zA-Z0-9]/g, "")
  const id = (s: string) => `${raw}-${s}`
  const url = (s: string) => `url(#${id(s)})`

  // very light accents (white tablets…) need a visible edge
  const light = luminance(color) > 0.86
  const c = color
  const c1 = tint(c, 0.45)
  const c2 = light ? mix(c, "#94a3b8", 0.45) : shade(c, 0.28)
  const c3 = light ? mix(c, "#64748b", 0.55) : shade(c, 0.5)

  const Art = ART[form] ?? ART.tablet

  return (
    <svg viewBox="0 0 200 160" className={className} role="img" aria-label={form}>
      <defs>
        <filter id={id("blur")} x="-20%" y="-50%" width="140%" height="200%">
          <feGaussianBlur stdDeviation="3.2" />
        </filter>
        <filter id={id("soft")} x="-20%" y="-20%" width="140%" height="140%">
          <feDropShadow dx="0" dy="3" stdDeviation="3" floodColor="#312e81" floodOpacity="0.16" />
        </filter>
        <linearGradient id={id("acc")} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={c1} />
          <stop offset="0.55" stopColor={c} />
          <stop offset="1" stopColor={c2} />
        </linearGradient>
        <linearGradient id={id("accH")} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor={c2} />
          <stop offset="0.35" stopColor={c1} />
          <stop offset="0.7" stopColor={c} />
          <stop offset="1" stopColor={c2} />
        </linearGradient>
        <linearGradient id={id("white")} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#e2e8f0" />
        </linearGradient>
        <linearGradient id={id("whiteH")} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#e2e8f0" />
          <stop offset="0.35" stopColor="#ffffff" />
          <stop offset="1" stopColor="#dbe3ee" />
        </linearGradient>
        <linearGradient id={id("foil")} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f8fafc" />
          <stop offset="0.5" stopColor="#dfe6f0" />
          <stop offset="1" stopColor="#f1f5f9" />
        </linearGradient>
        <linearGradient id={id("metal")} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#94a3b8" />
          <stop offset="0.3" stopColor="#f1f5f9" />
          <stop offset="0.6" stopColor="#cbd5e1" />
          <stop offset="1" stopColor="#64748b" />
        </linearGradient>
        <linearGradient id={id("amber")} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#7c2d12" />
          <stop offset="0.3" stopColor="#c2410c" />
          <stop offset="0.65" stopColor="#9a3412" />
          <stop offset="1" stopColor="#5c1d0a" />
        </linearGradient>
        <linearGradient id={id("glass")} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#dbeafe" stopOpacity="0.9" />
          <stop offset="0.3" stopColor="#ffffff" stopOpacity="0.95" />
          <stop offset="1" stopColor="#c5d3fd" stopOpacity="0.85" />
        </linearGradient>
        <radialGradient id={id("bubble")} cx="0.35" cy="0.3" r="0.8">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.95" />
          <stop offset="1" stopColor="#cbd5e1" stopOpacity="0.55" />
        </radialGradient>
        <radialGradient id={id("pill")} cx="0.35" cy="0.3" r="0.85">
          <stop offset="0" stopColor={tint(c, 0.7)} />
          <stop offset="0.6" stopColor={c} />
          <stop offset="1" stopColor={c2} />
        </radialGradient>
      </defs>
      <ellipse cx="100" cy="143" rx="66" ry="7" fill="#312e81" opacity="0.13" filter={url("blur")} />
      <Art id={id} url={url} c={c} c1={c1} c2={c2} c3={c3} />
    </svg>
  )
}

interface ArtProps {
  id: (s: string) => string
  url: (s: string) => string
  c: string
  c1: string
  c2: string
  c3: string
}

function Tablet({ cx, cy, r = 18, url, c2, c3 }: { cx: number; cy: number; r?: number } & Pick<ArtProps, "url" | "c2" | "c3">) {
  const ry = r * 0.45
  return (
    <g>
      <ellipse cx={cx} cy={cy + 5} rx={r} ry={ry} fill={c3} />
      <rect x={cx - r} y={cy} width={r * 2} height={5} fill={c2} />
      <ellipse cx={cx} cy={cy} rx={r} ry={ry} fill={url("pill")} />
      <line x1={cx - r * 0.65} y1={cy} x2={cx + r * 0.65} y2={cy} stroke={c3} strokeOpacity="0.35" strokeWidth="1.6" strokeLinecap="round" />
      <ellipse cx={cx - r * 0.35} cy={cy - ry * 0.4} rx={r * 0.3} ry={ry * 0.25} fill="#fff" opacity="0.6" />
    </g>
  )
}

const ART: Record<FormKind, (p: ArtProps) => React.ReactElement> = {
  tablet: ({ url, c2, c3 }) => (
    <g>
      <g transform="rotate(-9 100 75)" filter={url("soft")}>
        <rect x="38" y="24" width="124" height="86" rx="12" fill={url("foil")} stroke="#e2e8f0" />
        <rect x="44" y="30" width="112" height="74" rx="8" fill="none" stroke="#fff" strokeOpacity="0.8" />
        {[66, 100, 134].map((x) =>
          [52, 84].map((y) => (
            <g key={`${x}-${y}`}>
              <circle cx={x} cy={y} r="13.5" fill={url("bubble")} stroke="#cbd5e1" strokeWidth="0.8" />
              <circle cx={x} cy={y} r="9.5" fill={url("pill")} />
              <line x1={x - 6} y1={y} x2={x + 6} y2={y} stroke={c3} strokeOpacity="0.3" strokeWidth="1.2" />
              <ellipse cx={x - 4} cy={y - 5} rx="4" ry="2" fill="#fff" opacity="0.7" />
            </g>
          ))
        )}
      </g>
      <Tablet cx={74} cy={124} url={url} c2={c2} c3={c3} />
      <Tablet cx={118} cy={131} r={16} url={url} c2={c2} c3={c3} />
    </g>
  ),
  capsule: ({ url, c3 }) => {
    const cap = (tx: number, ty: number, rot: number, s = 1) => (
      <g transform={`translate(${tx} ${ty}) rotate(${rot}) scale(${s})`} filter={url("soft")}>
        <rect x="-4" y="-14" width="46" height="28" rx="14" fill={url("white")} stroke="#e2e8f0" />
        <rect x="-42" y="-15" width="48" height="30" rx="15" fill={url("acc")} />
        <line x1="6" y1="-14" x2="6" y2="14" stroke={c3} strokeOpacity="0.25" strokeWidth="1.5" />
        <rect x="-34" y="-10" width="68" height="5" rx="2.5" fill="#fff" opacity="0.45" />
      </g>
    )
    return (
      <g>
        {cap(88, 70, -28)}
        {cap(118, 110, 14, 0.92)}
        {cap(62, 122, 70, 0.7)}
      </g>
    )
  },
  syrup: ({ url, c, c2 }) => (
    <g>
      <g filter={url("soft")}>
        <rect x="86" y="34" width="28" height="22" rx="3" fill="#7c2d12" />
        <rect x="82" y="18" width="36" height="22" rx="5" fill={url("accH")} />
        {[88, 94, 100, 106, 112].map((x) => (
          <line key={x} x1={x} y1="21" x2={x} y2="37" stroke={c2} strokeOpacity="0.5" strokeWidth="1.4" />
        ))}
        <path d="M64 70 Q64 52 84 50 L116 50 Q136 52 136 70 L136 128 Q136 138 126 138 L74 138 Q64 138 64 128 Z" fill={url("amber")} />
        <rect x="72" y="60" width="6" height="70" rx="3" fill="#fff" opacity="0.28" />
        <rect x="68" y="78" width="64" height="46" rx="5" fill="#fff" />
        <rect x="68" y="78" width="64" height="12" rx="5" fill={c} />
        <rect x="68" y="85" width="64" height="5" fill={c} />
        <rect x="76" y="97" width="40" height="5" rx="2.5" fill="#cbd5e1" />
        <rect x="76" y="107" width="28" height="4" rx="2" fill="#e2e8f0" />
        <rect x="76" y="115" width="34" height="4" rx="2" fill="#e2e8f0" />
      </g>
      <g filter={url("soft")}>
        <path d="M142 108 L172 108 L168 138 L146 138 Z" fill="#fff" fillOpacity="0.75" stroke="#cbd5e1" />
        <path d="M144.5 122 L169.5 122 L168 138 L146 138 Z" fill={c} fillOpacity="0.7" />
        {[114, 120, 126].map((y) => (
          <line key={y} x1="146" y1={y} x2="152" y2={y} stroke="#94a3b8" strokeWidth="1" />
        ))}
      </g>
    </g>
  ),
  injection: ({ url, c, c2 }) => (
    <g>
      <g filter={url("soft")}>
        <rect x="68" y="44" width="24" height="14" rx="2" fill="#e2e8f0" />
        <rect x="63" y="30" width="34" height="18" rx="4" fill={url("accH")} />
        <rect x="66" y="24" width="28" height="9" rx="3.5" fill={c2} />
        <rect x="58" y="54" width="44" height="80" rx="9" fill={url("glass")} stroke="#c5d3fd" />
        <rect x="61" y="80" width="38" height="51" rx="7" fill={c} fillOpacity="0.45" />
        <rect x="58" y="88" width="44" height="26" fill="#fff" fillOpacity="0.95" />
        <rect x="58" y="88" width="44" height="7" fill={c} />
        <rect x="64" y="100" width="26" height="4" rx="2" fill="#cbd5e1" />
        <rect x="64" y="107" width="18" height="3" rx="1.5" fill="#e2e8f0" />
        <rect x="64" y="60" width="5" height="66" rx="2.5" fill="#fff" opacity="0.6" />
      </g>
      <g transform="translate(138 96) rotate(-38)" filter={url("soft")}>
        <line x1="-48" y1="0" x2="-82" y2="0" stroke="#94a3b8" strokeWidth="1.6" strokeLinecap="round" />
        <rect x="-50" y="-5" width="10" height="10" rx="2" fill={c} />
        <rect x="-42" y="-10" width="62" height="20" rx="4" fill={url("glass")} stroke="#cbd5e1" />
        <rect x="-40" y="-7.5" width="34" height="15" rx="2.5" fill={c} fillOpacity="0.5" />
        {[-34, -26, -18, -10, -2, 6, 14].map((x) => (
          <line key={x} x1={x} y1="-10" x2={x} y2="-4" stroke="#94a3b8" strokeWidth="1" />
        ))}
        <rect x="-6" y="-8" width="4" height="16" rx="1.5" fill="#475569" />
        <rect x="18" y="-14" width="5" height="28" rx="2" fill="#e2e8f0" stroke="#cbd5e1" />
        <rect x="22" y="-3" width="26" height="6" rx="2" fill="#e2e8f0" stroke="#cbd5e1" />
        <rect x="47" y="-10" width="6" height="20" rx="2.5" fill="#cbd5e1" />
      </g>
    </g>
  ),
  cream: ({ url, c, c2 }) => (
    <g transform="rotate(-16 100 86)">
      <g filter={url("soft")}>
        <path d="M44 56 L138 62 Q146 63 148 72 L148 100 Q146 109 138 110 L44 116 Z" fill={url("white")} stroke="#e2e8f0" />
        <rect x="34" y="53" width="14" height="66" rx="2" fill="#e2e8f0" stroke="#cbd5e1" />
        {[37, 41, 45].map((x) => (
          <line key={x} x1={x} y1="56" x2={x} y2="116" stroke="#cbd5e1" strokeWidth="1" />
        ))}
        <path d="M74 58 L120 61 L120 111 L74 114 Z" fill={c} />
        <path d="M74 58 L120 61 L120 70 L74 68 Z" fill="#fff" opacity="0.25" />
        <rect x="82" y="80" width="28" height="5" rx="2.5" fill="#fff" opacity="0.9" />
        <rect x="82" y="90" width="20" height="4" rx="2" fill="#fff" opacity="0.6" />
        <rect x="148" y="76" width="9" height="20" rx="2" fill="#e2e8f0" />
        <rect x="156" y="68" width="24" height="36" rx="5" fill={url("acc")} />
        {[161, 166, 171, 176].map((x) => (
          <line key={x} x1={x} y1="71" x2={x} y2="101" stroke={c2} strokeOpacity="0.45" strokeWidth="1.3" />
        ))}
        <path d="M50 66 L136 70" stroke="#fff" strokeWidth="3" strokeLinecap="round" opacity="0.8" />
      </g>
    </g>
  ),
  drops: ({ url, c }) => (
    <g>
      <g filter={url("soft")}>
        <path d="M95 50 L98 26 Q100 22 102 26 L105 50 Z" fill={url("white")} stroke="#e2e8f0" />
        <path d="M80 70 L88 50 L112 50 L120 70 Z" fill={url("whiteH")} stroke="#e2e8f0" />
        <rect x="72" y="66" width="56" height="70" rx="13" fill={url("whiteH")} stroke="#e2e8f0" />
        <rect x="72" y="88" width="56" height="30" fill={c} />
        <rect x="80" y="96" width="30" height="5" rx="2.5" fill="#fff" opacity="0.9" />
        <rect x="80" y="106" width="20" height="4" rx="2" fill="#fff" opacity="0.6" />
        <rect x="78" y="72" width="6" height="58" rx="3" fill="#fff" opacity="0.8" />
      </g>
      <g transform="translate(150 58)">
        <path d="M0 -20 C8 -8 12 -2 12 5 A12 12 0 0 1 -12 5 C-12 -2 -8 -8 0 -20 Z" fill={c} fillOpacity="0.85" />
        <ellipse cx="-4" cy="3" rx="3" ry="5" fill="#fff" opacity="0.6" />
      </g>
      <g transform="translate(160 90) scale(0.55)">
        <path d="M0 -20 C8 -8 12 -2 12 5 A12 12 0 0 1 -12 5 C-12 -2 -8 -8 0 -20 Z" fill={c} fillOpacity="0.6" />
      </g>
    </g>
  ),
  inhaler: ({ url, c2, c3 }) => (
    <g filter={url("soft")}>
      <rect x="84" y="18" width="30" height="54" rx="7" fill={url("metal")} />
      <ellipse cx="99" cy="19" rx="15" ry="4" fill="#e2e8f0" />
      <rect x="76" y="52" width="46" height="78" rx="14" fill={url("accH")} />
      <rect x="98" y="98" width="62" height="32" rx="10" fill={url("acc")} />
      <rect x="150" y="103" width="10" height="22" rx="4" fill={c3} />
      <rect x="82" y="60" width="6" height="62" rx="3" fill="#fff" opacity="0.35" />
      <rect x="92" y="70" width="18" height="12" rx="3" fill="#fff" />
      <text x="101" y="79.5" fontSize="8" textAnchor="middle" fill={c2} fontFamily="ui-monospace, monospace" fontWeight="700">
        120
      </text>
    </g>
  ),
  iv: ({ url, c }) => (
    <g>
      <path d="M110 136 Q112 152 140 150 T 178 138" stroke="#cbd5e1" strokeWidth="3" fill="none" strokeLinecap="round" />
      <g filter={url("soft")}>
        <rect x="90" y="16" width="20" height="16" rx="5" fill="none" stroke="#cbd5e1" strokeWidth="3" />
        <rect x="62" y="26" width="76" height="98" rx="16" fill="#eff6ff" fillOpacity="0.9" stroke="#bfdbfe" strokeWidth="1.5" />
        <rect x="65" y="58" width="70" height="63" rx="13" fill={c} fillOpacity="0.32" />
        <path d="M65 64 Q100 56 135 64" stroke={c} strokeOpacity="0.5" strokeWidth="1.5" fill="none" />
        {[44, 56, 68, 80, 92, 104].map((y) => (
          <line key={y} x1="126" y1={y} x2="133" y2={y} stroke="#93c5fd" strokeWidth="1.2" />
        ))}
        <rect x="72" y="72" width="44" height="30" rx="4" fill="#fff" fillOpacity="0.92" />
        <rect x="72" y="72" width="44" height="7" rx="3" fill={c} />
        <rect x="77" y="85" width="28" height="4" rx="2" fill="#cbd5e1" />
        <rect x="77" y="93" width="20" height="3" rx="1.5" fill="#e2e8f0" />
        <rect x="68" y="34" width="6" height="80" rx="3" fill="#fff" opacity="0.8" />
        <rect x="86" y="122" width="9" height="16" rx="2" fill="#e2e8f0" stroke="#cbd5e1" />
        <rect x="105" y="122" width="9" height="18" rx="2" fill={c} />
      </g>
    </g>
  ),
  sachet: ({ url, c, c1 }) => {
    const zig = (x: number, y: number, w: number) => {
      let d = `M${x} ${y + 6}`
      for (let i = 0; i <= w; i += 6) d += ` L${x + i} ${y + (i % 12 === 0 ? 0 : 6)}`
      return d + ` L${x + w} ${y + 6}`
    }
    return (
      <g>
        <g transform="rotate(-10 96 84)" filter={url("soft")}>
          <rect x="54" y="34" width="76" height="98" rx="6" fill={c1} />
          <path d={zig(54, 30, 76)} fill={c1} />
        </g>
        <g transform="rotate(7 112 86)" filter={url("soft")}>
          <rect x="74" y="38" width="78" height="100" rx="6" fill={url("whiteH")} stroke="#e2e8f0" />
          <path d={zig(74, 33, 78)} fill="#f8fafc" />
          <rect x="74" y="74" width="78" height="30" fill={c} />
          <rect x="82" y="83" width="40" height="5" rx="2.5" fill="#fff" opacity="0.95" />
          <rect x="82" y="93" width="26" height="4" rx="2" fill="#fff" opacity="0.65" />
          <rect x="82" y="50" width="30" height="4" rx="2" fill="#cbd5e1" />
          <rect x="82" y="116" width="50" height="3" rx="1.5" fill="#e2e8f0" />
          <path d="M74 46 L80 49 L74 52 Z" fill="#cbd5e1" />
        </g>
        {[[40, 130], [48, 136], [34, 137], [56, 140], [44, 141]].map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r={2.2} fill={c} opacity={0.5 + (i % 2) * 0.3} />
        ))}
      </g>
    )
  },
  suppository: ({ url, c2 }) => {
    const torpedo = "M0 -22 C9 -22 11 -9 11 0 L11 17 Q11 22 6 22 L-6 22 Q-11 22 -11 17 L-11 0 C-11 -9 -9 -22 0 -22 Z"
    return (
      <g>
        <g filter={url("soft")}>
          <rect x="40" y="52" width="120" height="62" rx="8" fill={url("foil")} stroke="#e2e8f0" />
          {[70, 100, 130].map((x) => (
            <g key={x} transform={`translate(${x} 83)`}>
              <path d={torpedo} transform="scale(1.18)" fill={url("bubble")} stroke="#cbd5e1" strokeWidth="0.7" />
              <path d={torpedo} fill={url("pill")} />
              <ellipse cx="-4" cy="-6" rx="3" ry="8" fill="#fff" opacity="0.5" />
            </g>
          ))}
          <line x1="85" y1="56" x2="85" y2="110" stroke="#cbd5e1" strokeDasharray="3 3" />
          <line x1="115" y1="56" x2="115" y2="110" stroke="#cbd5e1" strokeDasharray="3 3" />
        </g>
        <g transform="translate(150 132) rotate(-75)" filter={url("soft")}>
          <path d={torpedo} fill={url("pill")} />
          <line x1="-11" y1="10" x2="11" y2="10" stroke={c2} strokeOpacity="0.3" />
        </g>
      </g>
    )
  },
  patch: ({ url, c, c1 }) => (
    <g>
      <g transform="rotate(9 110 80)" filter={url("soft")}>
        <rect x="70" y="30" width="88" height="88" rx="16" fill={c1} />
      </g>
      <g transform="rotate(-6 96 84)" filter={url("soft")}>
        <rect x="50" y="38" width="94" height="94" rx="18" fill={url("white")} stroke="#e2e8f0" />
        <rect x="63" y="51" width="68" height="68" rx="12" fill={c} fillOpacity="0.2" />
        <circle cx="97" cy="85" r="19" fill={c} fillOpacity="0.55" />
        <circle cx="97" cy="85" r="10" fill={c} />
        <rect x="70" y="58" width="24" height="4" rx="2" fill={c} opacity="0.5" />
        <path d="M118 132 L144 106 L144 116 Q144 132 128 132 Z" fill="#cbd5e1" />
        <path d="M118 132 L144 106 L128 110 Z" fill="#f1f5f9" />
      </g>
    </g>
  ),
  pen: ({ url, c2 }) => (
    <g transform="rotate(-26 100 84)" filter={url("soft")}>
      <rect x="54" y="72" width="100" height="24" rx="11" fill={url("acc")} />
      <rect x="16" y="69" width="46" height="30" rx="12" fill={url("white")} stroke="#e2e8f0" />
      <rect x="22" y="64" width="32" height="6" rx="3" fill="#cbd5e1" />
      <rect x="84" y="77" width="38" height="14" rx="5" fill="#f8fafc" stroke={c2} strokeOpacity="0.4" />
      <rect x="86" y="79" width="24" height="10" rx="3" fill="#fbbf24" fillOpacity="0.55" />
      <rect x="152" y="73" width="20" height="22" rx="5" fill="#475569" />
      {[156, 160, 164, 168].map((x) => (
        <line key={x} x1={x} y1="75" x2={x} y2="93" stroke="#1e293b" strokeOpacity="0.5" />
      ))}
      <rect x="171" y="78" width="10" height="12" rx="3" fill="#94a3b8" />
      <rect x="60" y="76" width="90" height="4" rx="2" fill="#fff" opacity="0.4" />
      <rect x="128" y="80" width="14" height="8" rx="2" fill="#fff" />
    </g>
  ),
}
