import { useState, type ReactNode } from "react"
import { ArrowDown, ArrowUp, CircleCheck, CircleHelp, CircleX, ClipboardList, Copy, ExternalLink, Gauge, KeyRound, Lightbulb, ListChecks, MessageSquareQuote, Swords, Target, TextCursorInput, TriangleAlert, type LucideIcon } from "lucide-react"
import type { App } from "@/lib/applog"
import { humanize, keywordRows, keywordTone, lowerIsBetter, marketLabel, metricDelta, metricSeries, resultTone, STRATEGY_LABEL, storeLink, verdictLabel, type AsoListing, type AsoMarket, type AsoMetric, type KeywordRow } from "@/lib/aso"
import { dayLabel, number, relative } from "@/lib/format"
import { useAso } from "@/lib/queries"
import { useParam } from "@/lib/router"
import { cn } from "@/lib/utils"
import { StatusPill } from "@/components/chips"
import { PlatformIcon } from "@/components/platform-icon"
import { TrendLine } from "@/components/trend-line"
import { useToast } from "@/components/toaster"
import { Button } from "@/components/ui/button"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { Skeleton } from "@/components/ui/skeleton"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"

function Section({ title, icon: Icon, description, action, children, className }: { title: string; icon: LucideIcon; description?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("min-w-0 rounded-lg border bg-card", className)}>
      <header className="flex flex-wrap items-start justify-between gap-2 border-b px-4 py-3">
        <div className="min-w-0">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold"><Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />{title}</h3>
          {description && <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>}
        </div>
        {action}
      </header>
      <div className="px-4 py-3">{children}</div>
    </section>
  )
}

/** Places gained (green, up) or lost (red, down) in a ranking; positive is always better. */
function Moved({ by, unit = "" }: { by: number | null | undefined; unit?: string }) {
  if (by == null || by === 0) return null
  return (
    <span className={cn("inline-flex items-center text-xs font-medium tabular-nums", by > 0 ? "text-emerald-700 dark:text-emerald-300" : "text-destructive")}>
      {by > 0 ? <ArrowUp className="size-3" aria-hidden /> : <ArrowDown className="size-3" aria-hidden />}{number(Math.abs(Math.round(by * 10) / 10))}{unit}
      <span className="sr-only">{by > 0 ? " better" : " worse"} than the previous report</span>
    </span>
  )
}

function Metric({ m, market }: { m: AsoMetric; market: AsoMarket }) {
  const rank = lowerIsBetter(m.key)
  const series = metricSeries(market.history, m.key).filter((v): v is number => v != null)
  const value = m.value == null ? "—" : rank ? `#${number(m.value)}` : m.of != null ? <>{number(m.value)}<span className="text-sm font-normal text-muted-foreground"> / {number(m.of)}</span></> : number(m.value)
  return (
    <div className="rounded-lg border bg-card px-3 py-2.5" data-metric={m.key}>
      <dt className="truncate text-xs text-muted-foreground" title={m.label}>{rank ? `Chart · ${m.label}` : m.label}</dt>
      <dd className="mt-0.5 flex items-end justify-between gap-2">
        <span className="text-xl font-semibold tabular-nums">{value}</span>
        <TrendLine values={rank ? series.map((v) => -v) : series} />
      </dd>
      <dd className="mt-0.5 flex flex-wrap items-center gap-x-1 text-xs text-muted-foreground">
        {m.note ? <span>{m.note}</span> : market.history.length > 1 ? <><Moved by={metricDelta(market.history, m)} /><span>vs {dayLabel(market.history[1].dataDate)}</span></> : <span>First report</span>}
      </dd>
    </div>
  )
}

const CHECK_ICON: Record<string, LucideIcon> = { good: CircleCheck, warn: TriangleAlert, bad: CircleX }
const CHECK_TINT: Record<string, string> = { good: "text-emerald-600 dark:text-emerald-400", warn: "text-amber-600 dark:text-amber-400", bad: "text-destructive" }
const CHANGE_TINT: Record<string, string> = { new: "text-muted-foreground", entered: "text-emerald-700 dark:text-emerald-300", dropped: "text-destructive" }

function KeywordTable({ rows, market }: { rows: KeywordRow[]; market: AsoMarket }) {
  const [open, setOpen] = useState<string | null>(null)
  if (!rows.length) return <p className="py-4 text-center text-xs text-muted-foreground">No keywords in this report.</p>
  return (
    <div className="-mx-4 overflow-x-auto">
      <table className="w-full min-w-[640px] text-sm">
        <thead className="text-left text-xs text-muted-foreground">
          <tr className="border-b">
            <th className="px-4 pb-2 font-medium">Keyword</th>
            <th className="px-2 pb-2 text-right font-medium">Rank ({market.country.toUpperCase()})</th>
            <th className="px-2 pb-2 font-medium"><span className="sr-only">Rank history</span></th>
            <th className="px-2 pb-2 text-right font-medium" title="Google interest, last 12 months against the 12 before">Search trend</th>
            <th className="px-4 pb-2 font-medium">Verdict</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((k) => (
            <tr key={k.keyword} className="cursor-pointer border-b last:border-0 align-top hover:bg-muted/40" onClick={() => setOpen(open === k.keyword ? null : k.keyword)}>
              <td className="px-4 py-2">
                <button type="button" className="text-left font-medium hover:underline" aria-expanded={open === k.keyword}>{k.keyword}</button>
                {k.suggested && <span className="ml-1.5 text-[11px] text-muted-foreground" title="Shows up in store search suggestions">suggested</span>}
                {open === k.keyword ? (
                  <div className="mt-1 space-y-0.5 text-xs text-muted-foreground">
                    {k.reason && <p>{k.reason}</p>}
                    {k.leader && <p>Leader: {k.leader}</p>}
                  </div>
                ) : k.reason && <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">{k.reason}</p>}
              </td>
              <td className="px-2 py-2 text-right tabular-nums">
                <div className="font-semibold">{k.rank != null ? `#${k.rank}` : <span className="font-normal text-muted-foreground">200+</span>}</div>
                {k.change === "moved" ? <Moved by={k.improved} /> : k.change && <div className={cn("text-[11px]", CHANGE_TINT[k.change])}>{k.change === "dropped" ? "dropped out" : k.change}</div>}
              </td>
              <td className="px-2 py-2.5"><TrendLine values={k.series.map((v) => (v == null ? -201 : -v))} label={`Rank over ${k.series.length} reports`} /></td>
              <td className="px-2 py-2 text-right text-xs tabular-nums">{k.trend == null ? <span className="text-muted-foreground">—</span> : <span className={cn(k.trend > 0 ? "text-emerald-700 dark:text-emerald-300" : k.trend < 0 ? "text-destructive" : "text-muted-foreground")}>{k.trend > 0 ? "+" : ""}{k.trend}%</span>}</td>
              <td className="px-4 py-2"><StatusPill tone={keywordTone(k.verdict)}>{k.verdict ?? "—"}</StatusPill></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** A suggested field with its length against the store's limit, a copy button, and the live text when it differs. */
function CopyField({ label, value, limit, live }: { label: string; value?: string | null; limit: number; live?: string | null }) {
  const toast = useToast()
  if (!value) return null
  const copy = async () => { try { await navigator.clipboard.writeText(value); toast(`${label} copied.`) } catch { toast("Select the text and copy it.", true) } }
  return (
    <div className="grid min-w-0 gap-0.5">
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>{label}</span>
        <span className="flex items-center gap-1 tabular-nums"><span className={cn(value.length > limit && "text-destructive")}>{value.length}/{limit}</span>
          <Button variant="ghost" size="icon" className="size-6" onClick={copy} aria-label={`Copy ${label.toLowerCase()}`}><Copy className="size-3.5" /></Button></span>
      </div>
      <p className="rounded-md border bg-muted/30 px-2.5 py-1.5 font-mono text-xs break-all">{value}</p>
      {live && live !== value && <p className="text-xs text-muted-foreground">Live: {live}</p>}
    </div>
  )
}

function Listing({ listing, live, android }: { listing: AsoListing; live?: { title?: string; subtitle?: string | null; short_description?: string | null }; android: boolean }) {
  const second = android ? "short_description" : "subtitle"
  return (
    <div className="grid gap-3">
      <CopyField label="Title" value={listing.title} limit={30} live={live?.title} />
      <CopyField label={android ? "Short description" : "Subtitle"} value={listing[second]} limit={android ? 80 : 30} live={live?.[second]} />
      {!android && <CopyField label="Keywords field" value={listing.keywords} limit={100} />}
      {!!listing.removed?.length && (
        <ul className="space-y-0.5 text-xs text-muted-foreground">
          {listing.removed.map((r, i) => <li key={i}><span className="font-medium text-foreground line-through decoration-muted-foreground">{r.word}</span> — {r.reason}</li>)}
        </ul>
      )}
    </div>
  )
}

function MarketReport({ market }: { market: AsoMarket }) {
  const r = market.report
  const [verdict, tone] = verdictLabel(r.summary?.verdict)
  const keywords = keywordRows(market)
  const recs = [...(r.recommendations ?? [])].sort((a, b) => (a.priority ?? 99) - (b.priority ?? 99))
  const android = market.platform === "android"
  const listing = r.metadata?.listings?.[0]
  const live = listing ? r.listing_now?.[listing.lang] : undefined
  const strategies = Object.entries((listing && r.strategies?.items?.[listing.lang]) ?? Object.values(r.strategies?.items ?? {})[0] ?? {})
  const rivals = (r.voices?.apps ?? []).filter((a) => a.role !== "own" && (a.themes?.length ?? 0) > 0)
  const actions = r.voices?.actions ?? []
  const unused = (r.unused?.items ?? []).filter((u) => u.potential === "high" || u.potential === "medium").slice(0, 16)
  const targets = keywords.filter((k) => k.verdict === "target").length
  const moved = keywords.filter((k) => k.improved != null)
  const up = moved.filter((k) => k.improved! > 0).length + keywords.filter((k) => k.change === "entered").length, down = moved.filter((k) => k.improved! < 0).length + keywords.filter((k) => k.change === "dropped").length
  return (
    <div className="grid gap-4">
      <section className="rounded-lg border bg-card px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <StatusPill tone={tone}>{verdict}</StatusPill>
          <span className="text-xs text-muted-foreground">Report of {dayLabel(market.dataDate)}{market.history.length > 1 && ` · ${market.history.length} weekly reports`}</span>
        </div>
        {r.summary?.headline && <p className="mt-2 text-base font-medium text-pretty">{r.summary.headline}</p>}
        {!!r.summary?.bullets?.length && <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">{r.summary.bullets.map((b, i) => <li key={i}>{b}</li>)}</ul>}
        {!!r.data_warnings?.length && <p className="mt-2 flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-300"><TriangleAlert className="mt-0.5 size-3.5 shrink-0" />{r.data_warnings.join(" ")}</p>}
      </section>

      {!!r.metrics?.length && <dl className="grid grid-cols-2 gap-2 lg:grid-cols-4">{r.metrics.map((m) => <Metric key={m.key} m={m} market={market} />)}</dl>}

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="What to do next" icon={Lightbulb} description="Pumf’s changes in priority order">
          {recs.length ? (
            <ol className="space-y-3">
              {recs.map((x, i) => (
                <li key={x.key ?? i} className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 text-sm">
                  <span className="flex size-6 items-center justify-center rounded-full bg-muted text-xs font-semibold tabular-nums">{i + 1}</span>
                  <div className="min-w-0">
                    <p className="font-medium text-pretty">{x.action}</p>
                    {x.why && <p className="mt-0.5 text-xs text-muted-foreground">{x.why}</p>}
                    <p className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                      {x.effort && <span>Effort <b className="font-medium text-foreground">{x.effort}</b></span>}
                      {x.expected && <span>Expect: {x.expected}</span>}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          ) : <p className="text-xs text-muted-foreground">No recommendations this week.</p>}
          {!!r.results?.length && (
            <div className="mt-4 border-t pt-3">
              <h4 className="mb-2 text-xs font-semibold text-muted-foreground">How last advice worked out</h4>
              <ul className="space-y-2">
                {r.results.map((x, i) => (
                  <li key={x.rec_key ?? i} className="text-xs">
                    <div className="flex flex-wrap items-center gap-2"><StatusPill tone={resultTone(x.verdict)}>{humanize(x.verdict)}</StatusPill>{x.before != null && x.after != null && <span className="tabular-nums text-muted-foreground">{number(x.before)} → {number(x.after)}</span>}{x.done_at && <span className="text-muted-foreground">done {dayLabel(x.done_at.slice(0, 10))}</span>}</div>
                    {x.evidence && <p className="mt-1 text-muted-foreground">{x.evidence}</p>}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Section>

        <Section title="Listing checks" icon={ListChecks} description={r.checks?.length ? `${r.checks.filter((c) => c.status === "good").length} of ${r.checks.length} look good` : undefined}>
          <ul className="space-y-2">
            {(r.checks ?? []).map((c) => {
              const Icon = CHECK_ICON[c.status] ?? CircleHelp
              return (
                <li key={c.key} className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 text-sm">
                  <Icon className={cn("mt-0.5 size-4", CHECK_TINT[c.status] ?? "text-muted-foreground")} aria-label={c.status} />
                  <div><span className="font-medium">{c.label}</span><p className="text-xs text-muted-foreground">{c.finding}</p></div>
                </li>
              )
            })}
          </ul>
        </Section>
      </div>

      <Section title="Keywords" icon={KeyRound}
        description={<>{targets} to target · {keywords.length} tracked{market.history.length > 1 && <> · since {dayLabel(market.history[1].dataDate)}: <span className="text-emerald-700 dark:text-emerald-300">{up} up</span>, <span className="text-destructive">{down} down</span></>}. Select a row for Pumf’s reasoning.</>}>
        <KeywordTable rows={keywords} market={market} />
      </Section>

      <div className="grid gap-4 lg:grid-cols-2">
        {listing && (
          <Section title="Suggested listing" icon={TextCursorInput} description={`Paste-ready ${android ? "Google Play" : "App Store"} metadata (${listing.lang.toUpperCase()})`}>
            <Listing listing={listing} live={live} android={android} />
          </Section>
        )}
        {r.niche && (
          <Section title="Niche & competitors" icon={Swords} description={r.niche.definition}>
            <div className="mb-3 grid grid-cols-2 gap-2 text-xs">
              {([["Demand", r.niche.demand, r.niche.demand_note], ["Competition", r.niche.competition, r.niche.competition_note]] as const).map(([label, value, note]) => (
                <div key={label} className="rounded-md border bg-muted/20 px-2.5 py-2"><div className="text-muted-foreground">{label}</div><div className="text-sm font-semibold capitalize">{value ?? "—"}</div>{note && <p className="mt-0.5 text-muted-foreground">{note}</p>}</div>
              ))}
            </div>
            <ul className="divide-y text-sm">
              {(r.niche.competitors ?? []).map((c) => {
                const href = storeLink(market.platform, market.country, c.app_id)
                return (
                  <li key={c.app_id} className="py-1.5">
                    <div className="flex items-baseline justify-between gap-2">
                      {href ? <a href={href} target="_blank" rel="noopener noreferrer" className="min-w-0 truncate font-medium hover:underline">{c.name}<ExternalLink className="ml-1 inline size-3 text-muted-foreground" /></a> : <span className="min-w-0 truncate font-medium">{c.name}</span>}
                      <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{c.rating != null ? `${c.rating}★` : "no rating"} · {c.reviews ?? "0"}</span>
                    </div>
                    <p className="text-xs text-muted-foreground">{[c.position, c.why_relevant].filter(Boolean).join(" — ")}</p>
                  </li>
                )
              })}
            </ul>
            {!!r.niche.gaps?.length && <div className="mt-3 border-t pt-2"><h4 className="text-xs font-semibold text-muted-foreground">Gaps to own</h4><ul className="mt-1 list-disc pl-5 text-xs">{r.niche.gaps.map((g, i) => <li key={i}>{g}</li>)}</ul></div>}
          </Section>
        )}
      </div>

      {(rivals.length > 0 || actions.length > 0) && (
        <Section title="What reviews say" icon={MessageSquareQuote} description="Complaint themes in your rivals’ reviews, and what to do about them">
          {!!actions.length && <ul className="mb-3 space-y-1.5">{actions.map((a, i) => <li key={i} className="flex items-start gap-2 text-sm"><Target className="mt-0.5 size-4 shrink-0 text-muted-foreground" />{a.action}</li>)}</ul>}
          <div className="grid gap-3 md:grid-cols-2">
            {rivals.slice(0, 4).map((a) => (
              <div key={a.id} className="rounded-md border px-3 py-2">
                <div className="flex items-baseline justify-between gap-2 text-sm"><span className="truncate font-medium">{a.name}</span><span className="shrink-0 text-xs text-muted-foreground">{number(a.n)} reviews</span></div>
                <ul className="mt-1.5 space-y-1.5">
                  {(a.themes ?? []).filter((t) => t.kind === "pain").slice(0, 3).map((t) => (
                    <li key={t.id} className="text-xs">
                      <div className="flex justify-between gap-2"><span className="font-medium">{t.label}</span><span className="tabular-nums text-muted-foreground">{t.share != null ? `${Math.round(t.share * 100)}%` : number(t.count)}{t.avg_rating != null && ` · ${t.avg_rating}★`}</span></div>
                      {t.quotes?.[0] && <p className="mt-0.5 line-clamp-2 text-muted-foreground">“{t.quotes[0].text.replace(/^[“"]|[”"]$/g, "")}”</p>}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </Section>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        {strategies.length > 0 && (
          <Section title="Alternative listings" icon={ClipboardList} description="Estimated change against the current listing">
            <ul className="divide-y text-sm">
              {strategies.map(([key, s]) => (
                <li key={key} className="py-2">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-medium">{STRATEGY_LABEL[key] ?? key}</span>
                    {s.impact && <span className="text-xs tabular-nums text-muted-foreground">{s.impact.installs != null && <>installs <Moved by={s.impact.installs} unit="%" /></>}{s.impact.impressions != null && <> · impressions <Moved by={s.impact.impressions} unit="%" /></>}</span>}
                  </div>
                  <p className="mt-0.5 text-xs">{[s.title, android ? s.short_description : s.subtitle].filter(Boolean).join(" — ")}</p>
                  {s.keywords && <p className="mt-0.5 break-words font-mono text-[11px] text-muted-foreground">{s.keywords}</p>}
                </li>
              ))}
            </ul>
          </Section>
        )}
        {unused.length > 0 && (
          <Section title="Untapped phrases" icon={Gauge} description={`Searches the listing doesn’t cover yet${r.unused?.total ? ` (${number(r.unused.total)} found)` : ""}`}>
            <ul className="flex flex-wrap gap-1.5">
              {unused.map((u, i) => (
                <li key={i} title={u.reason} className={cn("rounded-md border px-2 py-1 text-xs", u.potential === "high" ? "border-emerald-500/30 bg-emerald-500/5" : "bg-muted/30")}>
                  {u.phrase}{u.google_volume ? <span className="ml-1 tabular-nums text-muted-foreground">{number(u.google_volume)}/mo</span> : null}
                </li>
              ))}
            </ul>
          </Section>
        )}
      </div>
    </div>
  )
}

/** Pumf.it App Review reports for one app: the latest weekly ASO report per market, with trends over earlier reports. */
export function AsoTab({ app }: { app: App }) {
  const query = useAso(app.id)
  const markets = query.data?.markets ?? []
  const [picked, setPicked] = useParam<string>("market", "")
  if (!query.data) return query.error ? <p role="alert" className="text-sm text-destructive">{query.error.message}</p> : <Skeleton className="h-48 rounded-lg" />
  if (!markets.length) {
    return (
      <Empty className="border">
        <EmptyHeader>
          <EmptyTitle>No Pumf.it reports yet</EmptyTitle>
          <EmptyDescription>
            Follow {app.name} in Pumf.it App Review and give the host import a Pumf API token (see “ASO reports” in the operator guide). Markets are matched by
            {app.ascId ? ` App Store ID ${app.ascId}` : " App Store ID"}{app.playPackage ? ` or Google Play package ${app.playPackage}` : ""}.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  }
  const market = markets.find((m) => String(m.market) === picked) ?? markets[0]
  return (
    <div className="aso-tab grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        {markets.length > 1 ? (
          <ToggleGroup type="single" variant="outline" size="sm" value={String(market.market)} onValueChange={(v) => v && setPicked(v)} aria-label="Market">
            {markets.map((m) => <ToggleGroupItem key={m.market} value={String(m.market)}><PlatformIcon platform={m.platform} className="size-3.5" />{marketLabel(m)}</ToggleGroupItem>)}
          </ToggleGroup>
        ) : <span className="inline-flex items-center gap-1.5 font-medium text-foreground"><PlatformIcon platform={market.platform} className="size-3.5" />{marketLabel(market)}</span>}
        <span className="flex items-center gap-2">
          <span>Pumf.it App Review · imported {relative(market.updated)}</span>
          <Button asChild variant="outline" size="sm"><a href="https://pumf.it" target="_blank" rel="noopener noreferrer">Open Pumf.it<ExternalLink /></a></Button>
        </span>
      </div>
      <MarketReport key={market.market} market={market} />
    </div>
  )
}
