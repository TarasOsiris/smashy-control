import { describe, expect, it } from "vitest"
import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { keywordRows, metricDelta, storeLink, verdictLabel, type AsoMarket, type AsoRun } from "@/lib/aso"
import { mockApi, renderApp } from "./harness"
import { routes } from "./fixtures"

const run = (runId: number, dataDate: string, reviews: number, chart: number | null, ranks: Record<string, number | null>): AsoRun => ({
  runId, dataDate, verdict: "fix_first",
  metrics: [{ key: "metric.reviews", label: "Ratings cnt", value: reviews }, { key: "metric.chart_rank.us.top-free.6008", label: "Photo & Video · US", value: chart }],
  ranks: Object.fromEntries(Object.entries(ranks).map(([k, v]) => [k, { us: v }])),
})
const market = (id: number, platform: string, extra: Partial<AsoMarket> = {}): AsoMarket => ({
  market: id, platform, storeId: "6770987720", country: "us", name: "Captions Bro", runId: 479, dataDate: "2026-12-01", finishedAt: 0, schemaVersion: 10, updated: Date.now() - 600000,
  report: {
    summary: { verdict: "fix_first", headline: "Ratings hold back good search ranks.", bullets: ["Only 4 ratings"] },
    metrics: [{ key: "metric.reviews", label: "Ratings cnt", value: 4 }, { key: "metric.chart_rank.us.top-free.6008", label: "Photo & Video · US", value: 80 }, { key: "metric.keywords_ranked.us", label: "Keywords in US top 200", value: 12, of: 16 }],
    checks: [{ key: "check.title", label: "Title keywords", status: "good", finding: "Ranks #16" }, { key: "check.reviews", label: "Review volume", status: "bad", finding: "1 rating" }],
    recommendations: [{ key: "b", priority: 2, action: "Watch auto caption", effort: "S" }, { key: "a", priority: 1, action: "Ask for ratings after export", effort: "S", expected: "10 ratings in a month" }],
    results: [{ rec_key: "a", verdict: "no_change", before: 1, after: 1, evidence: "Ratings stayed at 1" }],
    keywords: [
      { keyword: "captions", ranks: { us: 14 }, verdict: "keep", reason: "Climbed from #18 to #14." },
      { keyword: "auto caption", ranks: { us: 37 }, verdict: "target", reason: "Fell from #29 to #37.", leader: "AutoCap (#1)" },
      { keyword: "teleprompter", ranks: { us: null }, verdict: "target", reason: "Not ranked" },
      { keyword: "subtitle edit", ranks: { us: 68 }, verdict: "target" },
      { keyword: "caption maker", ranks: { us: null }, verdict: "drop" },
    ],
    keyword_trends: { items: { "auto caption": { stats: { change_pct: 103 } } } },
    metadata: { listings: [{ lang: "en", title: "Captions Bro: Auto Subtitles", subtitle: "Edit & Teleprompter", keywords: "add,edit,ai", removed: [{ word: "maker", reason: "no rank" }] }] },
    listing_now: { en: { title: "Captions Bro: Auto Subtitles", subtitle: "Teleprompter for Talking Video" } },
    niche: { demand: "rising", competition: "high", competitors: [{ app_id: "1541407007", name: "Captions: AI Edits Your Video", rating: 4.7, reviews: "39K", position: "#3" }], gaps: ["On-device privacy"] },
    voices: { actions: [{ action: "Reply to the 2-star review" }], apps: [{ id: "1541407007", name: "Captions: AI Edits Your Video", role: "rival", n: 265, themes: [{ id: "payments", label: "Subscription & price", kind: "pain", count: 104, share: 0.55, avg_rating: 1.3, quotes: [{ text: "Lost my credits" }] }] }] },
    unused: { total: 139, items: [{ phrase: "video prompter", potential: "high", google_volume: 880 }, { phrase: "meh", potential: "low" }] },
    strategies: { items: { en: { installs: { title: "Captions Bro: Auto Subtitles", subtitle: "Edits Videos & Teleprompter", impact: { installs: 13.2, impressions: 15.7 } } } } },
  },
  history: [run(479, "2026-12-01", 4, 80, { captions: 14, "auto caption": 37, teleprompter: null, "caption maker": null }), run(365, "2026-11-24", 1, 95, { captions: 18, "auto caption": 29, teleprompter: null, "caption maker": 12 }), run(273, "2026-11-17", 1, null, { captions: 20, "auto caption": 25 })],
  ...extra,
})

describe("Pumf.it reports", () => {
  it("orders keywords, compares ranks with the previous report and signs changes so that up is better", () => {
    const m = market(9, "ios")
    const rows = keywordRows(m)
    expect(rows.map((r) => r.keyword)).toEqual(["auto caption", "subtitle edit", "teleprompter", "captions", "caption maker"])
    expect(rows[4]).toMatchObject({ change: "dropped", improved: null })
    expect(rows[2].change).toBeNull()
    const auto = rows[0]
    expect(auto).toMatchObject({ rank: 37, change: "moved", improved: -8, trend: 103, series: [25, 29, 37] })
    expect(rows[1].change).toBe("new")
    expect(rows[3].improved).toBe(4)
    // Ratings went up 3; the chart position went from #95 to #80, 15 places better.
    expect(metricDelta(m.history, m.report.metrics![0])).toBe(3)
    expect(metricDelta(m.history, m.report.metrics![1])).toBe(15)
    expect(verdictLabel("fix_first")).toEqual(["Fix first", "pending"])
    expect(verdictLabel("brand_new")).toEqual(["Brand new", "neutral"])
    expect(storeLink("mac", "us", "123")).toBe("https://apps.apple.com/us/app/id123?platform=mac")
    expect(storeLink("android", "de", "com.example.app")).toBe("https://play.google.com/store/apps/details?id=com.example.app&gl=de")
    expect(storeLink("ios", "us", "javascript:alert(1)")).toBeNull()
  })

  it("shows the ASO tab with verdict, metrics, advice, keywords, listing, niche and market switch", async () => {
    const base = routes()
    const data = { appId: 1, markets: [market(9, "ios"), market(12, "mac", { report: { summary: { verdict: "grow", headline: "The Mac listing is growing." } }, history: [] })] }
    mockApi((path) => {
      if (path === "/api/aso") return { apps: [{ appId: 1, markets: [{ ...data.markets[0], recommendations: 2 }] }] }
      if (path.startsWith("/api/aso?")) return data
      return base(path)
    })
    await renderApp("#apps?app=captions-bro&tab=aso")
    await waitFor(() => expect(document.querySelector(".aso-tab")).not.toBeNull())
    const tab = document.querySelector(".aso-tab") as HTMLElement
    expect(within(screen.getByRole("tablist")).getByRole("tab", { name: /ASO/ })).toHaveTextContent("ASO2")
    expect(tab).toHaveTextContent("Fix first")
    expect(tab).toHaveTextContent("Ratings hold back good search ranks.")
    expect(tab.querySelector('[data-metric="metric.chart_rank.us.top-free.6008"]')).toHaveTextContent(/#80.*15/)
    expect(tab.querySelector('[data-metric="metric.keywords_ranked.us"]')).toHaveTextContent(/12\s*\/\s*16/)
    expect(tab.querySelector("ol li")).toHaveTextContent("Ask for ratings after export")
    expect(tab).toHaveTextContent("No change")
    expect(tab).toHaveTextContent("Keyword")
    expect(tab).toHaveTextContent("+103%")
    expect(tab).toHaveTextContent("200+")
    expect(tab).toHaveTextContent("dropped out")
    expect(tab).toHaveTextContent(/1 up, 2 down/)
    await userEvent.click(within(tab).getByRole("button", { name: "auto caption" }))
    expect(tab).toHaveTextContent("Leader: AutoCap (#1)")
    expect(tab).toHaveTextContent("Live: Teleprompter for Talking Video")
    expect(within(tab).getByRole("link", { name: /Captions: AI Edits Your Video/ })).toHaveAttribute("href", "https://apps.apple.com/us/app/id1541407007")
    expect(tab).toHaveTextContent("Subscription & price")
    expect(tab).toHaveTextContent("video prompter")
    expect(tab).not.toHaveTextContent("meh")
    expect(tab).toHaveTextContent("Max installs")
    await userEvent.click(within(tab).getByRole("radio", { name: /Mac · US/ }))
    await waitFor(() => expect(tab).toHaveTextContent("The Mac listing is growing."))
    expect(tab).toHaveTextContent("Grow")
  })

  it("explains how to connect Pumf.it when an app has no reports", async () => {
    mockApi(routes())
    await renderApp("#apps?app=captions-bro&tab=aso")
    expect(await screen.findByText("No Pumf.it reports yet")).toBeInTheDocument()
    expect(screen.getByText(/operator guide/)).toBeInTheDocument()
  })
})
