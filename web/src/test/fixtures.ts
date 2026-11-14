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
export const purchases = () => ({
  purchases: [{ appId: 1, day: today(), currency: "USD", revenue: 50.94, transactions: 6, subscriptions: 2, trials: 1, refunds: 0, expired: 1, cancellations: 3, incomplete: 1 }],
  customers: [
    customer(41, {}),
    customer(43, { kind: "cancel", customer: "$RCAnonymousID:ffffffffffffffffffffffffffbbbbbb", product: "Captions Bro Pro Monthly", period: "month", store: "play_store", country: "DE", usd: 0, amount: 0, currency: "" }),
    customer(42, { kind: "trial", at: Date.now() - 3 * 86400000, usd: 0, amount: 0 }),
  ],
})
/** A UTC day some days ago, as PostHog days are. */
export const utcDay = (ago: number) => new Date(Date.now() - ago * 86400000).toISOString().slice(0, 10)
const version = (platform: string, version: string, users: number, weekUsers: number, events: Record<string, [number, number]> = {}) => ({ appId: 1, platform, version, firstSeen: Date.now() - 30 * 86400000, lastSeen: Date.now(), users, weekUsers, events })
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

/** The standard API: owner session plus all fixtures. */
export function routes(session: unknown = owner) {
  return (path: string) => {
    if (path === "/api/session") return session
    if (path === "/api/apps") return apps()
    if (path.startsWith("/api/changes?")) return changes()
    if (path.startsWith("/api/releases")) return releases()
    if (path.startsWith("/api/purchases")) return purchases()
    if (path.startsWith("/api/analytics")) return analytics()
    if (path.startsWith("/api/projects?") || path === "/api/projects") return projects()
    if (path === "/api/bot") return bot()
    if (path.includes("/logs")) return { logs: "INFO started\nERROR failed once" }
    if (path.endsWith("/module")) return { modules: [{ id: "service", title: "Service" }], module: { id: "service" }, uptime: 99, samples: 10, errors: 0, operations: [] }
    if (path.endsWith("/deployments")) return { history: [], rollbacks: [] }
    if (path.includes("/actions/")) return { message: "Action accepted by Coolify." }
    return undefined
  }
}
