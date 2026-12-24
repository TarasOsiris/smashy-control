import { ChevronRight, Filter, Globe, Megaphone, Smartphone, Wallet } from "lucide-react"
import type { App } from "@/lib/applog"
import { money, number } from "@/lib/format"
import { funnel, FUNNEL_DAYS, shareOf, sharePercent } from "@/lib/funnel"
import { useAds, useAnalytics, useAppsData, useWebsiteOverview } from "@/lib/queries"

type Step = { label: string; value: number | null; share?: number | null; of?: string; display?: string }


/** One line of steps, each with its share of the step before and a bar scaled to the line's first step. */
function Steps({ title, icon: Icon, steps, note }: { title: string; icon: typeof Filter; steps: Step[]; note?: string }) {
  const top = Math.max(1, ...steps.map((s) => s.value ?? 0))
  return (
    <div className="funnel-line">
      <h3 className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-muted-foreground"><Icon className="size-3.5" aria-hidden />{title}</h3>
      <ol className="grid grid-cols-2 gap-2 sm:flex sm:items-stretch">
        {steps.map((s, i) => (
          <li key={s.label} data-step={s.label} className="flex min-w-0 items-center gap-1 sm:flex-1">
            {i > 0 && <ChevronRight className="hidden size-4 shrink-0 text-muted-foreground sm:block" aria-hidden />}
            <div className="min-w-0 flex-1 rounded-md border bg-background px-2.5 py-2">
              <div className="truncate text-xs text-muted-foreground" title={s.label}>{s.label}</div>
              <div className="text-lg font-semibold tabular-nums">{s.display ?? (s.value === null ? "—" : number(s.value))}</div>
              <div className="truncate text-xs text-muted-foreground">{s.share != null ? <><b className="font-medium text-foreground">{sharePercent(s.share)}</b> {s.of}</> : s.of ?? " "}</div>
              <div aria-hidden className="mt-1.5 h-1 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-sky-600 dark:bg-sky-400" style={{ width: `${Math.round(((s.value ?? 0) / top) * 100)}%` }} /></div>
            </div>
          </li>
        ))}
      </ol>
      {note && <p className="mt-1 text-xs text-muted-foreground">{note}</p>}
    </div>
  )
}

/** From opening the app to renewing, over 90 days, and what Apple Ads returned for what it cost (owner only). */
export function FunnelSection({ app }: { app: App }) {
  const data = useAppsData().data, analytics = useAnalytics().data, ads = useAds(app.id, true, FUNNEL_DAYS).data
  const website = useWebsiteOverview().data?.apps?.find((w) => w.appId === app.id)
  if (!data) return null
  const f = funnel(data, app, analytics, ads, Date.now(), website)
  if (!f.website && !f.app && !f.subscriptions && !f.ads) return null
  const s = f.subscriptions
  return (
    <section className="funnel mb-4 rounded-lg border bg-card">
      <header className="border-b px-4 py-3">
        <h2 className="flex items-center gap-1.5 text-sm font-semibold"><Filter className="size-4 text-muted-foreground" aria-hidden />From first open to renewal</h2>
        <p className="mt-0.5 text-xs text-muted-foreground">The last {FUNNEL_DAYS} days, every platform. Each step’s share is of the step before it.</p>
      </header>
      <div className="grid gap-4 px-4 py-3">
        {f.website && (
          <Steps title="Landing page (Google Analytics)" icon={Globe} steps={[
            { label: "Website visitors", value: f.website.visitors },
            { label: "Engaged sessions", value: f.website.engagedSessions, share: shareOf(f.website.engagedSessions, f.website.sessions), of: `of ${number(f.website.sessions)} sessions` },
            ...(f.website.storeClicks > 0 ? [{ label: "Store link clicks", value: f.website.storeClicks, ...(f.website.storeClickUsers !== null ? { share: shareOf(f.website.storeClickUsers, f.website.visitors), of: "of visitors" } : {}) }] : []),
          ]} />
        )}
        {f.app && (
          <Steps title="In the app (PostHog)" icon={Smartphone} steps={[
            { label: "People who opened the app", value: f.app.people },
            { label: "Saw the paywall", value: f.app.paywall, share: shareOf(f.app.paywall, f.app.people), of: "of people" },
            { label: "Started a trial or bought", value: f.app.bought, share: shareOf(f.app.bought, f.app.paywall), of: "of paywall views" },
          ]} note="People count once per platform; someone on iPhone and Mac counts twice." />
        )}
        {s && (
          <Steps title="Subscriptions (RevenueCat)" icon={Wallet} steps={[
            ...(s.newCustomers !== null ? [{ label: "New customers", value: s.newCustomers }] : []),
            { label: "Trials started", value: s.trials, share: shareOf(s.trials, s.newCustomers), of: s.newCustomers ? "of new customers" : undefined },
            ...(s.trialConversions !== null ? [{ label: "Trials converted", value: s.trialConversions, share: shareOf(s.trialConversions, s.completedTrials), of: s.completedTrials ? `of ${number(s.completedTrials)} finished trials` : undefined }] : []),
            { label: "New paid subscriptions", value: s.newPaid },
            { label: "Renewals", value: s.renewals },
          ]} note={s.refunds ? `${number(s.refunds)} refunded in the same days.` : undefined} />
        )}
        {f.ads && (
          <Steps title={`Apple Ads (since ${f.ads.since})`} icon={Megaphone} steps={[
            { label: "Spent", value: f.ads.spend, display: money(f.ads.spend, f.ads.currency) },
            { label: "Trials from ads", value: f.ads.trials },
            { label: "Paying customers", value: f.ads.paying },
            { label: "They paid", value: f.ads.revenue, display: money(f.ads.revenue, "USD") },
            { label: "Return on ad spend", value: null, display: f.ads.roas !== null ? `${f.ads.roas.toFixed(2)}×` : "—", of: f.ads.roas !== null ? (f.ads.roas >= 1 ? "paid back" : "not paid back yet") : `spend is in ${f.ads.currency}` },
          ]} note="Revenue is what the customers the ads brought paid so far, before store fees, so the return grows as they renew." />
        )}
      </div>
    </section>
  )
}
