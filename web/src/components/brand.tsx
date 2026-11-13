export function BrandMark({ compact = false }: { compact?: boolean }) {
  return (
    <span className="flex items-center gap-2 font-semibold tracking-tight">
      <span className="relative grid size-8 shrink-0 place-items-center rounded-lg bg-indigo-600 text-lg font-bold text-white">s<span className="absolute -right-0.5 -top-1 text-xs">↗</span></span>
      {!compact && <span className="text-lg">smashy</span>}
    </span>
  )
}
