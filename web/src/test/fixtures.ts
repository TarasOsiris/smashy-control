export const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` }
export const apps = () => ({
  platforms: ["iPhone", "iPad", "Watch", "Mac", "Android", "Windows", "Linux", "Web"],
  imports: { commits: Date.now(), releases: Date.now() - 3 * 3600000, purchases: Date.now() },
  apps: [
    { id: 1, slug: "captions-bro", name: "Captions Bro", platforms: ["iPhone", "iPad", "Mac", "Android"], platformKeys: ["ios", "mac", "android"], repos: ["TarasOsiris/caption-bro"], website: "https://captionsbro.app/", appStore: "", playStore: "", ascId: "6770987720", playPackage: "com.smashyapps.captionsbro", appcast: "", icon: "data:image/png;base64,iVBORw0KGgo=", iconAt: 1, total: 4, lastAt: Date.now(), posthogProject: 483956, sentryProjects: ["captions-bro", "captions-bro-android"] },
    { id: 2, slug: "screenshot-bro-win", name: "Screenshot Bro Windows", platforms: ["Windows"], platformKeys: ["windows"], repos: [], website: "", appStore: "", playStore: "", ascId: "", playPackage: "", appcast: "", icon: "", iconAt: 0, total: 1, lastAt: Date.now() },
  ],
})
const change = (id: number, extra: Record<string, unknown>) => ({ id, appId: 1, day: null, at: Date.now() - id * 1000, title: `Change ${id}`, details: "", platforms: "ios", source: "git", repo: "TarasOsiris/caption-bro", sha: String(id).repeat(40), url: "https://github.com/x/y", author: "TarasOsiris", coauthors: "", type: "feature", minor: false, marked: false, markedAt: null, ...extra })
export const changes = () => ({ changes: [
  change(11, { title: "<img src=x onerror=alert(1)> Karaoke highlighting", details: "Line 1\nLine 8 of the message", coauthors: "Claude Opus 5.5" }),
  change(14, { title: "Android playhead fix", type: "fix", platforms: "android", details: "The playhead stuck after seeking.\n\nHow to test:\nWhere: Android › Editor › any project\n1. Drag the playhead to the middle.\n2. Press Play.\nExpect: The playhead moves from where you dropped it.",
    screens: [
      { url: "/api/screens/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.jpg", thumb: "/api/screens/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa-t.jpg", caption: "Playhead after seeking", width: 738, height: 1600 },
      { url: "/api/screens/bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb.jpg", thumb: "/api/screens/bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb-t.jpg", caption: "", width: 738, height: 1600 },
    ] }),
  change(12, { title: "Old marked change", day: "2026-01-05", platforms: "mac", marked: true, source: "manual", sha: null }),
  change(15, { title: "Store keywords for 1.12", type: "aso", minor: true, day: "2026-01-05" }),
  change(16, { title: "Route searches to the product page", type: "aso", minor: true, day: "2026-01-05" }),
  change(13, { appId: 2, title: "Export crashes", platforms: "windows", day: "2026-01-04" }),
] })
export const releases = () => ({
  releases: [
    { id: 1, appId: 1, platform: "ios", store: "app_store", track: "App Store", version: "1.11", build: "", status: "READY_FOR_DISTRIBUTION", url: "", created: Date.now() - 5 * 86400000, updated: Date.now() },
    { id: 2, appId: 1, platform: "ios", store: "app_store", track: "App Store", version: "1.12", build: "", status: "WAITING_FOR_REVIEW", url: "https://appstoreconnect.apple.com/apps/1/distribution", created: Date.now() - 3600000, updated: Date.now() },
    { id: 3, appId: 1, platform: "android", store: "play", track: "production", version: "0.1.18", build: "27", status: "completed", url: "", created: Date.now() - 2 * 86400000, updated: Date.now() },
    { id: 4, appId: 1, platform: "mac", store: "direct", track: "", version: "1.13", build: "170", status: "published", url: "https://captionsbro.app/changelog", notes: "• Faster export\n• Karaoke styles", created: Date.now() - 4 * 86400000, updated: Date.now() },
  ],
  events: [
    { id: 21, releaseId: 2, at: Date.now() - 60000, status: "WAITING_FOR_REVIEW", first: 0, dated: 1, baseline: 0, appId: 1, platform: "ios", store: "app_store", track: "App Store", version: "1.12", build: "", url: "https://appstoreconnect.apple.com/apps/1/distribution" },
    { id: 22, releaseId: 3, at: Date.now() - 2 * 86400000, status: "completed", first: 1, dated: 0, baseline: 0, appId: 1, platform: "android", store: "play", track: "production", version: "0.1.18", build: "27", url: "" },
    { id: 23, releaseId: 3, at: Date.now() - 2 * 86400000, status: "completed", first: 1, dated: 0, baseline: 1, appId: 1, platform: "android", store: "play", track: "internal", version: "0.1.18", build: "27", url: "" },
    { id: 24, releaseId: 2, at: Date.now() - 120000, status: "READY_FOR_REVIEW", first: 0, dated: 1, baseline: 0, appId: 1, platform: "ios", store: "app_store", track: "App Store", version: "1.12", build: "", url: "https://appstoreconnect.apple.com/apps/1/distribution" },
    { id: 25, releaseId: 4, at: Date.now() - 4 * 86400000, status: "published", first: 1, dated: 1, baseline: 1, appId: 1, platform: "mac", store: "direct", track: "", version: "1.13", build: "170", url: "https://captionsbro.app/changelog", notes: "• Faster export\n• Karaoke styles\n• Mac menu bar\n• Fourth note" },
  ],
})
const customer = (id: number, extra: Record<string, unknown>) => ({ id, appId: 1, at: Date.now() - id * 1000, kind: "new", project: "f6cc2c24", customer: "$RCAnonymousID:004264b7a623430aab5ad041d7e2348a", product: "Captions Bro Yearly", period: "year", store: "app_store", country: "US", usd: 19.99, amount: 19.99, currency: "USD", ...extra })
/** The purchases import with one more full day: weekly figures end yesterday, because today is not over. */
export const purchasesToYesterday = () => { const p = purchases(); return { ...p, purchases: [...p.purchases, { ...p.purchases[0], day: new Date(Date.now() - 86400000).toISOString().slice(0, 10), revenue: 12.5 }] } }
export const purchases = () => ({
  purchases: [{ appId: 1, day: today(), currency: "USD", revenue: 50.94, transactions: 6, subscriptions: 2, trials: 1, refunds: 0, expired: 1, cancellations: 3, incomplete: 1 }],
  customers: [
    customer(41, {}),
    customer(43, { kind: "cancel", customer: "$RCAnonymousID:ffffffffffffffffffffffffffbbbbbb", product: "Captions Bro Pro Monthly", period: "month", store: "play_store", country: "DE", usd: 0, amount: 0, currency: "" }),
    customer(42, { kind: "trial", at: Date.now() - 3 * 86400000, usd: 0, amount: 0 }),
  ],
  usage: [
    { appId: 1, customer: "$RCAnonymousID:004264b7a623430aab5ad041d7e2348a", sessions: 12, timed: 10, totalMs: 10680000, days: 3, lastSeen: Date.now() - 2 * 3600000 },
    { appId: 1, customer: "$RCAnonymousID:ffffffffffffffffffffffffffbbbbbb", sessions: 0, timed: 0, totalMs: 0, days: 0, lastSeen: 0 },
  ],
  sources: [{ appId: 1, customer: "$RCAnonymousID:004264b7a623430aab5ad041d7e2348a", source: "Apple Search Ads", ads: true, campaign: "Captions Bro US", adGroup: "Discovery", keyword: "subtitles" }],
})
/** A UTC day some days ago, as PostHog days are. */
export const utcDay = (ago: number) => new Date(Date.now() - ago * 86400000).toISOString().slice(0, 10)
const version = (platform: string, version: string, users: number, weekUsers: number, events: Record<string, [number, number]> = {}) => ({ appId: 1, platform, version, firstSeen: Date.now() - 30 * 86400000, lastSeen: Date.now(), users, weekUsers, events })
/**
 * 90 days of Captions Bro: 10 iOS users from ads, 20 organic and 5 unknown, and 15 on Android; 3 paying customers a day. A fifth of
 * the users on the first 60 days. Each day 4 people install from ads on iOS (2 export a video, 2 come back the next day, 1 a week
 * later) and 6 on Android (1 exports, 1 comes back the next day). A return counts once its day has come.
 */
export const audience = () => ({
  updated: Date.now(),
  days: Array.from({ length: 90 }, (_, i) => 89 - i).flatMap((ago) => [["ios", "ads", 10, 1, 4, 2, 2, 1], ["ios", "organic", 20, 2], ["ios", "unknown", 5, 0], ["android", "unknown", 15, 0, 6, 1, 1, 0]]
    .map(([platform, source, users, customers, installs = 0, activated = 0, d1 = 0, d7 = 0]) => ({ day: utcDay(ago), platform, source, users: Number(users) / (ago >= 30 ? 5 : 1), customers,
      installs, activated, d1: ago >= 1 ? d1 : 0, d7: ago >= 7 ? d7 : 0, d30: 0 }))),
})
/** Captions Bro on Android: 0.1.18 just out next to 0.1.17, and three days ago paywall offerings failed for 15 people instead of about one. */
export const analytics = () => ({
  versions: [
    version("android", "", 518, 300),
    version("android", "0.1.15", 126, 20, { export_failed: [22, 2], export_started: [56, 25], paywall_offering_failed: [30, 20] }),
    version("android", "0.1.17", 112, 112, { export_failed: [0, 0], export_started: [44, 23], paywall_offering_failed: [9, 6], entitlement_resolve_timed_out: [47, 35] }),
    version("android", "0.1.18", 31, 31, { export_started: [2, 2], paywall_offering_failed: [3, 3], entitlement_resolve_timed_out: [12, 10] }),
  ],
  days: [
    ...Array.from({ length: 20 }, (_, i) => [1, utcDay(i), "android", "", "$active", 900, 120]),
    ...Array.from({ length: 16 }, (_, i) => [1, utcDay(i + 4), "android", "0.1.15", "paywall_offering_failed", 1, i % 2]),
    [1, utcDay(3), "android", "0.1.15", "paywall_offering_failed", 30, 12], [1, utcDay(3), "android", "0.1.17", "paywall_offering_failed", 4, 3],
    // Captions generated on the last 10 days: 30 a day on iOS over two versions, 10 on Android.
    ...Array.from({ length: 10 }, (_, i) => [[1, utcDay(i), "ios", "2.0", "transcription_completed", 20, 8], [1, utcDay(i), "ios", "2.1", "transcription_completed", 10, 4], [1, utcDay(i), "android", "0.1.17", "transcription_completed", 10, 5]]).flat(),
    // Each day 5 caption runs fail on iOS; Android sends no such event. 30 videos a day on iOS and 10 on Android; 3 iOS exports fail.
    // iOS captions take 2.5 s (median) and 30 s (90th percentile) over 30 runs.
    ...Array.from({ length: 10 }, (_, i) => [[1, utcDay(i), "ios", "2.1", "transcription_failed", 5, 2], [1, utcDay(i), "ios", "", "video_exported", 30, 10], [1, utcDay(i), "android", "", "video_exported", 10, 4],
      [1, utcDay(i), "ios", "2.1", "export_failed", 3, 1], [1, utcDay(i), "ios", "", "transcription_completed.seconds:p50", 2500, 30], [1, utcDay(i), "ios", "", "transcription_completed.seconds:p90", 30000, 30],
      [1, utcDay(i), "all", "", "transcription_completed.seconds:p50", 2500, 30], [1, utcDay(i), "all", "", "transcription_completed.seconds:p90", 30000, 30]]).flat(),
  ],
  crashFree: [
    crashFree("0.1.15", 114, 0.9211, 10), crashFree("0.1.17", 124, 0.9274, 6), crashFree("0.1.18", 30, 0.95, 1), crashFree("0.1.19", 4, 1, 0),
  ],
  issues: [
    issue("7812421531", { title: "SIGSEGV: Segfault", level: "fatal", unhandled: 1, users: 17, events: 65, version: "0.1.15", shortId: "CAPTIONS-BRO-ANDROID-D" }),
    issue("7812421532", { title: "PlaybackStallException: playback stalled at 15 ms", users: 11, events: 30, version: "0.1.17", status: "resolved", firstSeen: Date.now() - 3 * 86400000 }),
    issue("7812421533", { title: "A rare error", users: 3, events: 3 }),
    issue("7812421534", { title: "PurchasesException: not allowed", level: "info", users: 76, events: 128 }),
  ],
})
function crashFree(version: string, users: number, crashFreeUsers: number, newIssues: number) {
  return { appId: 1, platform: "android", version, release: `com.smashyapps.captionsbro@${version}+1`, sessions: users * 4, users, crashFreeUsers, crashFreeSessions: 0.9, newIssues, url: `https://nineva-studios.sentry.io/issues/?project=4512288825868288&query=firstRelease%3A%22${version}%22` }
}
function issue(id: string, extra: Record<string, unknown>) {
  return { appId: 1, id, shortId: "CAPTIONS-BRO-ANDROID-X", platform: "android", title: "", culprit: "", level: "error", unhandled: 0, status: "unresolved", substatus: "ongoing", firstSeen: Date.now() - 2 * 86400000 - 3600000, lastSeen: Date.now(), events: 1, users: 1, version: "", url: `https://nineva-studios.sentry.io/issues/${id}/`, ...extra }
}
const resource = (uuid: string, name: string, status: string, extra: Record<string, unknown> = {}) => ({ uuid, name, status, bot: false, type: "application", project: "main", environment: "production", url: "https://example.com", containers: [{ uuid: `${uuid}-c`, name: "app" }], canControl: true, dashboard: "https://coolify.example.com", meta: { display_name: "", note: "", favorite: 0 }, ...extra })
export const projects = () => ({ groups: [{ name: "main", uuid: "g" }], updatedAt: Date.now(), resources: [resource("bot", "ligas-ranking-bot", "running:healthy", { bot: true, type: "service" }), resource("stopped", "Legacy site", "exited:unhealthy")] })
export const bot = () => ({ stats: { chats: 7, active7d: 3, privateChats: 7, groupChats: 0, active1d: 1, subscriptions: 10, subscribedChats: 4, playersFollowed: 5, pendingClaims: 1, pending: 0, linkedChats: 2 }, players: 9, ready: true, version: "1",
  claims: [{ id: 1, userLabel: "Test user", playerName: "A Player", created: Date.now() }], feedback: [{ id: 1, userLabel: "<img src=x onerror=alert(1)>", text: "<script>alert(1)</script>", created: Date.now() }], profiles: [], dailyUsage: [], usage: [], popular: [] })
export const owner = { authenticated: true, setupRequired: false, owner: "taras", role: "owner", csrf: "csrf" }
export const member = { authenticated: true, setupRequired: false, owner: "partner@example.com", role: "apps", csrf: "csrf" }
export const admin = { ...member, role: "admin" }

/** Captions Bro customers: a subscriber from Apple Search Ads who hit a crash, an organic trial, a lifetime buyer and an ended trial. */
const H = 3600000, D = 86400000
export const SUBSCRIBER = "$RCAnonymousID:004264b7a623430aab5ad041d7e2348a"
const plan = (extra: Record<string, unknown> = {}) => ({ product: "Captions Bro Yearly", period: "year", store: "app_store", status: "active", autoRenew: "will_renew", startsAt: Date.now() - 30 * D, periodStartsAt: Date.now() - 30 * D,
  periodEndsAt: Date.now() + 335 * D, endsAt: Date.now() + 335 * D, access: true, usd: 39.98, country: "US", offering: "ofrng1", ...extra })
const rc = (extra: Record<string, unknown> = {}) => ({ firstSeen: Date.now() - 40 * D, lastSeen: Date.now() - 2 * H, appVersion: "1.11", country: "US", platform: "iOS", platformVersion: "Version 26.5", entitlements: ["Pro"],
  attributes: {}, aliases: [], subscriptions: [], purchases: [], experiment: null, ...extra })
export function subscriber(full: boolean) {
  const now = Date.now()
  const activity = { persons: ["9c8817f3-e912-5613-bc9f-424afd9980a9"], firstSeen: now - 40 * D, lastSeen: now - 2 * H, events: 120, days: 5, sessions: 7, versions: ["1.10", "1.11"], device: "iPhone15,4", os: "iOS", osVersion: "26.5", appVersion: "1.11", firstVersion: "1.10",
    daily: [[utcDay(0), 30, 2], [utcDay(3), 50, 3], [utcDay(30), 40, 2]] }
  const detail = {
    sessionUsage: { totalMs: 1200000, count: 4, longestMs: 510000 },
    sessionDurations: { s1: 150000 },
    top: [["Application Opened", 20, now], ["$screen", 50, now], ["export_started", 12, now], ["export_failed", 3, now]],
    recent: [[now - 2 * H - 60000, "$screen", "s1", "1.11", "Editor", {}], [now - 2 * H - 30000, "export_started", "s1", "1.11", "Export", { format: "mp4" }],
      [now - 2 * H - 20000, "export_failed", "s1", "1.11", "Export", { reason: "disk_full" }], [now - 2 * H, "export_failed", "s1", "1.11", "Export", { reason: "disk_full" }]],
    properties: { is_pro: "true", caption_locale: "en-US", $geoip_city_name: "Austin", $geoip_country_code: "US", $geoip_country_name: "United States", $os: "iOS", asa_attributed: "true" },
  }
  const crash = { id: "7574346377", shortId: "CAPTIONS-BRO-3", title: "WatchdogTermination: The OS watchdog terminated your app", level: "fatal", unhandled: true, platform: "ios", events: 2, firstSeen: now - 3 * D, lastSeen: now - 3 * D + 1000, versions: ["1.11"] }
  return {
    id: SUBSCRIBER, status: "active", spent: 39.98, updated: now - 600000,
    revenuecat: rc({ attributes: { $mediaSource: "Apple Search Ads", $campaign: "Captions Bro US", $keyword: "subtitles", $attConsentStatus: "notDetermined" }, subscriptions: [plan({ country: "GB" })] }),
    posthog: full ? { ...activity, ...detail, locale: "uk-UA" } : { ...activity, locale: "uk-UA", properties: { asa_attributed: "true" } },
    sentry: full ? { issues: [crash], days: [[utcDay(3), crash.id, 2]] } : { issues: [crash] },
  }
}
export const customers = () => ({
  links: { project: "f6cc2c24", posthog: 483956, posthogMatched: 2, sentry: 2, sentryMatched: 1 },
  customers: [
    subscriber(false),
    { id: "$RCAnonymousID:ffffffffffffffffffffffffffbbbbbb", status: "trialing", spent: 0, updated: Date.now(), sentry: null,
      revenuecat: rc({ country: "DE", subscriptions: [plan({ status: "trialing", usd: 0, country: "DE", periodEndsAt: Date.now() + 2 * D })] }),
      posthog: { firstSeen: Date.now() - 5 * D, lastSeen: Date.now() - 1 * D, events: 40, days: 2, sessions: 3, daily: [[utcDay(1), 40, 3]], properties: { asa_attributed: "false" } } },
    { id: "$RCAnonymousID:cccccccccccccccccccccccccc111111", status: "purchase", spent: 6.66, updated: Date.now(), posthog: null, sentry: null,
      revenuecat: rc({ country: "UA", lastSeen: Date.now() - 20 * D, purchases: [{ product: "Pro Lifetime", store: "app_store", at: Date.now() - 20 * D, usd: 6.66, status: "owned", country: "UA", offering: "" }] }) },
    { id: "$RCAnonymousID:dddddddddddddddddddddddddd222222", status: "expired", spent: 0, updated: Date.now(), posthog: null, sentry: null, revenuecat: rc({ country: "US", lastSeen: Date.now() - 60 * D }) },
  ],
})
export const customerDetail = () => ({
  links: customers().links,
  customer: subscriber(true),
  events: [
    { id: 90, appId: 1, at: Date.now() - 37 * D, kind: "trial", project: "f6cc2c24", customer: SUBSCRIBER, product: "Captions Bro Yearly", period: "year", store: "app_store", country: "US", usd: 0, amount: 0, currency: "USD" },
    { id: 91, appId: 1, at: Date.now() - 30 * D, kind: "conversion", project: "f6cc2c24", customer: SUBSCRIBER, product: "Captions Bro Yearly", period: "year", store: "app_store", country: "US", usd: 39.98, amount: 39.98, currency: "USD" },
  ],
})

/** The standard API: owner session plus all fixtures. */
export function routes(session: unknown = owner) {
  return (path: string) => {
    if (path === "/api/session") return session
    if (path === "/api/apps") return apps()
    if (path.startsWith("/api/changes?")) return changes()
    if (path.startsWith("/api/releases")) return releases()
    if (path.startsWith("/api/purchases")) return purchases()
    if (path.startsWith("/api/analytics")) return analytics()
    if (path.startsWith("/api/audience")) return audience()
    if (path.startsWith("/api/customers?")) return customers()
    if (path === "/api/customers/summary") return { apps: [{ appId: 1, customers: 3, paying: 2, subscribedNow: 1, inTrial: 0, atRisk: 2, atRiskMonthly: 7.32,
      riskReasons: [{ reason: "turned off renewal", customers: 1, monthly: 3.33 }, { reason: "payment failing", customers: 1, monthly: 3.99 }] }] }
    if (path === "/api/attention/snoozes") return { snoozes: [] }
    if (path.startsWith("/api/testing/triage") || path.startsWith("/api/release/notes")) return { status: "none", job: null, analysis: null, runnerOnline: true }
    if (path.startsWith("/api/reviews")) return reviews()
    if (path === "/api/website") return { apps: [] }
    if (path === "/api/aso") return { apps: [] }
    if (path.startsWith("/api/aso?")) return { appId: 1, markets: [] }
    if (path.startsWith("/api/website?")) return { appId: 1, propertyId: "", updated: 0, summary: {}, days: [], sources: {}, pages: {}, countries: {}, devices: {}, clicks: {} }
    if (path.startsWith("/api/customer?")) return customerDetail()
    if (path.startsWith("/api/projects?") || path === "/api/projects") return projects()
    if (path === "/api/bot") return bot()
    if (path === "/api/bot/website") return { site: "tennis-bot", propertyId: "", updated: 0, summary: {}, days: [], sources: {}, pages: {}, countries: {}, devices: {}, clicks: {} }
    if (path.startsWith("/api/bot/logs")) return { uuid: "bot", status: "running:healthy", logs: "2026-11-24T11:05:36Z 2026-11-24 11:05:36,658 INFO  io.ligasbot.Workers - Ranking refreshed: 2882 players, 0 alerts queued\n2026-11-24T11:06:32Z 2026-11-24 11:06:32,420 WARN  io.ligasbot.WebApp - Ligas HTTP 404", uptime: null, health: null, errors24h: 0, incidents: [], operations: [], audits: [] }
    if (path.includes("/logs")) return { logs: "INFO started\nERROR failed once" }
    if (path.endsWith("/module")) return { modules: [{ id: "service", title: "Service" }], module: { id: "service" }, uptime: 99, samples: 10, errors: 0, operations: [] }
    if (path.endsWith("/deployments")) return { history: [], rollbacks: [] }
    if (path.includes("/actions/")) return { message: "Action accepted by Coolify." }
    return undefined
  }
}

/** A happy App Store review and an unhappy Google Play one from yesterday, still without a reply. */
export const reviews = () => ({
  reviews: [
    { appId: 1, store: "play", id: "gp:unhappy", at: Date.now() - 86400000, rating: 1, title: "", body: "Export stops at 99%.", territory: "", language: "de", version: "0.1.18", responded: false },
    { appId: 1, store: "app_store", id: "as-happy", at: Date.now() - 2 * 86400000, rating: 5, title: "Great", body: "Love the karaoke captions.", territory: "USA", language: "", version: "", responded: true },
  ],
  ratings: [],
  summary: [{ appId: 1, platform: "ios", day: today(), count: 17, rating: 4.9, version: "1.11", versionCount: 17, versionRating: 4.9, countries: ["US"] }],
})
