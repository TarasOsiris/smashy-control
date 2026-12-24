import { useState } from "react"
import { useParam } from "@/lib/router"
import { useSession } from "@/lib/session"
import { ReplyDraft, reviewKey } from "./drafts"
import { ReviewGrowth } from "./review-growth"
import { Clock, Languages, Meh, MessageSquare, MessageSquareReply, Sparkles, Tag, ThumbsDown, ThumbsUp, type LucideIcon } from "lucide-react"
import { PlatformIcon, StoreIcon } from "@/components/platform-icon"
import { STORES as STORE, type App } from "@/lib/applog"
import { dateTime, plural, relative } from "@/lib/format"
import { stars, type Review } from "@/lib/insights"
import { useAppsData, useReviews } from "@/lib/queries"
import { playReviewAverage } from "@/lib/versions"
import { unanswered } from "@/lib/portfolio"
import { cn } from "@/lib/utils"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { Skeleton } from "@/components/ui/skeleton"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { countryName, flag, languageName } from "@/lib/countries"

const PLATFORM: Record<string, string> = { ios: "App Store (iPhone and iPad)", mac: "Mac App Store" }
const REVIEW_PLATFORM: Record<string, string> = { ios: "iOS / iPadOS", mac: "macOS", android: "Android", tvos: "tvOS", visionos: "visionOS" }
const RATINGS = ["all", "low", "mid", "high"] as const
const STORES = ["app_store", "play"] as const
type ReviewStore = (typeof STORES)[number]
type Filter = (typeof RATINGS)[number]
const FILTERS: Record<Filter, [string, (r: Review) => boolean, LucideIcon]> = {
  all: ["All", () => true, MessageSquare], low: ["1–2 ★", (r) => r.rating <= 2, ThumbsDown], mid: ["3 ★", (r) => r.rating === 3, Meh], high: ["4–5 ★", (r) => r.rating >= 4, ThumbsUp],
}

/** Recent store reviews with low ratings counted, for the tab's label. */
export function useLowReviews(app: App) {
  const since = Date.now() - 30 * 86400000
  return (useReviews(app.id).data?.reviews ?? []).filter((r) => r.appId === app.id && r.rating <= 2 && r.at >= since).length
}

/** Store ratings per platform and every review of the last six months, newest first. */
export function ReviewsTab({ app }: { app: App }) {
  const query = useReviews(app.id), [filter, setFilter] = useParam<Filter>("rating", "all", RATINGS)
  const [asked, setStore] = useParam<ReviewStore>("store", "app_store", STORES)
  const checked = useAppsData().data?.imports.reviews
  // The owner and admins can have Codex draft a reply to one review at a time.
  const { fullAccess } = useSession(), [drafting, setDrafting] = useState<string | null>(null)
  if (!query.data) return query.error ? <p role="alert" className="text-sm text-destructive">{query.error.message}</p> : <Skeleton className="h-48 rounded-lg" />
  const summary = (query.data.summary ?? []).filter((s) => s.appId === app.id), reviews = (query.data.reviews ?? []).filter((r) => r.appId === app.id)
  if (!summary.length && !reviews.length) return (
    <Empty className="border"><EmptyHeader><EmptyTitle>No reviews yet</EmptyTitle>
      <EmptyDescription>Ratings come from the public App Store listing and reviews from App Store Connect and Google Play, every three hours. Add the App Store ID or Play package in the app’s settings.</EmptyDescription></EmptyHeader></Empty>
  )
  // One store at a time: App Store unless only Google Play has anything (or Google Play was asked for).
  const has: Record<ReviewStore, boolean> = { app_store: summary.length > 0 || reviews.some((r) => r.store === "app_store"), play: reviews.some((r) => r.store === "play") }
  const store: ReviewStore = has[asked] ? asked : STORES.find((s) => s !== asked)!
  const storeReviews = reviews.filter((r) => r.store === store), shown = storeReviews.filter(FILTERS[filter][1])
  const play = store === "play" ? playReviewAverage(reviews, app) : null
  return (
    <div className="reviews-tab grid grid-cols-[minmax(0,1fr)] gap-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        {has.app_store && has.play && (
          <ToggleGroup type="single" variant="outline" value={store} onValueChange={(v) => v && setStore(v as ReviewStore)} aria-label="Store" className="max-w-full flex-wrap">
            {STORES.map((s) => {
              // Unanswered 1–2 star reviews counted as in the overview's attention item.
              const own = reviews.filter((r) => r.store === s), count = own.length, low = own.filter((r) => unanswered(r)).length
              return <ToggleGroupItem key={s} value={s} aria-label={`${STORE[s]}: ${plural(count, "review")}${low ? `, ${low} unhappy without a reply` : ""}`}>
                <StoreIcon store={s} />{STORE[s]}<span className="tabular-nums text-muted-foreground">{count}</span>{low > 0 && <span className="tabular-nums text-destructive">· {low} to answer</span>}
              </ToggleGroupItem>
            })}
          </ToggleGroup>
        )}
        {!!checked && <p className="reviews-checked text-xs text-muted-foreground" title={dateTime(checked)}>Stores checked {relative(checked)} · every 3 hours</p>}
      </div>
      {store === "play" && play && (
        <div data-rating="play" className="rating-card rounded-lg border bg-card px-4 py-3 sm:max-w-[calc(50%-0.25rem)]">
          <div className="flex items-center gap-1 text-xs text-muted-foreground"><StoreIcon store="play" />Google Play · reviews of the last 6 months</div>
          <div className="mt-1 flex items-baseline gap-2"><span className="text-2xl font-semibold tabular-nums">{play.average.toFixed(2)}</span>
            <span className="text-amber-500" aria-hidden>{stars(play.average)}</span><span className="text-sm text-muted-foreground">average of {plural(play.count, "review")}</span></div>
        </div>
      )}
      {store === "app_store" && summary.length > 0 && (
        <div className="grid gap-2 sm:grid-cols-2">
          {summary.map((s) => (
            <div key={s.platform} data-rating={s.platform} className="rating-card rounded-lg border bg-card px-4 py-3">
              <div className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground"><PlatformIcon platform={s.platform} />{PLATFORM[s.platform] ?? s.platform} · <span title={s.countries.map(countryName).join(", ")}>{s.countries.map((c) => flag(c) || c.toUpperCase()).join(" ")}</span>{s.countries.length === 1 && ` ${countryName(s.countries[0])}`}</div>
              <div className="mt-1 flex items-baseline gap-2"><span className="text-2xl font-semibold tabular-nums">{s.rating !== null ? s.rating.toFixed(2) : "—"}</span>
                <span className="text-amber-500" aria-hidden>{s.rating !== null && stars(s.rating)}</span><span className="text-sm text-muted-foreground">{plural(s.count, "rating")}</span></div>
              {s.version && s.versionCount > 0 && <div className="mt-1 text-xs text-muted-foreground">Version {s.version}: {s.versionRating !== null ? `${s.versionRating.toFixed(2)} ★` : "—"} from {plural(s.versionCount, "rating")}</div>}
            </div>
          ))}
        </div>
      )}
      <ReviewGrowth key={store} data={query.data} appId={app.id} store={store} />
      <div className="flex flex-wrap items-center gap-2">
        <ToggleGroup type="single" variant="outline" size="sm" value={filter} onValueChange={(v) => v && setFilter(v as Filter)} aria-label="Ratings" className="max-w-full flex-wrap">
          {(Object.keys(FILTERS) as Filter[]).map((f) => { const Icon = FILTERS[f][2]; return <ToggleGroupItem key={f} value={f}><Icon />{FILTERS[f][0]} {storeReviews.filter(FILTERS[f][1]).length}</ToggleGroupItem> })}
        </ToggleGroup>
      </div>
      {shown.length ? (
        <ul className="grid gap-2">
          {shown.slice(0, 200).map((r) => (
            <li key={`${r.store}-${r.id}`} data-review={r.id} className="review-item rounded-lg border bg-card px-4 py-3">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                <span className={cn("tracking-tight", r.rating <= 2 ? "text-destructive" : "text-amber-500")} aria-label={`${r.rating} of 5 stars`}>{stars(r.rating)}</span>
                {r.title && <strong className="font-medium">{r.title}</strong>}
                {r.responded && <span className="inline-flex items-center gap-1 text-xs text-muted-foreground"><MessageSquareReply className="size-3.5" />Replied</span>}
              </div>
              {r.body && <p className="mt-1 text-sm whitespace-pre-line">{r.body}</p>}
              <div className="mt-1 flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1"><Clock className="size-3 shrink-0" /><time dateTime={new Date(r.at).toISOString()}>{dateTime(r.at)}</time></span>
                <span className="review-platform inline-flex items-center gap-1"><PlatformIcon platform={r.platform || (r.store === "play" ? "android" : "")} className="size-3" />{REVIEW_PLATFORM[r.platform || (r.store === "play" ? "android" : "")] ?? "Platform unavailable"}</span>
                {r.territory && <span className="review-country">{flag(r.territory)} {countryName(r.territory)}</span>}
                {r.language && <span className="review-language inline-flex items-center gap-1" title="Google Play gives the reviewer's language, not their country"><Languages className="size-3 shrink-0" />{languageName(r.language)}</span>}
                <span className="inline-flex items-center gap-1"><Tag className="size-3 shrink-0" />{r.version ? `Version ${r.version}` : "Version unavailable"}</span>
                {fullAccess && drafting !== reviewKey(r) && (
                  <button type="button" onClick={() => setDrafting(reviewKey(r))} className={cn("draft-reply inline-flex items-center gap-1 font-medium text-foreground hover:underline", r.responded && "text-muted-foreground")}>
                    <Sparkles className="size-3 shrink-0" />{r.responded ? "Draft another reply" : "Draft a reply"}
                  </button>
                )}
              </div>
              {fullAccess && drafting === reviewKey(r) && <ReplyDraft app={app} review={r} onClose={() => setDrafting(null)} />}
            </li>
          ))}
        </ul>
      ) : <p className="rounded-lg border px-4 py-6 text-center text-sm text-muted-foreground">No reviews match.</p>}
      <p className="text-xs text-muted-foreground">{store === "app_store" ? "App Store platform and version are matched through the store’s version-specific review lists; unmatched details are marked unavailable." : "Google Play only lists text reviews from the last week, and gives the reviewer’s language rather than their country."}</p>
    </div>
  )
}
