import { cn } from "@/lib/utils"

/**
 * A small line of daily values, oldest first, scaled to its own range, with the latest value marked. Decorative: the
 * figure next to it carries the number, so it is hidden from screen readers unless given a label.
 */
export function TrendLine({ values, className, label }: { values: number[]; className?: string; label?: string }) {
  const points = values.filter((v) => Number.isFinite(v))
  // Nothing to show for too few days, or a line that stayed at zero.
  if (points.length < 3 || points.every((v) => v === 0)) return null
  const w = 64, h = 20, pad = 2
  const min = Math.min(...points), max = Math.max(...points), span = max - min || 1
  const x = (i: number) => pad + (i / (points.length - 1)) * (w - 2 * pad)
  const y = (v: number) => (max === min ? h / 2 : h - pad - ((v - min) / span) * (h - 2 * pad))
  const d = points.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ")
  const last = points.length - 1
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className={cn("trend-line h-5 w-16 shrink-0 overflow-visible text-muted-foreground", className)} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true} preserveAspectRatio="none">
      <path d={d} fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      <circle cx={x(last)} cy={y(points[last])} r={1.75} fill="currentColor" />
    </svg>
  )
}
