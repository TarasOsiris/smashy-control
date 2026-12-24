package com.smashy.admin

import io.ktor.http.*
import io.ktor.server.application.*
import io.ktor.server.request.*
import io.ktor.server.response.*
import io.ktor.server.routing.*
import io.ktor.utils.io.readRemaining
import kotlinx.coroutines.CancellationException
import kotlinx.io.readByteArray
import kotlinx.serialization.json.*
import java.time.DayOfWeek
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset
import java.time.temporal.ChronoUnit
import kotlin.math.abs
import kotlin.math.roundToLong
import kotlin.math.sqrt

class RpcError(val code: Int, override val message: String) : RuntimeException(message)

/** A tool Claude can call: what it reads (`scope`), its JSON Schema, and whether it changes anything. */
class McpTool(val name: String, val title: String, val scope: String, val description: String, val schema: JsonObject, val readOnly: Boolean = true, val destructive: Boolean = false,
              val additionalScope: String? = null, val run: suspend (JsonObject, Grant) -> JsonElement)
class McpPrompt(val name: String, val title: String, val scope: String, val description: String, val arguments: List<Triple<String, String, Boolean>>, val text: (JsonObject) -> String)

/** Log lines without the panel's credentials, Telegram bot tokens or bearer tokens. */
fun redactLogs(text: String, secrets: List<String>): String {
    var logs = text
    secrets.filter { it.length >= 8 }.forEach { logs = logs.replace(it, "[redacted]") }
    return logs.replace(Regex("\\b[0-9]{6,}:[A-Za-z0-9_-]{20,}"), "[telegram-token]").replace(Regex("(?i)Bearer\\s+[A-Za-z0-9_.|=-]+"), "Bearer [redacted]")
}

// JSON Schema pieces for tool inputs.
private fun schema(vararg p: Pair<String, JsonObject>, required: List<String> = emptyList()) = obj("type" to "object", "properties" to JsonObject(p.toMap()), "required" to required, "additionalProperties" to false)
private fun s(description: String, enum: Collection<String>? = null) = if (enum == null) obj("type" to "string", "description" to description) else obj("type" to "string", "description" to description, "enum" to enum.toList())
private fun i(description: String, min: Int, max: Int, default: Int? = null) = obj("type" to "integer", "description" to description, "minimum" to min, "maximum" to max, "default" to default).let { if (default == null) JsonObject(it - "default") else it }
private fun b(description: String, default: Boolean) = obj("type" to "boolean", "description" to description, "default" to default)
private fun strings(description: String, enum: Collection<String>) = obj("type" to "array", "description" to description, "items" to obj("type" to "string", "enum" to enum.toList()))
private val appOptional = "app" to s("App slug or name, such as captions-bro (list_apps names them). Leave out for every app.")
private val appRequired = "app" to s("App slug or name, such as captions-bro (list_apps names them).")
private val customerAnalysisInput = schema(appRequired, "customer" to s("RevenueCat customer ID."), required = listOf("app", "customer"))
private fun daysArg(default: Int, max: Int) = "days" to i("How many days back, counting today (UTC).", 1, max, default)
private val platformArg = "platform" to s("Only this platform.", AppLog.platformKeys)

/**
 * The Model Context Protocol server (Streamable HTTP, stateless JSON responses) behind `/mcp`: the panel's data as tools
 * for Claude. Each tool belongs to a scope the connection was granted, so app-log members, like in the panel, only reach the app log, and admin members reach everything.
 */
class Mcp(private val log: AppLog, private val db: Store, private val projects: ProjectControl, private val bot: BotControl, private val features: Features?,
          private val secrets: List<String>, private val screens: ChangeScreens? = null, private val insights: Insights = Insights(db)) {
    private val aso = Aso(db)
    internal val analyses by lazy {
        Analyses(db, log::apps, mapOf("customer" to ::customerContext, "review" to { app, key -> reviewContext(log, insights, app, key) },
            "notes" to ::notesContext, "triage" to { app, _ -> triageContext(app) }))
    }
    companion object {
        val versions = listOf("2025-11-25", "2025-06-18", "2025-03-26")
        private const val maxOutput = 200_000
        /** Store states of a version still on its way (the app log's IN_PROGRESS). */
        private val inProgress = setOf("WAITING_FOR_REVIEW", "IN_REVIEW", "PENDING_APPLE_RELEASE", "ACCEPTED", "PROCESSING_FOR_DISTRIBUTION", "PREPARE_FOR_SUBMISSION", "READY_FOR_REVIEW",
            "WAITING_FOR_EXPORT_COMPLIANCE", "PENDING_DEVELOPER_RELEASE", "inProgress", "draft", "halted")
        /** Status changes that happen to a version without anyone working on it. */
        private val passive = setOf("EXPIRED", "REPLACED_WITH_NEW_VERSION", "REMOVED_FROM_SALE", "DEVELOPER_REMOVED_FROM_SALE")
        private val customerFilters = listOf("all", "paying", "non_paying", "at_risk", "subscribers", "trials", "lapsed", "trial_ended", "billing_issues", "one_time", "free_access", "from_ads", "with_errors")
        private val customerKinds = "trial (trial started), new (new paid subscription), conversion (trial converted to paid), renewal, purchase (one-time purchase), " +
            "cancel (auto-renew turned off), trial_cancel (trial cancelled before its first payment), resume (auto-renew turned back on), billing (billing problem), expire (subscription ended), trial_end (trial ended unpaid), refund, family_share (Family Sharing access), family_end (Family Sharing ended)"
        const val instructions = "Smashy Control is the private dashboard of an indie studio's mobile and desktop apps and of the Coolify server its services run on. " +
            "Call list_apps first: it names the apps (every app argument takes a slug or name) and says when each data import last arrived; mention stale imports. " +
            "get_app_overview gives one app at a glance (headline figures, what is live, testing, reviews, issues, customers at risk). " +
            "Changes are default-branch GitHub commits; releases come from App Store Connect, TestFlight, Google Play and Sparkle appcasts; revenue and customers from RevenueCat; " +
            "usage and failures from PostHog; crashes from Sentry. Days are UTC and money is USD. Failure and crash-free rates count people, not events, and mean little " +
            "until 20 people are behind them; a release is only called better or worse than the one before when the change is large and statistically clear. " +
            "Customer IDs are RevenueCat IDs; keep customer details private. get_customer_analysis reads the saved Codex analysis, list_customer_analyses lists which customers have one, and request_customer_analysis queues a new one. " +
            "Tools that act (request_customer_analysis, project_action, reply_to_bot_feedback, decide_bot_claim) " +
            "require the actions permission: say exactly what you will do and wait for the account holder's go-ahead before calling one."
    }

    private fun apps() = log.apps()
    private fun slugs(): Map<Long, String> = apps().associate { it.long("id") to it.str("slug") }

    /** An app from its slug, name or ID; a unique part of a name works too ("captions"). */
    private fun app(arg: String?): JsonObject? {
        if (arg == null) return null
        val all = apps(); val key = arg.trim().lowercase()
        all.firstOrNull { it.str("slug") == key || it.str("name").lowercase() == key || it.long("id").toString() == key }?.let { return it }
        return all.filter { it.str("slug").contains(key.replace(' ', '-')) || it.str("name").lowercase().contains(key) }.singleOrNull()
            ?: throw IllegalArgumentException("Unknown app \"$arg\". Use one of: ${all.joinToString { it.str("slug") }}.")
    }
    private fun requireApp(args: JsonObject) = app(args.text("app")) ?: throw IllegalArgumentException("Name the app, one of: ${apps().joinToString { it.str("slug") }}.")
    private fun platform(args: JsonObject): String? = args.text("platform")?.lowercase()?.also { require(it in AppLog.platformKeys) { "Platform is one of ${AppLog.platformKeys.joinToString()}." } }
    private fun actor(grant: Grant) = (grant.member?.let { id -> "member:" + (db.rows("SELECT name FROM members WHERE id=?", id).firstOrNull()?.str("name") ?: id) } ?: db.owner().orEmpty()) + " via Claude"

    val tools: List<McpTool> = listOf(
        McpTool("list_apps", "List apps", "apps", "The studio's apps with their slugs, platforms, repositories, store links and linked Sentry/PostHog projects, and when each data import (commits, releases, purchases, analytics, sentry, portraits, ads, website, aso) last arrived. Start here.",
            schema()) { _, _ -> listApps() },
        McpTool("get_app_overview", "Get app overview", "apps", "One app at a glance, as its page in the panel opens: headline figures (monthly recurring revenue against 30 days ago, active subscriptions and trials, revenue, new subscribers and website visitors (without probably automated ones) over the 7 full days to yesterday against the 7 before, the store rating, crash-free users on each live version against the previous one), each platform's live version with its store, build and live date, the newest version on its way with its store status, changes waiting to be tested, unhappy reviews in the last 30 days, new crash and error issues this week, customers at risk (with the customers permission) and late imports.",
            schema(appRequired, required = listOf("app"))) { a, g -> appOverview(a, g) },
        McpTool("get_changes", "Get changes", "apps", "What shipped: default-branch GitHub commits per app, typed (feature, fix, ui = design, perf = performance, l10n = localization, aso, monetization, marketing, tooling, tests, docs, release = version bump, refactor, revert) and tagged by platform, with author, AI co-authors, whether someone marked it checked, and the captions of attached screenshots (testers see the images in the panel for 30 days). Details include the commit body with its 'How to test' guide.",
            schema(appOptional, daysArg(7, 90), "type" to s("Only this change type.", listOf("feature", "fix", "ui", "perf", "l10n", "aso", "monetization", "marketing", "tooling", "tests", "docs", "release", "refactor", "revert")), platformArg, "search" to s("Only changes whose title or body contains this text."),
                "include_minor" to b("Include minor types (tooling, tests, docs, release, refactor).", true), "include_details" to b("Include each commit body (up to 2000 characters).", false),
                "limit" to i("Most changes to return, newest first.", 1, 500, 100))) { a, _ -> changes(a) },
        McpTool("get_releases", "Get store releases", "apps", "App Store, TestFlight, Google Play and direct-download (Sparkle) releases: the current release per store and track, and every status change in the window (submitted, in review, ready for sale, rolled out, ...), with release notes.",
            schema(appOptional, daysArg(30, 365), platformArg, "store" to s("Only this store.", AppLog.stores))) { a, _ -> releases(a) },
        McpTool("get_revenue", "Get revenue", "apps", "Daily RevenueCat figures summed over the period (today included, though it is not over) and per day, week or month, with the full days to yesterday next to as many days before when the import covers them: revenue, paid transactions, new paid subscriptions, trials, refunds, expired subscriptions and estimated cancellations (auto-renew turned off). Per app when no app is given.",
            schema(appOptional, daysArg(30, 365), "group_by" to s("Series granularity; default day up to 31 days, else week.", listOf("day", "week", "month", "none")))) { a, _ -> revenue(a) },
        McpTool("get_customer_events", "Get customer events", "apps", "What happened to individual RevenueCat customers, newest first: $customerKinds. With store, country, product and USD amount. Counts per kind and paid/refunded totals.",
            schema(appOptional, daysArg(7, 180), "kinds" to strings("Only these kinds.", AppLog.customerKinds), "country" to s("Only this two-letter country code."), "limit" to i("Most events to return.", 1, 1000, 100))) { a, _ -> customerEvents(a) },
        McpTool("get_release_health", "Get release health", "apps", "How app versions are doing per platform, from PostHog and Sentry: people on the version and their share of the platform this week, each failure's rate (people who hit X_failed of those who started X, or of everyone on the version) next to the previous version with a better/worse verdict, crash-free users next to the previous version, and the Sentry issues the version introduced. Newest versions first.",
            schema(appRequired, platformArg, "version" to s("One version, e.g. 1.12; leave out for the newest ones."), "versions" to i("How many newest versions per platform.", 1, 10, 3), required = listOf("app"))) { a, _ -> releaseHealth(a) },
        McpTool("get_usage", "Get daily usage", "apps", "Daily PostHog activity of one app: people active each day, the people each failure event hit, failure totals, and unusual days (a failure hitting at least 5 people, 2.5 times its usual number and twice its usual share of active people).",
            schema(appRequired, daysArg(30, 120), platformArg, required = listOf("app"))) { a, _ -> usage(a) },
        McpTool("list_issues", "List crash and error issues", "apps", "Sentry errors and crashes first seen in the window, most people first: title, culprit, level, whether unhandled, status (and escalating/regressed), the release it appeared in, people and events so far, and a link.",
            schema(appOptional, daysArg(30, 120), platformArg, "min_people" to i("Only issues that hit at least this many people.", 1, 100000, 1),
                "status" to s("Only issues with this status.", listOf("unresolved", "resolved", "ignored")), "limit" to i("Most issues to return.", 1, 200, 30))) { a, _ -> listIssues(a) },
        McpTool("get_testing_queue", "Get testing queue", "apps", "Every change to test since each platform's production release (the build that shipped), newest first, with whether someone checked it, its 'How to test' guide (or the commit text) and the first build (TestFlight, Play track or direct download) made after the commit, which should carry it.",
            schema(appRequired, platformArg, "limit" to i("Most changes to return.", 1, 300, 100), required = listOf("app"))) { a, _ -> testingQueue(a) },
        McpTool("get_version", "Get a version", "apps", "One version of an app on one platform: where it stands (live in its store and since when with the build that shipped, next on its way, older, or nothing released yet), the platform's other versions with their stage, its store entries (App Store, TestFlight builds, Play tracks, direct download) and their status history, the commits made between the previous version's first build and this one's, and its release health (people, failures and crash-free users against the previous version). Leave out the version for the newest.",
            schema(appRequired, platformArg, "version" to s("Version, e.g. 1.12."), required = listOf("app"))) { a, _ -> version(a) },
        McpTool("get_reviews", "Get store reviews and ratings", "apps", "App Store and Google Play reviews (rating, title, text, country or language, version when Google Play gives it, whether a reply was posted) and the latest App Store rating per platform with the current version's rating. App Store reviews carry no version; Google Play only lists text reviews from the last week.",
            schema(appOptional, daysArg(30, 180), "max_rating" to i("Only reviews with at most this many stars, e.g. 2 for the unhappy ones.", 1, 5), "store" to s("Only this store.", listOf("app_store", "play")), "limit" to i("Most reviews to return, newest first.", 1, 500, 50))) { a, _ -> reviews(a) },
        McpTool("get_website_analytics", "Get landing page analytics", "apps", "Google Analytics 4 traffic for an app's landing page (or every app with GA4 connected): visitors, sessions, engagement rate, page views and duration over 7d (full days to yesterday, vs prior 7d), 30d and 90d, the people who used a store link, daily trend, top traffic sources, top pages, countries, devices and outbound store link clicks. Visits that are probably automated are left out and counted apart.",
            schema(appOptional, "range" to s("Breakdown window: 30d or 90d (default 30d).", listOf("30d", "90d")))) { a, _ -> websiteAnalytics(a) },
        McpTool("get_aso_report", "Get ASO report", "apps", "The latest weekly Pumf.it App Review report for each market (an app in one store country) followed in Pumf: verdict, headline and key points, metrics (rating, ratings count, chart position, keywords ranked) next to the previous report, listing checks (good, warn, bad), prioritized recommendations with effort and what to watch, how the previous advice worked out, and the keyword table with each keyword's rank per country, its change since the previous report, verdict (target, keep, drop) and reason. With details: niche demand and competitors, paste-ready suggested title, subtitle and keyword field next to the live listing, alternative listing strategies, review complaint and praise themes of the app and its rivals, and phrases not used yet. Every app in brief when no app is given.",
            schema(appOptional, platformArg, "details" to b("Include niche, suggested metadata, strategies, review themes and unused phrases. Ask per platform when an app has several markets.", false))) { a, _ -> asoReport(a) },
        McpTool("mark_change", "Mark a change checked", "apps", "Mark a change from get_changes as checked (tested), or clear the mark.",
            schema("change_id" to i("The change's id from get_changes.", 1, Int.MAX_VALUE), "marked" to b("true to mark it checked, false to clear the mark.", true), required = listOf("change_id")), readOnly = false) { a, _ -> markChange(a) },
        McpTool("list_customers", "List customers", "customers", "One app's RevenueCat customers (including free users who never started a trial or bought anything) with the Customers tab's summary: paying customers and revenue, subscribed now (renewing), cancelled but still running, in a trial, free access, who used the app this week, who came from ads, who hit errors or crashed, customers at risk and the monthly revenue at stake, and breakdowns by source, location country, store country, device language and plan. Each row: the name and email the app gave RevenueCat (when it did), state with its next date, total spent, current plan and renewal, location country (by IP), store country (of the store account their plan or purchase is on), device language, platform, app version, device, first seen and last active, PostHog sessions and active days, Sentry issues and error events, attribution (Apple Search Ads campaign, ad group, keyword), why they are at risk, and their Codex analysis (newest job's status and finish time, when the newest saved one was written; read it with get_customer_analysis).",
            schema(appRequired, "filter" to s("Which customers. non_paying: everyone outside the paying filter, including free users, unpaid trials, grants and lapsed subscribers. subscribers: an active paid plan, renewing or not. lapsed: paid, then ended. trial_ended: never paid. free_access: granted in the RevenueCat dashboard. at_risk: renewal turned off while access runs, a failing payment, or a cancelled trial (soonest end first).", customerFilters),
                "platform" to s("Last seen platform, from the most recent PostHog or RevenueCat observation. Filters customers and summary figures.", listOf("all") + Portrait.platformLabels.keys),
                "sort" to s("Order; default spent. errors: most error events.", listOf("spent", "recent", "newest", "errors")),
                "search" to s("Only customers whose RevenueCat ID, name or email contains this."), "limit" to i("Most customers to return.", 1, 200, 30), required = listOf("app"))) { a, _ -> listCustomers(a) },
        McpTool("get_customer", "Get customer portrait", "customers", "Everything the customer portrait shows: their name, email and phone when the app gave them to RevenueCat, state with its next date, an overview (location by IP and time zone, store country of the store account their plan or purchase is on, device language, device, system, app version and the one they started on, first seen, days with you, days in the app, sessions, errors and crashes, source, tracking permission), attribution, RevenueCat details (subscriptions and free-access grants, purchases, entitlements, attributes, aliases, experiment), their RevenueCat history (trials, payments, renewals, cancellations, refunds, with country and local amount), PostHog activity over 180 days (events per day, most frequent events, app settings and person properties), their latest sessions step by step (screens, actions, failures), their latest raw events, the Sentry issues they hit with errors per day, and links to RevenueCat, their PostHog events and their Sentry issues.",
            schema(appRequired, "customer" to s("RevenueCat customer ID."), "sessions" to i("How many of their latest sessions to show step by step.", 0, 100, 15),
                "recent_events" to i("How many of their latest raw PostHog events to include.", 0, 400, 80), required = listOf("app", "customer"))) { a, _ -> customer(a) },
        McpTool("get_customer_analysis", "Get customer AI analysis", "customers",
            "Read the saved Codex analysis shown in the customer portrait, including its findings, suggested fixes, model and generation time. Also returns the latest job status (none, queued, running, done or failed). Use this to check for the result after requesting an analysis.",
            customerAnalysisInput) { a, _ -> analyses.latest(requireApp(a).long("id"), analysisCustomer(a)) },
        McpTool("list_customer_analyses", "List customer AI analyses", "customers",
            "Which customers have a saved Codex analysis, across apps. Shows each customer's newest job with status, request and finish times, model, and recorded requester. Historical jobs can be marked automatic. " +
                "with the headline and verdict of their newest saved analysis, newest first. A summary counts the customers in scope, those with a saved analysis, and the newest job's status, overall and per app; it ignores the status filter and paging. " +
                "Read one analysis in full with get_customer_analysis.",
            schema(appOptional, "status" to s("Only customers whose newest job (or, with every_job, only jobs) has this status.", Analyses.statuses),
                "days" to i("Only customers (or jobs) requested or finished in the last this many days; leave out for all time.", 1, 3650),
                "search" to s("Only customers whose RevenueCat ID contains this."), "every_job" to b("List every job still kept (the newest few per customer) instead of each customer's newest; a written job carries its own headline and verdict.", false),
                "limit" to i("Most rows to return.", 1, 200, 50), "before" to i("For the next page: the previous response's nextBefore (a job ID).", 1, Int.MAX_VALUE))) { a, _ -> listAnalyses(a) },
        McpTool("request_customer_analysis", "Request customer AI analysis", "actions",
            "Queue a Codex analysis of this customer using the same workflow as Analyze with AI in the panel. Requires Customers and Actions. Ask before starting. A queued or running request is reused. Call get_customer_analysis to check the result.",
            customerAnalysisInput, readOnly = false, additionalScope = "customers") { a, g ->
            analyses.requestCustomer(log, requireApp(a).long("id"), analysisCustomer(a), actor(g))
        },
        McpTool("get_ad_performance", "Get Apple Ads performance", "customers", "Apple Ads spend of one app per campaign, ad group and keyword (impressions, taps, installs) next to the customers the ads brought (by their attribution): trials (a free offer of more than 90 days that does not renew is no trial), paying customers, revenue, and cost per trial and per paying customer, with what each is now (running or paused, a campaign's daily budget and countries, a bid). With days, the spend and installs of the full days to yesterday and of as many days before, in total and per campaign, when the import covers them. Empty until Apple Ads credentials are configured on the host.",
            schema(appRequired, "days" to i("Only the last this many days, counting today (UTC); leave out for every imported day.", 1, 3650),
                "keywords" to i("How many keywords to include, biggest spend first.", 0, 200, 30), required = listOf("app"))) { a, _ -> adPerformance(a) },
        McpTool("list_projects", "List server projects", "infra", "Every Coolify resource (applications, services, databases): status, domain, project and environment, the owner's display name and notes, containers, runtime share over 24 hours, error lines seen in its logs, and open incidents.",
            schema("status" to s("Only these resources.", listOf("all", "problems", "running", "stopped")), "search" to s("Only resources whose name, domain, project or notes contain this."), "refresh" to b("Read Coolify again instead of the 10-second cache.", false))) { a, _ -> listProjects(a) },
        McpTool("get_project_logs", "Get project logs", "infra", "The latest container log lines of a Coolify resource (up to 150), with credentials redacted. Each read is recorded in the panel's audit trail.",
            schema("project" to s("Resource UUID or name from list_projects."), "container" to s("For services with several containers: the container name or UUID."), "filter" to s("Only lines containing this text (case-insensitive)."),
                "lines" to i("How many of the latest lines.", 1, 150, 100), required = listOf("project"))) { a, g -> projectLogs(a, g) },
        McpTool("get_operations", "Get operations", "infra", "Recent lifecycle operations (start, stop, restart, deploy, rollback, automatic panel deployments) with their reconciled result, and for one application its Coolify deployment history.",
            schema("project" to s("Only this resource (UUID or name)."), "limit" to i("Most operations to return.", 1, 100, 30))) { a, _ -> operations(a) },
        McpTool("get_monitoring", "Get monitoring", "infra", "Host CPU, memory and disk (latest, 24-hour average and peak, 7-day peak), open and recent incidents, each resource's runtime share over 24 hours, error lines seen in logs, public website uptime, the panel's database backups, and which Telegram alerts are on.",
            schema()) { _, _ -> monitoring() },
        McpTool("get_bot_overview", "Get table tennis bot overview", "infra", "The Table Tennis Bot's statistics and seven-day usage, pending profile claims, feedback waiting for a reply, verified player links and readiness.",
            schema()) { _, _ -> bot.overview() },
        McpTool("project_action", "Start, stop, restart or redeploy a project", "actions", "Ask Coolify to start, stop or restart a resource, or redeploy an application from its current source. Confirm with the owner before calling it. The result reconciles later: check get_operations. The panel itself cannot be controlled here.",
            schema("project" to s("Resource UUID or name from list_projects."), "action" to s("What to do.", listOf("start", "stop", "restart", "redeploy")), required = listOf("project", "action")),
            readOnly = false, destructive = true) { a, g -> projectAction(a, g) },
        McpTool("reply_to_bot_feedback", "Reply to bot feedback", "actions", "Send a reply to a feedback message in the Table Tennis Bot (get_bot_overview lists them). The user gets it in Telegram at once, so show the owner the exact text first.",
            schema("feedback_id" to i("The feedback's id from get_bot_overview.", 1, Int.MAX_VALUE), "text" to s("The reply, up to 3500 characters."), required = listOf("feedback_id", "text")),
            readOnly = false, destructive = true) { a, g -> replyFeedback(a, g) },
        McpTool("decide_bot_claim", "Approve or reject a profile claim", "actions", "Approve or reject a pending player-profile claim in the Table Tennis Bot (get_bot_overview lists them). The user is notified and a decided claim cannot be decided again.",
            schema("claim_id" to i("The claim's id from get_bot_overview.", 1, Int.MAX_VALUE), "decision" to s("The decision.", listOf("approve", "reject")), required = listOf("claim_id", "decision")),
            readOnly = false, destructive = true) { a, g -> decideClaim(a, g) },
    )

    val prompts: List<McpPrompt> = listOf(
        McpPrompt("weekly_review", "Weekly review", "apps", "A review of the last seven days: what shipped, releases, revenue and customers, and how the newest releases are doing.", listOf(Triple("app", "App slug or name; leave empty for every app.", false))) { a ->
            "Review the last 7 days of ${a.text("app") ?: "all my apps"} with the Smashy Control tools. Check list_apps for stale imports first. Cover what shipped (get_changes), " +
                "store releases and where they stand (get_releases), revenue and customer events against the week before (get_revenue, get_customer_events), and how the newest " +
                "releases are doing (get_release_health, list_issues, unusual days from get_usage). Lead with anything that needs my attention, then a short summary per app."
        },
        McpPrompt("release_check", "Release check", "apps", "Is a release healthy? Failures, crashes and new issues against the previous version.", listOf(Triple("app", "App slug or name.", true), Triple("version", "Version; leave empty for the newest.", false))) { a ->
            "Check how ${a.text("version")?.let { "version $it" } ?: "the newest release"} of ${a.text("app") ?: "the app"} is doing. Use get_releases for where it stands in the stores, " +
                "get_release_health for failures and crash-free users against the previous version, list_issues for new crashes, get_usage for unusual days, and get_changes " +
                "for what went into it. Say whether it is safe to roll out further, and what to fix first."
        },
        McpPrompt("customer_story", "Customer story", "customers", "One customer's story: how they found the app, what they did and paid, problems, churn risk.", listOf(Triple("app", "App slug or name.", true), Triple("customer", "RevenueCat customer ID.", true))) { a ->
            "Tell me the story of customer ${a.text("customer")} in ${a.text("app")} using get_customer: how they found the app, what they did in it, what they paid and when, " +
                "the problems they hit, and whether they look likely to stay. End with one thing I could improve for people like them."
        },
        McpPrompt("server_check", "Server check", "infra", "Are all services healthy? Incidents, load, failed deployments and their logs.", emptyList()) { _ ->
            "Check my server: list_projects with status problems, get_monitoring for host load and incidents, and get_operations for recent failed or uncertain operations. " +
                "For each problem, read its logs with get_project_logs and suggest the most likely cause and fix."
        },
    )

    fun visible(grant: Grant) = tools.filter { it.scope in grant.scopes && (it.additionalScope == null || it.additionalScope in grant.scopes) }

    /** One JSON-RPC request; notifications and responses never reach here. */
    suspend fun handle(message: JsonObject, grant: Grant): JsonObject {
        val id = message["id"] ?: JsonNull
        val params = message["params"] as? JsonObject ?: JsonObject(emptyMap())
        return try {
            val result = when (message.str("method")) {
                "initialize" -> {
                    val asked = params.str("protocolVersion")
                    obj("protocolVersion" to if (asked in versions) asked else versions.first(), "capabilities" to obj("tools" to obj("listChanged" to false), "prompts" to obj("listChanged" to false)),
                        "serverInfo" to obj("name" to "smashy-control", "title" to "Smashy Control", "version" to "1.0.0"), "instructions" to instructions)
                }
                "ping" -> obj()
                "tools/list" -> obj("tools" to visible(grant).map { t ->
                    obj("name" to t.name, "title" to t.title, "description" to t.description, "inputSchema" to t.schema,
                        "annotations" to obj("title" to t.title, "readOnlyHint" to t.readOnly, "destructiveHint" to t.destructive, "idempotentHint" to (t.scope != "actions"), "openWorldHint" to (t.scope == "actions")))
                })
                "tools/call" -> call(params, grant)
                "prompts/list" -> obj("prompts" to prompts.filter { it.scope in grant.scopes }.map { p ->
                    obj("name" to p.name, "title" to p.title, "description" to p.description, "arguments" to p.arguments.map { (n, d, r) -> obj("name" to n, "description" to d, "required" to r) })
                })
                "prompts/get" -> {
                    val p = prompts.firstOrNull { it.name == params.str("name") && it.scope in grant.scopes } ?: throw RpcError(-32602, "Unknown prompt: ${params.str("name")}")
                    val args = params["arguments"] as? JsonObject ?: JsonObject(emptyMap())
                    p.arguments.filter { it.third && args.text(it.first) == null }.firstOrNull()?.let { throw RpcError(-32602, "Missing argument: ${it.first}") }
                    obj("description" to p.description, "messages" to listOf(obj("role" to "user", "content" to obj("type" to "text", "text" to p.text(args)))))
                }
                else -> throw RpcError(-32601, "Method not found: ${message.str("method")}")
            }
            obj("jsonrpc" to "2.0", "id" to id, "result" to result)
        } catch (e: RpcError) { rpcError(id, e.code, e.message) }
    }

    private suspend fun call(params: JsonObject, grant: Grant): JsonObject {
        val tool = visible(grant).firstOrNull { it.name == params.str("name") } ?: throw RpcError(-32602, "Unknown tool: ${params.str("name")}")
        val args = params["arguments"] as? JsonObject ?: JsonObject(emptyMap())
        fun text(value: String, error: Boolean = false) = obj("content" to listOf(obj("type" to "text", "text" to value)), "isError" to error)
        return try {
            val out = tool.run(args, grant).toString()
            text(if (out.length <= maxOutput) out else out.take(maxOutput) + "\n[Output cut at $maxOutput characters: narrow the request with filters, fewer days or a lower limit.]")
        } catch (e: CancellationException) { throw e }
        catch (e: Exception) {
            text(when (e) {
                is IllegalArgumentException, is NoSuchElementException, is ApiError, is UpstreamFailure -> e.message ?: "Invalid request."
                is java.io.IOException -> "A service the ${tool.name} tool reads (Coolify or the bot) did not answer. Try again in a moment."
                else -> "The ${tool.name} tool failed (${e.javaClass.simpleName}). Try again in a moment."
            }, error = true)
        }
    }

    // ---- App log ----

    private fun listApps(): JsonElement {
        val now = System.currentTimeMillis(); val times = log.importTimes()
        return o("today" to today().toString(),
            "apps" to apps().map { a ->
                o("slug" to a.str("slug"), "name" to a.str("name"), "devices" to a["platforms"], "platforms" to a["platformKeys"], "repos" to a["repos"], "website" to a.str("website"),
                    "appStore" to a.str("appStore"), "googlePlay" to a.str("playStore"), "appcast" to a.str("appcast"), "sentryProjects" to a["sentryProjects"],
                    "gaPropertyId" to a.str("gaPropertyId"), "posthog" to (a.long("posthogProject") > 0), "changes" to a.long("total"), "lastChange" to iso(a.long("lastAt")))
            },
            "imports" to Alerts.importLimits.keys.filter { times.long(it) > 0L }.map { k ->
                val at = times.long(k); val late = Alerts.late(k, at, now)
                o("source" to k, "lastArrived" to iso(at), "stale" to late, "oldestApp" to if (late) log.appImports(k).minByOrNull { it.at }?.name else null)
            })
    }

    private fun changes(a: JsonObject): JsonElement {
        val app = app(a.text("app")); val days = a.int("days", 7, 1..90); val type = a.text("type")?.lowercase(); val platform = platform(a)
        val search = a.text("search")?.lowercase(); val minor = a.flag("include_minor", true); val details = a.flag("include_details", false); val limit = a.int("limit", 100, 1..500)
        val from = today().minusDays(days - 1L).toString(); val names = slugs()
        val all = log.changesSince(app?.long("id"), from, 5000).filter { c ->
            (type == null || c.str("type") == type) && (platform == null || platform in split(c.str("platforms"))) && (minor || c["minor"] != JsonPrimitive(true)) &&
                (search == null || c.str("title").lowercase().contains(search) || c.str("details").lowercase().contains(search))
        }
        val shown = all.take(limit).let { screens?.addTo(it) ?: it }
        return o("from" to from, "to" to today().toString(), "total" to all.size, "shown" to shown.size, "byType" to all.groupingBy { it.str("type") }.eachCount(),
            "byApp" to if (app == null) all.groupingBy { names[it.long("appId")] ?: "?" }.eachCount() else null,
            "changes" to shown.map { c ->
                o("id" to c.long("id"), "day" to c.str("day").ifEmpty { utcDay(c.long("at")) }, "app" to names[c.long("appId")], "title" to c.str("title"), "type" to c.str("type"),
                    "minor" to (c["minor"] == JsonPrimitive(true)).takeIf { it }, "platforms" to split(c.str("platforms")), "author" to c.str("author"), "aiCoauthors" to split(c.str("coauthors")),
                    "repo" to c.str("repo"), "sha" to c.str("sha").take(10), "url" to c.str("url"), "marked" to (c["marked"] == JsonPrimitive(true)).takeIf { it },
                    "screenshots" to (c["screens"] as? JsonArray)?.map { it.jsonObject.str("caption").ifEmpty { "untitled" } }, "details" to if (details) c.str("details").take(2000) else null)
            })
    }

    private fun releases(a: JsonObject): JsonElement {
        val app = app(a.text("app")); val days = a.int("days", 30, 1..365); val platform = platform(a)
        val store = a.text("store")?.lowercase()?.also { require(it in AppLog.stores) { "Store is one of ${AppLog.stores.joinToString()}." } }
        val since = System.currentTimeMillis() - days * DAY; val names = slugs()
        fun keep(r: JsonObject) = (platform == null || r.str("platform") == platform) && (store == null || r.str("store") == store)
        val events = log.releaseEvents(app?.long("id"), 2000)
        val statusSince = events.groupBy { it.long("releaseId") }.mapValues { (_, e) -> e.maxOf { it.long("at") } }
        // releases() is newest first, so the first per store and track is the current one.
        val current = log.releases(app?.long("id")).filter(::keep).groupBy { listOf(it.long("appId"), it.str("platform"), it.str("store"), it.str("track")) }.values.map { it.first() }
            .sortedWith(compareBy({ names[it.long("appId")] }, { AppLog.platformKeys.indexOf(it.str("platform")) }, { it.str("store") }, { it.str("track") }))
        return o("since" to utcDay(since),
            "current" to current.map { r ->
                o("app" to names[r.long("appId")], "platform" to r.str("platform"), "store" to r.str("store"), "track" to r.str("track"), "version" to r.str("version"), "build" to r.str("build"),
                    "status" to r.str("status"), "statusSince" to iso(statusSince[r.long("id")] ?: r.long("created")), "url" to r.str("url"))
            },
            "events" to events.filter { keep(it) && it.long("at") >= since && it.long("baseline") == 0L }.map { e ->
                o("at" to iso(e.long("at")), "approximateDate" to (e.long("dated") != 1L).takeIf { it }, "app" to names[e.long("appId")], "platform" to e.str("platform"), "store" to e.str("store"),
                    "track" to e.str("track"), "version" to e.str("version"), "build" to e.str("build"), "status" to e.str("status"), "firstSeen" to (e.long("first") == 1L).takeIf { it },
                    "notes" to e.str("notes").take(600))
            })
    }

    private fun revenue(a: JsonObject): JsonElement {
        val app = app(a.text("app")); val days = a.int("days", 30, 1..365)
        val group = a.text("group_by")?.lowercase() ?: if (days <= 31) "day" else "week"
        require(group in setOf("day", "week", "month", "none")) { "group_by is day, week, month or none." }
        val end = today(); val from = end.minusDays(days - 1L)
        // Today is not over, so the comparison is between full days: as many as asked for that end yesterday, and as many before them.
        val fullFrom = from.minusDays(1); val fullTo = end.minusDays(1); val previousFrom = fullFrom.minusDays(days.toLong()); val previousTo = fullFrom.minusDays(1)
        val rows = log.purchases(app?.long("id")); val names = slugs()
        // The first day that every app has: figures from before it are missing, not zero.
        val firstDay = rows.groupBy { it.long("appId") }.values.maxOfOrNull { list -> list.minOf { it.str("day") } }
        fun between(first: LocalDate, last: LocalDate) = rows.filter { it.str("day") >= first.toString() && it.str("day") <= last.toString() }
        val current = between(from, end); val full = between(fullFrom, fullTo); val previous = between(previousFrom, previousTo)
        val comparable = firstDay != null && firstDay <= previousFrom.toString()
        // MRR, active subscriptions and active trials are daily snapshots: a period takes each app's last known day, summed over apps.
        fun snapshot(list: List<JsonObject>, key: String) = list.groupBy { it.long("appId") }.values
            .mapNotNull { rows -> rows.filter { (it[key] as? JsonPrimitive)?.doubleOrNull != null }.maxByOrNull { it.str("day") }?.num(key) }.takeIf { it.isNotEmpty() }?.sum()
        // Null when the period starts before the first day that has the figure: a part of the sum would read as all of it.
        fun sumOf(list: List<JsonObject>, key: String): Long? {
            val whole = list.groupBy { it.long("appId") }.values.all { app -> (app.minBy { it.str("day") }[key] as? JsonPrimitive)?.longOrNull != null }
            return if (whole && list.isNotEmpty()) list.sumOf { it.long(key) } else null
        }
        fun totals(list: List<JsonObject>): JsonObject {
            val cancellations = list.mapNotNull { (it["cancellations"] as? JsonPrimitive)?.longOrNull }
            val converted = sumOf(list, "trialConversions"); val completed = sumOf(list, "completedTrials")
            return o("revenue" to money(list.sumOf { it.num("revenue") }), "transactions" to list.sumOf { it.long("transactions") }, "newSubscriptions" to list.sumOf { it.long("subscriptions") },
                "trials" to list.sumOf { it.long("trials") }, "refunds" to list.sumOf { it.long("refunds") }, "expired" to list.sumOf { it.long("expired") },
                "cancellations" to cancellations.takeIf { it.isNotEmpty() }?.sum(), "unsettledDays" to list.count { it.long("incomplete") == 1L }.takeIf { it > 0 },
                "mrr" to snapshot(list, "mrr")?.let(::money), "activeSubscriptions" to snapshot(list, "actives")?.toLong(), "activeTrials" to snapshot(list, "activeTrials")?.toLong(),
                "newCustomers" to sumOf(list, "newCustomers"), "trialConversions" to converted, "completedTrials" to completed,
                "trialConversionPct" to if (converted != null && completed != null && completed > 0) pct(converted.toDouble() / completed) else null)
        }
        fun revenueOf(list: List<JsonObject>, id: Long) = JsonPrimitive(money(list.filter { it.long("appId") == id }.sumOf { it.num("revenue") }))
        fun span(first: LocalDate, last: LocalDate, list: List<JsonObject>) = JsonObject(mapOf("from" to JsonPrimitive(first.toString()), "to" to JsonPrimitive(last.toString())) + totals(list))
        fun bucket(day: String) = when (group) { "week" -> LocalDate.parse(day).with(DayOfWeek.MONDAY).toString(); "month" -> day.take(7); else -> day }
        return o("from" to from.toString(), "to" to end.toString(), "currency" to current.map { it.str("currency") }.distinct().joinToString().ifEmpty { "USD" },
            "dataFrom" to firstDay?.takeIf { it > fullFrom.toString() },
            "total" to totals(current), "fullDays" to span(fullFrom, fullTo, full), "previousPeriod" to if (comparable) span(previousFrom, previousTo, previous) else null,
            "byApp" to if (app != null) null else current.groupBy { it.long("appId") }.map { (id, list) ->
                JsonObject(mapOf("app" to JsonPrimitive(names[id] ?: "?")) + totals(list) + ("fullDaysRevenue" to revenueOf(full, id)) +
                    if (comparable) mapOf("previousRevenue" to revenueOf(previous, id)) else emptyMap())
            }.sortedByDescending { it.num("revenue") },
            "series" to if (group == "none") null else current.groupBy { bucket(it.str("day")) }.toSortedMap().map { (k, list) -> JsonObject(mapOf((if (group == "day") "day" else "${group}Of") to JsonPrimitive(k)) + totals(list)) },
            "about" to "RevenueCat chart figures across stores. total includes today, which is not over: compare fullDays with previousPeriod, not total. previousPeriod is left out when the import does not cover it, and dataFrom is the first day with figures when that is later than the start of fullDays. mrr, activeSubscriptions and activeTrials are the last day's snapshot; trial conversions count on the day the trial started, refunds on the day the store paid them back. Cancellations are estimated from RevenueCat's daily set-to-cancel snapshot plus that day's expirations, so early days may lack them; unsettled days can still change.")
    }

    private fun customerEvents(a: JsonObject): JsonElement {
        val app = app(a.text("app")); val days = a.int("days", 7, 1..180); val limit = a.int("limit", 100, 1..1000)
        val kinds = a.texts("kinds").map { it.lowercase() }.also { k -> require(k.all { it in AppLog.customerKinds }) { "Kinds are ${AppLog.customerKinds.joinToString()}." } }
        val country = a.text("country")?.uppercase()
        val since = System.currentTimeMillis() - days * DAY; val names = slugs()
        val events = log.customerEvents(app?.long("id")).filter { it.long("at") >= since && (kinds.isEmpty() || it.str("kind") in kinds) && (country == null || it.str("country") == country) }
        val paid = setOf("new", "conversion", "renewal", "purchase")
        return o("since" to iso(since), "total" to events.size, "byKind" to events.groupingBy { it.str("kind") }.eachCount(),
            "paidUsd" to money(events.filter { it.str("kind") in paid }.sumOf { it.num("usd") }), "refundedUsd" to money(events.filter { it.str("kind") == "refund" }.sumOf { abs(it.num("usd")) }),
            "topCountries" to events.groupingBy { it.str("country").ifEmpty { "?" } }.eachCount().entries.sortedByDescending { it.value }.take(8).associate { it.key to it.value },
            "events" to events.take(limit).map { e ->
                o("at" to iso(e.long("at")), "app" to names[e.long("appId")], "kind" to e.str("kind"), "customer" to e.str("customer"), "product" to e.str("product"), "period" to e.str("period"),
                    "store" to e.str("store"), "country" to e.str("country"), "usd" to e.num("usd").takeIf { it != 0.0 }?.let(::money),
                    "localAmount" to if (e.str("currency").isNotEmpty() && e.str("currency") != "USD" && e.num("amount") != 0.0) "${money(e.num("amount"))} ${e.str("currency")}" else null)
            })
    }

    private fun releaseHealth(a: JsonObject): JsonElement {
        val app = requireApp(a); val id = app.long("id"); val platform = platform(a); val version = a.text("version"); val count = a.int("versions", 3, 1..10)
        val versions = log.versionStats(id); val crash = log.crashFree(id); val issues = log.issues(id, System.currentTimeMillis() - 120 * DAY)
        val platforms = (platform?.let(::listOf) ?: (versions.map { it.str("platform") } + crash.map { it.str("platform") }).distinct()).sortedBy(AppLog.platformKeys::indexOf)
        val releases = platforms.flatMap { p ->
            val candidates = version?.let { listOf(Health.plainVersion(it)) }
                ?: (versions.filter { it.str("platform") == p && it.str("version").isNotEmpty() }.map { it.str("version") } + crash.filter { it.str("platform") == p }.map { Health.plainVersion(it.str("version")) })
                    .distinct().sortedWith(Health.newestFirst).take(count)
            candidates.mapNotNull { Health.release(versions, crash, issues, p, it) }
        }
        return o("app" to app.str("slug"), "releases" to releases,
            "note" to if (releases.isEmpty()) "No PostHog or Sentry figures for ${version ?: "this app"}${platform?.let { " on $it" } ?: ""}." else "Rates are people, not events; rows need $MIN_PEOPLE people. Verdicts compare with the newest older version $MIN_PEOPLE people used.")
    }

    private fun listIssues(a: JsonObject): JsonElement {
        val app = app(a.text("app")); val days = a.int("days", 30, 1..120); val min = a.int("min_people", 1, 1..100_000); val platform = platform(a)
        val status = a.text("status")?.lowercase(); val limit = a.int("limit", 30, 1..200); val names = slugs()
        val since = System.currentTimeMillis() - days * DAY
        val list = log.issues(app?.long("id"), since).filter { it.long("users") >= min && (platform == null || it.str("platform") == platform) && (status == null || it.str("status") == status) }
            .sortedByDescending { it.long("users") }
        return o("since" to utcDay(since), "total" to list.size, "issues" to list.take(limit).map { Health.issueBrief(it, names[it.long("appId")]) })
    }

    private fun usage(a: JsonObject): JsonElement {
        val app = requireApp(a); val days = a.int("days", 30, 1..120); val platform = platform(a)
        val from = today().minusDays(days - 1L).toString()
        // Unusual days compare with the two weeks before, so read those too.
        val rows = log.usageDays(app.long("id"), today().minusDays(days + 14L).toString()).filter { platform == null || it.str("platform") == platform }
        val active = rows.filter { it.str("event") == "\$active" }.groupBy { it.str("day") }.mapValues { (_, l) -> l.sumOf { it.long("users") } }
        val failures = rows.filter { failure.containsMatchIn(it.str("event")) && it.str("day") >= from }
        val byDay = failures.groupBy { it.str("day") }
        return o("app" to app.str("slug"), "platform" to (platform ?: "all"), "from" to from, "to" to today().toString(),
            "days" to (active.keys + byDay.keys).filter { it >= from }.distinct().sorted().map { d ->
                o("day" to d, "activePeople" to active[d], "failurePeople" to byDay[d].orEmpty().groupBy { it.str("event") }.mapValues { (_, l) -> l.sumOf { it.long("users") } }
                    .entries.sortedByDescending { it.value }.take(5).associate { it.key to it.value })
            },
            "failureTotals" to failures.groupBy { it.str("event") }.map { (e, l) -> o("event" to e, "events" to l.sumOf { it.long("count") }, "peopleDays" to l.sumOf { it.long("users") }) }.sortedByDescending { it.long("peopleDays") },
            "unusualDays" to Health.unusualDays(rows, from),
            "about" to "activePeople: people active that day. failurePeople: per failure event, the people it hit that day, summed over versions (one person on two versions counts twice). Shows the top five events per day.")
    }

    private fun reviews(a: JsonObject): JsonElement {
        val app = app(a.text("app")); val since = System.currentTimeMillis() - a.int("days", 30, 1..180) * DAY; val names = slugs()
        val max = a.text("max_rating")?.toIntOrNull(); val store = a.text("store"); val limit = a.int("limit", 50, 1..500)
        val data = insights.reviews(app?.long("id"))
        val list = data.list("reviews").filter { it.long("at") >= since && (max == null || it.long("rating") <= max) && (store == null || it.str("store") == store) }
        return o("since" to utcDay(since), "count" to list.size, "averageRating" to list.takeIf { it.isNotEmpty() }?.map { it.long("rating") }?.average()?.let(::round1),
            "byStars" to list.groupingBy { it.long("rating").toString() }.eachCount().toSortedMap(),
            "ratings" to data.list("summary").map { r -> o("app" to names[r.long("appId")], "platform" to r.str("platform"), "rating" to (r["rating"] as? JsonPrimitive)?.doubleOrNull?.let { (it * 100).roundToLong() / 100.0 },
                "ratings" to r.long("count"), "version" to r.str("version"), "versionRating" to (r["versionRating"] as? JsonPrimitive)?.doubleOrNull?.let { (it * 100).roundToLong() / 100.0 }, "versionRatings" to r.long("versionCount").takeIf { it > 0 }, "storefronts" to (r["countries"] as? JsonArray)?.map { countryName(it.jsonPrimitive.content) }) },
            "reviews" to list.take(limit).map { r -> o("at" to iso(r.long("at")), "app" to names[r.long("appId")], "store" to r.str("store"), "stars" to r.long("rating"), "title" to r.str("title"), "text" to r.str("body").take(1500),
                "country" to r.str("territory").takeIf { it.isNotEmpty() }?.let(::countryName), "language" to r.str("language").takeIf { it.isNotEmpty() }?.let(::languageName), "version" to r.str("version"), "replied" to (r["responded"] == JsonPrimitive(true)).takeIf { it }) })
    }

    private fun adPerformance(a: JsonObject): JsonElement {
        val app = requireApp(a); val days = a.wholeOrNull("days", 1L..3650)?.toInt()
        val ads = insights.ads(app.long("id"), days); val keywords = a.int("keywords", 30, 0..200)
        if ((ads["since"] is JsonNull || ads["since"] == null) && ads.list("campaigns").isEmpty()) return o("app" to app.str("slug"), "note" to "No Apple Ads data: the import runs once ~/.config/smashy-control/apple-ads.json exists on the host.")
        fun row(r: JsonObject, vararg names: String) = JsonObject(r.filterKeys { it in names.toSet() + setOf("status", "spend", "currency", "impressions", "taps", "installs", "totalInstalls", "trials", "paying", "revenue", "costPerTrial", "costPerPaying") })
        return o("app" to app.str("slug"), "since" to ads["since"], "spendCurrency" to ads["currency"], "revenueCurrency" to ads["revenueCurrency"], "customers" to ads["customers"],
            "campaigns" to ads.list("campaigns").map { row(it, "campaign", "firstDay", "lastDay", "dailyBudget", "countries", "previous") },
            "adGroups" to ads.list("adGroups").map { row(it, "campaign", "adGroup", "bid") },
            "keywords" to ads.list("keywords").sortedByDescending { it.num("spend") }.take(keywords).map { row(it, "campaign", "adGroup", "keyword", "matchType", "bid") },
            "about" to "Customers count toward a campaign or keyword by their Apple Search Ads attribution, only those first seen since the window's first day; revenue is what they paid so far, before store fees. Status, budget and bids are as of the last import. The totals include today, which is not over; previous holds the same number of full days before and, as compared, the full days that end yesterday: compare those two.",
            "previous" to ads["previous"])
    }

    private fun websiteAnalytics(a: JsonObject): JsonElement {
        val app = app(a.text("app")); val range = a.text("range")?.takeIf { it in setOf("30d", "90d") } ?: "30d"; val names = slugs()
        if (app == null) {
            val rows = insights.websiteOverview().list("apps").map(Insights::withoutAutomated).map { r ->
                val s = r.child("summary")
                o("app" to names[r.long("appId")], "propertyId" to r.str("propertyId"), "updated" to iso(r.long("updated")),
                    "last7d" to s?.child("7d"), "previous7d" to s?.child("prev7d"), "last30d" to s?.child("30d"), "last90d" to s?.child("90d"))
            }
            return o("apps" to rows, "about" to automatedVisits, "note" to if (rows.isEmpty()) "No Google Analytics data yet. Enable Google Analytics Data API, grant the service account Viewer access in GA4, and link each app's GA4 property ID (or enable Admin API to match by website URL)." else null)
        }
        val data = Insights.withoutAutomated(insights.website(app.long("id")))
        if (data.long("updated") == 0L) return o("app" to app.str("slug"), "website" to app.str("website"), "gaPropertyId" to app.str("gaPropertyId"),
            "note" to "No Google Analytics data yet for this app.")
        return o("app" to app.str("slug"), "website" to app.str("website"), "propertyId" to data.str("propertyId"), "updated" to iso(data.long("updated")),
            "range" to range, "summary" to data.child("summary"), "days" to data.list("days").filter { it.str("day") > today().minusDays(if (range == "90d") 90 else 30).toString() },
            "sources" to data.child("sources")?.list(range), "pages" to data.child("pages")?.list(range),
            "countries" to data.child("countries")?.list(range)?.map { c -> JsonObject(o("country" to countryName(c.str("country")), "code" to c.str("country")) + (c - "country")) },
            "devices" to data.child("devices")?.list(range), "outboundClicks" to data.child("clicks")?.list(range), "about" to automatedVisits)
    }
    private val automatedVisits = "Visits that are probably automated are left out, and automatedVisitorsLeftOut and automatedSessionsLeftOut say how many. These are large groups of direct visits from one country and source that almost never engage. Pages, devices, outbound clicks and the store-link figures still include them."

    private fun asoReport(a: JsonObject): JsonElement {
        val app = app(a.text("app")); val names = slugs()
        val none = "No Pumf.it reports yet: the hourly host import needs a Pumf API token (see \"ASO reports\" in the operator guide) and reads apps followed in Pumf whose App Store ID or Google Play package matches the app's."
        if (app == null) {
            val rows = aso.overview().list("apps").map { r -> o("app" to names[r.long("appId")], "markets" to r.list("markets").map { m ->
                o("platform" to m.str("platform"), "country" to m.str("country"), "dataDate" to m.str("dataDate"), "summary" to m.child("summary"), "metrics" to m["metrics"], "recommendations" to m["recommendations"])
            }) }
            return o("apps" to rows, "note" to if (rows.isEmpty()) none else null)
        }
        val platform = a.text("platform")
        val markets = aso.aso(app.long("id")).list("markets").filter { platform == null || it.str("platform") == platform }
        if (markets.isEmpty()) return o("app" to app.str("slug"), "note" to if (platform != null) "No Pumf.it market for this app on $platform." else none)
        val details = a.flag("details", false)
        return o("app" to app.str("slug"), "markets" to markets.map { m ->
            val r = m.child("report") ?: JsonObject(emptyMap()); val history = m.list("history")
            val previous = history.getOrNull(1)
            val before = previous?.list("metrics")?.associate { it.str("key") to it["value"] }.orEmpty()
            val ranksBefore = previous?.child("ranks")
            o("platform" to m.str("platform"), "storeId" to m.str("storeId"), "country" to m.str("country"), "name" to m.str("name"), "dataDate" to m.str("dataDate"),
                "previousReport" to previous?.str("dataDate"), "summary" to r["summary"],
                "metrics" to r.list("metrics").map { x -> JsonObject(x + ("previous" to (before[x.str("key")] ?: JsonNull))) },
                "checks" to r["checks"], "recommendations" to r["recommendations"], "previousAdviceResults" to r["results"], "dataWarnings" to r["data_warnings"],
                "keywords" to r.list("keywords").map { k -> JsonObject(k + ("previousRanks" to (ranksBefore?.get(k.str("keyword")) ?: JsonNull))) },
                "rankDropReasons" to r["drop_hypotheses"],
                "niche" to r["niche"].takeIf { details }, "suggestedMetadata" to r["metadata"].takeIf { details }, "liveListing" to r["listing_now"].takeIf { details },
                "strategies" to r["strategies"].takeIf { details }, "reviewThemes" to r["voices"].takeIf { details }, "unusedPhrases" to r["unused"].takeIf { details },
                "droppedKeywords" to r["dropped"].takeIf { details }, "reportHistory" to history.map { h -> o("dataDate" to h.str("dataDate"), "verdict" to h.str("verdict")) })
        })
    }

    private fun markChange(a: JsonObject): JsonElement {
        val id = (a["change_id"] as? JsonPrimitive)?.let { it.longOrNull ?: it.contentOrNull?.toLongOrNull() } ?: throw IllegalArgumentException("Give the change_id from get_changes.")
        val c = log.edit(id, obj("marked" to a.flag("marked", true)))
        return o("id" to c.long("id"), "title" to c.str("title"), "marked" to (c["marked"] == JsonPrimitive(true)))
    }

    private val guideHead = Regex("^\\s*(?:#{1,3}\\s*)?(?:how to test|test plan|testing guide|test steps)\\s*:?\\s*(.*)$", RegexOption.IGNORE_CASE)
    private val nothing = Regex("^(?:nothing(?: to test)?|no manual test(?:ing)?(?: needed)?|not user[- ]facing|n/a|none)\\b", RegexOption.IGNORE_CASE)
    /** A commit's "How to test" section (as the app log reads it), or null when it has none or says there is nothing to test. */
    private fun guide(details: String): String? {
        val lines = details.lines(); val start = lines.indexOfFirst { guideHead.matches(it) && (':' in it || it.trimStart().startsWith("#")) }
        if (start < 0) return null
        val inline = guideHead.find(lines[start])!!.groupValues[1].trim()
        if (nothing.containsMatchIn(inline)) return null
        return (listOf(inline) + lines.drop(start + 1)).joinToString("\n").trim().takeIf { it.isNotEmpty() }
    }
    private val installable = setOf("testflight", "direct", "play")
    private fun buildName(r: JsonObject) = (if (r.str("store") == "play") "Google Play ${r.str("track")}" else mapOf("testflight" to "TestFlight", "direct" to "Direct download", "app_store" to "App Store")[r.str("store")] ?: r.str("store")) +
        " ${Health.plainVersion(r.str("version"))}" + (r.str("build").takeIf { it.isNotEmpty() }?.let { " ($it)" } ?: "")

    private val untestable = setOf("release", "tests", "docs", "tooling", "aso", "marketing", "refactor")
    /** Whether a change has something to check: its guide decides ("nothing to test" never), otherwise its type, as the app log's marks do. */
    private fun markable(c: JsonObject): Boolean {
        val details = c.str("details"); val head = details.lines().firstOrNull { guideHead.matches(it) && (':' in it || it.trimStart().startsWith("#")) }
        return if (head != null) guide(details) != null else c.str("type") !in untestable
    }
    /**
     * A newer-numbered version with no store activity (an entry or a status change) in the month before the live release
     * appeared was left behind, not next; one still being prepared, reviewed or rolled out never is (the app log's rule).
     */
    private fun abandoned(entries: List<JsonObject>, events: List<JsonObject>, live: JsonObject): Boolean {
        if (entries.any { it.str("status").substringBefore(' ') in inProgress }) return false
        // A build expiring or a version being replaced happens to an abandoned version too: it isn't activity.
        val ids = entries.map { it.long("id") }.toSet()
        val moves = events.filter { it.long("releaseId") in ids && it.str("status").substringBefore(' ') !in passive }.map { it.long("at") }
        return (entries.map { it.long("created") } + moves).max() < live.long("created") - 30 * DAY
    }

    /** Versions (releases grouped by plain version) numbered above the live one that were abandoned (the app log's rule), so they are neither next nor anyone's previous. */
    private fun leftBehind(byVersion: Map<String, List<JsonObject>>, events: List<JsonObject>, live: JsonObject?): Set<String> {
        if (live == null) return emptySet()
        val liveVersion = Health.plainVersion(live.str("version"))
        return byVersion.filter { (x, rs) -> x.isNotEmpty() && Health.older(liveVersion, x) && abandoned(rs, events, live) }.keys
    }

    /** The release live in its store (the panel's liveVersion): Google Play production, else the App Store version ready for sale, else the published direct download. */
    private fun liveRelease(releases: List<JsonObject>, platform: String): JsonObject? {
        val mine = releases.filter { it.str("platform") == platform }.sortedByDescending { it.long("created") }
        return if (platform == "android") mine.firstOrNull { it.str("store") == "play" && it.str("track") == "production" }
        else mine.firstOrNull { it.str("store") == "app_store" && it.str("status") in AppLog.liveStatuses } ?: mine.firstOrNull { it.str("store") == "direct" && it.str("status") == "published" }
    }
    private fun production(e: JsonObject): Boolean { val word = e.str("status").substringBefore(' ')
        return (e.str("store") == "app_store" && word in AppLog.liveStatuses) || (e.str("store") == "play" && e.str("track") == "production" && word == "completed") || (e.str("store") == "direct" && word == "published") }
    /** When the live entry first reached its live status, and whether that date is approximate (first import, or no event at all). */
    private fun liveSince(live: JsonObject, app: Long): Pair<Long, Boolean> =
        log.releaseEvents(app, 2000).filter { it.long("releaseId") == live.long("id") && production(it) }.minByOrNull { it.long("at") }?.let { it.long("at") to (it.long("dated") != 1L) } ?: (live.long("created") to true)
    /** The build that shipped: Google Play names it; elsewhere the newest TestFlight or direct-download build of the version. */
    private fun shippedBuild(live: JsonObject, releases: List<JsonObject>): String? =
        (if (live.str("store") == "play") live.str("build") else releases.filter { it.str("platform") == live.str("platform") && Health.plainVersion(it.str("version")) == Health.plainVersion(live.str("version")) && it.str("store") in setOf("testflight", "direct") }
            .maxByOrNull { it.long("created") }?.str("build") ?: live.str("build")).ifEmpty { null }

    /** One customer's whole portrait with the app's live versions, for an AI analysis (Analyses builds the prompt from it). */
    internal fun customerContext(app: JsonObject, id: String): JsonObject {
        val releases = log.releases(app.long("id")); val platforms = app["platformKeys"]?.jsonArray?.map { it.jsonPrimitive.content }.orEmpty()
        val live = platforms.mapNotNull { p -> liveRelease(releases, p)?.let { p to JsonPrimitive(Health.plainVersion(it.str("version"))) } }.toMap()
        return obj("app" to o("name" to app.str("name"), "platforms" to app["platforms"], "liveVersions" to JsonObject(live)),
            "customer" to customer(obj("app" to app.str("slug"), "customer" to id, "sessions" to 30, "recent_events" to 60), steps = 400))
    }

    private fun appOverview(a: JsonObject, grant: Grant): JsonElement {
        val app = requireApp(a); val id = app.long("id"); val now = System.currentTimeMillis(); val day = today()
        val rows = log.purchases(id)
        fun window(from: Long, to: Long) = (from until to).map { day.minusDays(it).toString() }.toSet().let { days -> rows.filter { it.str("day") in days } }
        // The seven full days that end yesterday against the seven before: a part of today would always read as a fall.
        val week = window(1, 8); val before = window(8, 15)
        // Percentages of small figures mislead ($90 → $0 reads −100%): below $MIN_CHANGE_BASE_USD only the difference is given.
        fun change(now: Double, then: Double) = if (then >= MIN_CHANGE_BASE_USD) pct((now - then) / then) else null
        fun snap(r: JsonObject?, key: String) = (r?.get(key) as? JsonPrimitive)?.doubleOrNull
        val latest = rows.filter { snap(it, "mrr") != null }.maxByOrNull { it.str("day") }
        val ago = latest?.let { l -> rows.firstOrNull { it.str("day") == LocalDate.parse(l.str("day")).minusDays(30).toString() && snap(it, "mrr") != null } }
        val rating = insights.reviews(id).list("summary").filter { (it["rating"] as? JsonPrimitive)?.doubleOrNull != null && it.long("count") > 0 }.maxByOrNull { it.long("count") }
        val releases = log.releases(id); val versions = log.versionStats(id); val crash = log.crashFree(id); val issues = log.issues(id, now - 120 * DAY)
        val events = log.releaseEvents(id, 2000)
        val platforms = app["platformKeys"]!!.jsonArray.map { it.jsonPrimitive.content }
        val testing = testingQueue(obj("app" to app.str("slug"), "limit" to 1)).jsonObject
        val reviews = insights.reviews(id).list("reviews").filter { it.long("at") >= now - 30 * DAY }
        val newIssues = log.issues(id, now - 7 * DAY)
        val website = insights.website(id).takeIf { it.long("updated") > 0L }?.let(Insights::withoutAutomated)
        val customers = if ("customers" in grant.scopes) log.customers(id).list("customers") else null
        return o("app" to app.str("slug"), "name" to app.str("name"), "today" to day.toString(),
            "figures" to o(
                "mrrUsd" to latest?.let { money(it.num("mrr")) }, "mrrDay" to latest?.str("day"), "mrrChangePctVs30DaysAgo" to ago?.let { change(latest!!.num("mrr"), it.num("mrr")) }, "mrrChangeUsdVs30DaysAgo" to ago?.let { money(latest!!.num("mrr") - it.num("mrr")) },
                "activeSubscriptions" to snap(latest, "actives")?.toLong(), "activeTrials" to snap(latest, "activeTrials")?.toLong(),
                "revenue7dUsd" to money(week.sumOf { it.num("revenue") }), "revenuePrevious7dUsd" to money(before.sumOf { it.num("revenue") }),
                "revenueChangePct" to change(week.sumOf { it.num("revenue") }, before.sumOf { it.num("revenue") }), "revenueChangeUsd" to money(week.sumOf { it.num("revenue") } - before.sumOf { it.num("revenue") }),
                "newSubscribers7d" to week.sumOf { it.long("subscriptions") }, "trialsStarted7d" to week.sumOf { it.long("trials") },
                "websiteVisitors7d" to website?.child("summary")?.child("7d")?.long("users"),
                "websiteVisitorsPrevious7d" to website?.child("summary")?.child("prev7d")?.long("users"),
                "websiteAutomatedVisitors7dLeftOut" to website?.child("summary")?.child("7d")?.get("automatedVisitorsLeftOut"),
                "rating" to rating?.let { r -> o("platform" to r.str("platform"), "stars" to (r["rating"] as JsonPrimitive).double.let { (it * 100).roundToLong() / 100.0 }, "ratings" to r.long("count")) }),
            "platforms" to platforms.map { p ->
                val live = liveRelease(releases, p); val v = live?.let { Health.plainVersion(it.str("version")) }
                val health = v?.let { Health.release(versions, crash, issues, p, it) }
                val byVersion = releases.filter { it.str("platform") == p }.groupBy { Health.plainVersion(it.str("version")) }; val behind = leftBehind(byVersion, events, live)
                val newer = byVersion.filter { (x, _) -> x.isNotEmpty() && (v == null || Health.older(v, x)) && x !in behind }.values.flatten()
                val next = newer.map { Health.plainVersion(it.str("version")) }.distinct().sortedWith(Health.newestFirst).firstOrNull()
                o("platform" to p,
                    "live" to live?.let { r -> val went = liveSince(r, id); o("version" to v, "store" to r.str("store"), "build" to shippedBuild(r, releases), "since" to iso(went.first), "sinceApproximate" to went.second.takeIf { it }) },
                    "people" to health?.long("people")?.takeIf { it > 0 }, "crashFree" to health?.child("crashes"),
                    "next" to next?.let { n -> o("version" to n, "stores" to newer.filter { Health.plainVersion(it.str("version")) == n }.groupBy { it.str("store") to it.str("track") }.values.map { it.first() }
                        .map { r -> o("store" to r.str("store"), "track" to r.str("track"), "build" to r.str("build"), "status" to r.str("status"), "since" to iso(r.long("created"))) }) })
            },
            "testing" to o("toCheck" to testing.long("changes") - testing.long("checked"), "checked" to testing.long("checked"), "sinceProduction" to testing["productionSince"]),
            "reviews30d" to o("count" to reviews.size, "unhappy" to reviews.count { it.long("rating") <= 2 }, "averageStars" to reviews.takeIf { it.isNotEmpty() }?.map { it.long("rating") }?.average()?.let(::round1)),
            "newIssues7d" to o("count" to newIssues.size, "crashes" to newIssues.count { it.str("level") == "fatal" || it.long("unhandled") == 1L },
                "top" to newIssues.sortedByDescending { it.long("users") }.take(3).map { Health.issueBrief(it, null) }),
            "customers" to customers?.let { all -> AppLog.customerBrief(all).let { b -> JsonObject(b - "customers" - "atRiskMonthly" + ("atRiskMonthlyUsd" to b["atRiskMonthly"]!!) +
                ("riskReasons" to JsonArray(b["riskReasons"]!!.jsonArray.map { r -> r.jsonObject.let { JsonObject(it - "monthly" + ("monthlyUsd" to it["monthly"]!!)) } }))) } },
            "lateImports" to log.importTimes(id).let { t -> Alerts.importLimits.keys.filter { Alerts.late(it, t.long(it), now) } },
            "about" to "Revenue figures are RevenueCat's (USD); the 7-day figures are the seven full days that end yesterday (UTC). MRR and active counts are the latest daily snapshot. Crash-free users count people and need $MIN_PEOPLE of them. Percent changes are left out when the earlier figure is under ${'$'}${MIN_CHANGE_BASE_USD.toInt()}; the USD difference is always given. Details: get_revenue, get_version, get_testing_queue, get_reviews, list_issues, list_customers.")
    }

    /** The platform's production release and when its shipped build was made (the app log's Testing tab uses the same rule). */
    private fun productionCut(releases: List<JsonObject>, platform: String): Pair<JsonObject, Long>? {
        val live = liveRelease(releases, platform) ?: return null
        val version = Health.plainVersion(live.str("version")); val same = releases.filter { it.str("platform") == platform && Health.plainVersion(it.str("version")) == version }
        val at = if (live.str("store") == "play") newestCode(live)?.let { firstPlaySighting(releases, platform, it) } ?: same.filter { it.str("store") == "play" }.minOfOrNull { it.long("created") }
            else same.filter { it.str("store") in setOf("testflight", "direct") }.maxOfOrNull { it.long("created") }
        return live to (at ?: live.long("created"))
    }

    /** A release's build codes: Google Play lists several ("28,29", an older code kept beside the new one), the other stores one. */
    private fun codes(r: JsonObject) = r.str("build").split(",").map { it.trim() }.filter { it.isNotEmpty() }
    /** The build a release ships: its highest code, since build codes only grow. */
    private fun newestCode(r: JsonObject) = codes(r).maxByOrNull { it.toLongOrNull() ?: -1 }
    /** When a Google Play version code first appeared, on any track and under any release name (codes are unique per app). */
    private fun firstPlaySighting(releases: List<JsonObject>, platform: String, code: String) =
        releases.filter { it.str("platform") == platform && it.str("store") == "play" && code in codes(it) }.minOfOrNull { it.long("created") }
    private fun platformKeys(app: JsonObject) = app["platformKeys"]!!.jsonArray.map { it.jsonPrimitive.content }

    /** Where a platform's testing queue starts: its production build, or 90 days back on a platform never released. */
    private fun queueStart(releases: List<JsonObject>, platform: String, now: Long) = productionCut(releases, platform)?.second ?: (now - 90 * DAY)

    /**
     * What Codex needs for a version's release notes (`<platform>:<version>`): the changes people notice (with something to test) made on that
     * platform since its production build and up to the version's newest test build, and the platform's earlier notes.
     */
    internal fun notesContext(app: JsonObject, subject: String): JsonObject {
        val (platform, version) = subject.split(":", limit = 2); val id = app.long("id"); val now = System.currentTimeMillis()
        val releases = log.releases(id); val keys = platformKeys(app)
        val mine = releases.filter { it.str("platform") == platform && Health.plainVersion(it.str("version")) == version }; val stores = mine.map { it.str("store") }.toSet()
        val from = queueStart(releases, platform, now)
        // A build was made when it first appeared: a Google Play release's newest code on any track, other stores' builds by their rows.
        fun built(r: JsonObject) = (if (r.str("store") == "play") newestCode(r)?.let { firstPlaySighting(releases, platform, it) } else null) ?: r.long("created")
        val to = mine.filter { it.str("store") in installable }.maxOfOrNull(::built) ?: now
        val store = when { platform == "android" -> "Google Play"; "direct" in stores && "app_store" !in stores && "testflight" !in stores -> "direct download"; else -> "App Store" }
        val changes = log.changes(id, 2000).filter { c ->
            val tagged = split(c.str("platforms")).filter { it in keys }
            // A commit that says there is nothing to test is nothing people notice either.
            c.long("at") in (from + 1)..to && c.str("type") in NOTICEABLE && markable(c) && (tagged.isEmpty() || platform in tagged)
        }.take(80).map { o("at" to utcDay(it.long("at")), "type" to it.str("type"), "title" to it.str("title").take(200), "howToTest" to guide(it.str("details"))?.take(400)) }
        val earlier = releases.filter { it.str("platform") == platform && it.str("notes").isNotBlank() && Health.plainVersion(it.str("version")) != version }.take(3)
            .map { o("version" to Health.plainVersion(it.str("version")), "notes" to it.str("notes").take(800)) }
        return obj("app" to o("name" to app.str("name"), "website" to app.str("website"), "platform" to platform), "version" to version, "store" to store, "changes" to JsonArray(changes), "earlierNotes" to JsonArray(earlier))
    }

    /** The most changes one ranking covers, so the prompt stays a reasonable size. */
    private val triageLimit = 150

    /** What Codex needs to rank the testing queue: the app, how many changes nobody has checked yet, and the newest of them (every platform). */
    internal fun triageContext(app: JsonObject): JsonObject {
        val open = queue(app, null, log.releases(app.long("id"))).filter { it["checked"] != JsonPrimitive(true) }
        val sent = open.take(triageLimit).map { c -> JsonObject(c.filterKeys { it in setOf("id", "title", "type", "platforms") } + listOfNotNull(c.str("howToTest").takeIf { it.isNotEmpty() }?.let { "howToTest" to JsonPrimitive(it.take(400)) })) }
        return obj("app" to o("name" to app.str("name"), "website" to app.str("website")), "open" to open.size, "changes" to JsonArray(sent))
    }

    private fun testingQueue(a: JsonObject): JsonElement {
        val app = requireApp(a); val platform = platform(a); val limit = a.int("limit", 100, 1..300)
        val keys = platformKeys(app).filter { platform == null || it == platform }
        val releases = log.releases(app.long("id")); val cuts = keys.associateWith { productionCut(releases, it) }
        val queue = queue(app, platform, releases)
        return o("app" to app.str("slug"), "productionSince" to cuts.map { (p, cut) -> o("platform" to p, "version" to cut?.first?.let { Health.plainVersion(it.str("version")) }, "builtAt" to cut?.second?.let(::iso), "note" to if (cut == null) "never released: the last 90 days" else null) },
            "changes" to queue.size, "checked" to queue.count { it["checked"] == JsonPrimitive(true) }, "list" to queue.take(limit),
            "about" to "Every change with something to check since each platform's production build, checked ones included. Builds are matched by time: the first build after a commit should carry it. mark_change marks a change checked.")
    }

    /** Every change with something to check since the production build of the platforms it touches (one platform, or all), newest first, checked ones included. */
    private fun queue(app: JsonObject, platform: String?, releases: List<JsonObject>): List<JsonObject> {
        val now = System.currentTimeMillis(); val all = platformKeys(app)
        val keys = all.filter { platform == null || it == platform }
        val builds = releases.filter { it.str("store") in installable }
        val starts = keys.associateWith { queueStart(releases, it, now) }
        return log.changes(app.long("id"), 2000).filter(::markable).let { screens?.addTo(it) ?: it }.mapNotNull { c ->
            val tagged = split(c.str("platforms")).filter { it in all }
            val pending = tagged.ifEmpty { all }.filter { it in keys && c.long("at") > starts.getValue(it) }
            if (pending.isEmpty()) return@mapNotNull null
            val build = builds.filter { it.str("platform") in pending && it.long("created") >= c.long("at") }.minByOrNull { it.long("created") }
            o("id" to c.long("id"), "at" to iso(c.long("at")), "title" to c.str("title"), "type" to c.str("type"), "checked" to (c["marked"] == JsonPrimitive(true)), "platforms" to pending, "author" to c.str("author"), "url" to c.str("url"),
                "screenshots" to (c["screens"] as? JsonArray)?.map { it.jsonObject.str("caption").ifEmpty { "untitled" } },
                "firstBuild" to (build?.let { o("name" to buildName(it), "platform" to it.str("platform"), "at" to iso(it.long("created"))) } ?: "not in a build yet"),
                "howToTest" to (guide(c.str("details"))?.take(1500) ?: c.str("details").lines().filter { it.isNotBlank() }.take(4).joinToString(" ").take(400).ifEmpty { null }))
        }
    }

    private fun version(a: JsonObject): JsonElement {
        val app = requireApp(a); val id = app.long("id")
        val releases = log.releases(id).filter { Health.plainVersion(it.str("version")).isNotEmpty() }
        val platform = platform(a) ?: releases.map { it.str("platform") }.distinct().singleOrNull()
            ?: throw IllegalArgumentException("Name the platform: ${releases.map { it.str("platform") }.distinct().joinToString()}.")
        val mine = releases.filter { it.str("platform") == platform }
        val live = liveRelease(releases, platform); val liveVersion = live?.let { Health.plainVersion(it.str("version")) }
        val events = log.releaseEvents(id, 2000)
        // A version left behind (a stray higher number from long ago) sorts last, so the newest real version leads.
        val byVersion = mine.groupBy { Health.plainVersion(it.str("version")) }; val behind = leftBehind(byVersion, events, live)
        val (real, stray) = byVersion.keys.sortedWith(Health.newestFirst).partition { it !in behind }
        val order = real + stray
        val v = a.text("version")?.let { Health.plainVersion(it) } ?: order.firstOrNull() ?: throw NoSuchElementException("No $platform versions yet.")
        if (v !in order) throw NoSuchElementException("No version $v on $platform. Versions: ${order.take(10).joinToString()}.")
        fun first(version: String) = byVersion.getValue(version).minOf { it.long("created") }
        // The version before is the next lower real one, so a left-behind version never shapes another's commit window (and gets none itself).
        val previous = if (v in behind) null else real.firstOrNull { Health.older(it, v) }; val start = first(v); val from = if (v in behind) start else previous?.let(::first) ?: (start - 60 * DAY)
        val names = events.filter { it.str("platform") == platform && Health.plainVersion(it.str("version")) == v && it.long("baseline") == 0L }
        val changes = log.changes(id, 2000).filter { c -> c.long("at") in (from + 1)..start && split(c.str("platforms")).let { it.isEmpty() || platform in it } }
        val health = Health.release(log.versionStats(id), log.crashFree(id), log.issues(id, System.currentTimeMillis() - 120 * DAY), platform, v)
        fun stage(x: String) = when { liveVersion == null -> "unreleased"; x == liveVersion -> "live"; Health.older(liveVersion, x) && x !in behind -> "next"; else -> "older" }
        val went = if (stage(v) == "live") liveSince(live!!, id) else null
        return o("app" to app.str("slug"), "platform" to platform, "version" to v, "stage" to stage(v),
            "live" to if (stage(v) == "live") o("store" to live!!.str("store"), "track" to live.str("track"), "since" to iso(went!!.first), "sinceApproximate" to went.second.takeIf { it },
                "shippedBuild" to shippedBuild(live, releases)) else liveVersion?.let { o("liveVersion" to it, "store" to live.str("store")) },
            "previousVersion" to previous, "firstBuild" to iso(start),
            "versions" to order.take(12).map { x -> o("version" to x, "stage" to stage(x), "firstBuild" to iso(first(x))) },
            "stores" to mine.filter { Health.plainVersion(it.str("version")) == v }.map { r -> o("store" to r.str("store"), "track" to r.str("track"), "build" to r.str("build"), "status" to r.str("status"), "since" to iso(r.long("created")), "url" to r.str("url"), "notes" to r.str("notes").take(600)) },
            "history" to names.map { e -> o("at" to iso(e.long("at")), "approximateDate" to (e.long("dated") != 1L).takeIf { it }, "store" to e.str("store"), "track" to e.str("track"), "build" to e.str("build"), "status" to e.str("status")) },
            "changes" to changes.map { c -> o("id" to c.long("id"), "at" to iso(c.long("at")), "title" to c.str("title"), "type" to c.str("type"), "marked" to (c["marked"] == JsonPrimitive(true)).takeIf { it }, "url" to c.str("url")) },
            "health" to health, "about" to "Stage compares with the version live in its store (Google Play production, the App Store version ready for sale, else the published direct download). Commits are matched by time: made after the previous version's first build and up to this version's first build.")
    }

    // ---- Actions (only with the actions permission) ----

    /** An action Claude takes for the owner: audited with an idempotency record like the panel's own buttons. */
    private suspend fun act(grant: Grant, target: String, action: String, block: suspend (String) -> Unit) {
        val request = java.util.UUID.randomUUID().toString()
        check(db.beginAction(actor(grant), target, action, request))
        try { block(request); db.finishAction(request, "accepted") } catch (e: Exception) { db.finishAction(request, "failed-or-uncertain"); throw e }
    }

    private suspend fun projectAction(a: JsonObject, grant: Grant): JsonElement {
        val r = findProject(a.text("project") ?: throw IllegalArgumentException("Name the resource (UUID or name from list_projects)."))
        val action = when (val asked = a.text("action")?.lowercase()) { "redeploy" -> "deploy"; "start", "stop", "restart" -> asked; else -> throw IllegalArgumentException("Action is start, stop, restart or redeploy.") }
        require(r["canControl"] != JsonPrimitive(false)) { "The panel itself is managed in Coolify, not from here." }
        require(action != "deploy" || r.str("type") == "application") { "Redeploy is available for applications; restart a ${r.str("type")} instead." }
        act(grant, r.str("uuid"), action) { request -> features?.submit(request, r.str("uuid"), action) ?: projects.action(r.str("uuid"), action) }
        return o("resource" to displayName(r), "action" to action, "result" to "Accepted by Coolify. The outcome reconciles in a minute or two: check get_operations.")
    }

    private suspend fun replyFeedback(a: JsonObject, grant: Grant): JsonElement {
        val id = (a["feedback_id"] as? JsonPrimitive)?.longOrNull ?: throw IllegalArgumentException("Give the feedback_id from get_bot_overview.")
        val text = a.text("text") ?: throw IllegalArgumentException("Give the reply text.")
        require(text.length <= 3500) { "Keep the reply under 3500 characters." }
        act(grant, "feedback:$id", "reply") { bot.reply(id, text) }
        return o("feedback" to id, "result" to "Reply sent.")
    }

    private suspend fun decideClaim(a: JsonObject, grant: Grant): JsonElement {
        val id = (a["claim_id"] as? JsonPrimitive)?.longOrNull ?: throw IllegalArgumentException("Give the claim_id from get_bot_overview.")
        val decision = a.text("decision")?.lowercase()?.takeIf { it in setOf("approve", "reject") } ?: throw IllegalArgumentException("Decision is approve or reject.")
        var result: JsonElement = JsonNull
        act(grant, "claim:$id", decision) { result = bot.decide(id, decision) }
        return o("claim" to id, "decision" to decision, "result" to result)
    }

    // ---- Customers ----

    private fun listCustomers(a: JsonObject): JsonElement {
        val app = requireApp(a); val filter = a.text("filter")?.lowercase() ?: "all"; val sort = a.text("sort")?.lowercase() ?: "spent"
        val search = a.text("search")?.lowercase(); val limit = a.int("limit", 30, 1..200); val now = System.currentTimeMillis()
        val data = log.customers(app.long("id")); val directory = data.list("customers")
        val platform = a.text("platform")?.lowercase() ?: "all"
        require(platform == "all" || platform in Portrait.platformLabels) { "Unknown customer platform." }
        val all = directory.filter { platform == "all" || Portrait.platform(it) == platform }
        val chosen = all.filter { c ->
            when (filter) {
                "paying" -> Portrait.paying(c); "non_paying" -> !Portrait.paying(c); "at_risk" -> Portrait.risk(c) != null
                "subscribers" -> c.str("status") == "active" && !Portrait.grant(Portrait.plan(c)); "trials" -> Portrait.inTrial(c)
                "lapsed" -> c.str("status") == "expired" && c.num("spent") > 0; "trial_ended" -> c.str("status") == "expired" && c.num("spent") <= 0
                "billing_issues" -> c.str("status") in setOf("in_grace_period", "in_billing_retry"); "one_time" -> c.str("status") == "purchase"
                "free_access" -> Portrait.freeAccess(c)
                "from_ads" -> Portrait.attribution(c)?.get("ads") == JsonPrimitive(true); "with_errors" -> Portrait.issues(c).isNotEmpty()
                "all" -> true; else -> throw IllegalArgumentException("Filter is ${customerFilters.joinToString()}.")
            } && (search == null || Portrait.contact(c).let { who -> listOfNotNull(c.str("id"), who.name, who.email).any { it.lowercase().contains(search) } })
        }.sortedWith(if (filter == "at_risk") compareBy { Portrait.risk(it)?.second?.takeIf { e -> e > 0 } ?: Long.MAX_VALUE } else when (sort) {
            "recent" -> compareByDescending<JsonObject> { Portrait.lastActive(it) }; "newest" -> compareByDescending<JsonObject> { Portrait.firstSeen(it) }
            "errors" -> compareByDescending<JsonObject> { Portrait.errorEvents(it) }.thenByDescending { it.num("spent") }
            else -> compareByDescending<JsonObject> { it.num("spent") }.thenByDescending { Portrait.lastActive(it) }
        })
        val links = data.child("links"); val analysed = analyses.customerStatuses(app.long("id"))
        return o("app" to app.str("slug"), "platform" to platform,
            "summary" to o("customers" to all.size, "nonPaying" to all.count { !Portrait.paying(it) }, "paying" to all.count(Portrait::paying), "everPaid" to all.count { it.num("spent") > 0 }, "revenueUsd" to money(all.sumOf { it.num("spent") }),
                "subscribedNow" to all.count(Portrait::renewing), "cancelledStillRunning" to all.count { it.str("status") == "active" && !Portrait.renewing(it) && !Portrait.grant(Portrait.plan(it)) },
                "inTrial" to all.count(Portrait::inTrial), "freeAccess" to all.count(Portrait::freeAccess),
                "usedAppThisWeek" to all.count { Portrait.lastActive(it) >= now - 7 * DAY },
                "fromAds" to all.count { Portrait.attribution(it)?.get("ads") == JsonPrimitive(true) }, "knownSource" to all.count { (Portrait.attribution(it)?.str("source") ?: "Unknown") != "Unknown" },
                "hitErrors" to all.count { Portrait.issues(it).isNotEmpty() }, "hadACrash" to all.count { c -> Portrait.issues(c).any(Portrait::crash) },
                "atRisk" to all.count { Portrait.risk(it) != null }, "withAiAnalysis" to all.count { analysed[it.str("id")]?.long("saved")?.let { s -> s > 0 } == true },
                "atRiskMonthlyUsd" to money(all.sumOf { Portrait.risk(it)?.third ?: 0.0 }),
                "discovered" to links?.long("discovered"), "pending" to links?.long("pending"), "posthogLinked" to links?.long("posthogMatched"), "sentryLinked" to links?.long("sentryMatched"),
                "byPlatform" to Portrait.breakdown(all, top = 10) { Portrait.platformLabels[Portrait.platform(it)].orEmpty() },
                "bySource" to Portrait.breakdown(all) { Portrait.attribution(it)?.str("source") ?: "Unknown" },
                "byCountry" to Portrait.breakdown(all) { Portrait.country(it).let(::countryName) },
                "byStoreCountry" to all.associateWith(Portrait::storeCountry).filterValues { it.isNotEmpty() }.let { known -> Portrait.breakdown(known.keys.toList()) { countryName(known.getValue(it)) } },
                "byDeviceLanguage" to Portrait.breakdown(all, label = Portrait::deviceLanguage),
                "byPlan" to Portrait.breakdown(all) { Portrait.plan(it)?.str("product")?.ifEmpty { null } ?: it.child("revenuecat")?.list("purchases")?.firstOrNull()?.str("product")?.ifEmpty { null } ?: "No plan" }),
            "matching" to chosen.size,
            "customers" to chosen.take(limit).map { c ->
                val ph = c.child("posthog"); val p = Portrait.plan(c); val issues = Portrait.issues(c)
                val who = Portrait.contact(c)
                o("id" to c.str("id"), "name" to who.name, "email" to who.email, "state" to Portrait.state(c), "spentUsd" to money(c.num("spent")),
                    "plan" to p?.let { o("product" to it.str("product"), "period" to it.str("period"), "store" to it.str("store"), "autoRenew" to it.str("autoRenew"), "periodEnds" to iso(Portrait.ends(it))) },
                    "country" to countryName(Portrait.country(c)), "storeCountry" to Portrait.storeCountry(c).ifEmpty { null }?.let(::countryName), "deviceLanguage" to Portrait.deviceLocale(c).ifEmpty { null }?.let(::languageName),
                    "platform" to Portrait.platformLabels[Portrait.platform(c)], "platformKey" to Portrait.platform(c), "appVersion" to Portrait.usesNow(c).first,
                    "device" to Portrait.deviceName(ph?.str("device"), ph?.str("os")), "firstSeen" to iso(Portrait.firstSeen(c)), "lastActive" to iso(Portrait.lastActive(c)),
                    "activityStatus" to if (ph != null) "available" else if (c.long("posthogChecked") > 0) "no_matched_events" else "pending", "posthogCheckedAt" to iso(c.long("posthogChecked")),
                    "sessions" to ph?.long("sessions"), "activeDays" to ph?.long("days"),
                    "sentryIssues" to issues.size.takeIf { it > 0 }, "errorEvents" to Portrait.errorEvents(c).takeIf { it > 0 }, "crashed" to issues.any(Portrait::crash).takeIf { it },
                    "attribution" to Portrait.attribution(c),
                    "atRisk" to Portrait.risk(c)?.let { (why, ends, monthly) -> o("reason" to why, "accessEnds" to iso(ends), "monthlyUsd" to money(monthly)) },
                    "aiAnalysis" to analysed[c.str("id")]?.let { o("status" to it.str("status"), "finishedAt" to iso(it.long("finished")), "savedAt" to iso(it.long("saved"))) })
            },
            "about" to "Spent is what the stores charged so far, before fees. paying leaves out customers whose subscription ended; everPaid counts them, and revenueUsd is what everPaid spent. App activity covers 180 days and errors 90. Three different places: country is where they are by IP address (PostHog's location, else where RevenueCat last saw them); storeCountry is the country of the store account (App Store, Google Play, …) their plan or purchase is on, which sets their price; deviceLanguage is the language set on their device. Platform is where last seen, from the newer PostHog or RevenueCat observation; missing platform data stays unknown.")
    }

    private fun listAnalyses(a: JsonObject): JsonElement {
        val status = a.text("status")?.lowercase()?.also { require(it in Analyses.statuses) { "Status is one of ${Analyses.statuses.joinToString()}." } }
        return analyses.listCustomers(app(a.text("app"))?.long("id"), status, a.wholeOrNull("days", 1L..3650)?.toInt(), a.text("search")?.also { require(it.length <= 200) { "Search is up to 200 characters." } },
            a.flag("every_job", false), a.wholeOrNull("before", 1L..Long.MAX_VALUE), a.int("limit", 50, 1..200))
    }

    private fun analysisCustomer(a: JsonObject): String =
        a.text("customer")?.takeIf { it.length <= 200 } ?: throw IllegalArgumentException("Give the RevenueCat customer ID.")

    private fun customer(a: JsonObject, steps: Int = 60): JsonElement {
        val app = requireApp(a); val id = a.text("customer") ?: throw IllegalArgumentException("Give the RevenueCat customer ID.")
        val recent = a.int("recent_events", 80, 0..400); val sessionCount = a.int("sessions", 15, 0..100)
        val data = log.customer(app.long("id"), id); val c = data.child("customer")!!; val links = data.child("links")
        val ph = c.child("posthog"); val rc = c.child("revenuecat"); val sentry = c.child("sentry"); val props = ph?.child("properties")
        val project = links?.str("project").orEmpty(); val events = data.list("events"); val issues = Portrait.issues(c)
        val since = Portrait.firstSeen(c); val seen = Portrait.lastActive(c); val now = System.currentTimeMillis()
        val country = Portrait.country(c)
        // Sentry's per-day counts: [day, issue ID, events].
        val errorDays = (sentry?.get("days") as? JsonArray).orEmpty().mapNotNull { it as? JsonArray }.filter { it.size >= 3 }
            .groupBy({ it[1].jsonPrimitive.content }, { it[0].jsonPrimitive.content to (it[2].jsonPrimitive.longOrNull ?: 0L) })
        return o("app" to app.str("slug"), "id" to c.str("id"), "platform" to Portrait.platformLabels[Portrait.platform(c)], "platformKey" to Portrait.platform(c), "state" to Portrait.state(c), "status" to c.str("status"), "spentUsd" to money(c.num("spent")),
            "activityStatus" to if (ph != null) "available" else if (c.long("posthogChecked") > 0) "no_matched_events" else "pending", "posthogCheckedAt" to iso(c.long("posthogChecked")),
            "payments" to events.count { it.num("usd") > 0 && it.str("kind") != "refund" }, "updated" to iso(c.long("updated")),
            "contact" to Portrait.contact(c).let { who -> o("name" to who.name, "email" to who.email, "phone" to who.phone) },
            "overview" to o(
                "location" to Portrait.place(props?.text("\$geoip_city_name"), props?.text("\$geoip_subdivision_1_name"), props?.text("\$geoip_country_name") ?: countryName(country)),
                "timeZone" to props?.text("\$geoip_time_zone"), "storeCountry" to Portrait.storeCountry(c).ifEmpty { null }?.let(::countryName),
                "deviceLanguage" to Portrait.deviceLocale(c).ifEmpty { null }?.let(::languageName), "device" to Portrait.deviceName(ph?.str("device"), ph?.str("os")),
                "platform" to Portrait.platformLabels[Portrait.platform(c)], "system" to Portrait.usesNow(c).second, "appVersion" to Portrait.usesNow(c).first, "startedOnVersion" to ph?.str("firstVersion")?.takeIf { it != ph.str("appVersion") },
                "firstSeen" to iso(since), "withYouDays" to if (since > 0) (now - since) / DAY else null, "lastActive" to iso(seen),
                "daysInApp" to ph?.long("days"), "sessions" to ph?.long("sessions"), "events" to ph?.long("events"),
                "sentryIssues" to issues.size, "crashes" to issues.count(Portrait::crash), "source" to (Portrait.attribution(c)?.str("source") ?: "Unknown"),
                "trackingPermission" to rc?.child("attributes")?.text("\$attConsentStatus"), "otherIds" to rc?.list("aliases")?.size?.takeIf { it > 0 }),
            "attribution" to Portrait.attribution(c),
            "revenuecat" to rc?.let { r ->
                o("firstSeen" to iso(seenAt(r.long("firstSeen"))), "lastSeen" to iso(r.long("lastSeen")), "country" to countryName(r.str("country")), "platform" to r.str("platform"), "platformVersion" to r.str("platformVersion"),
                    "appVersion" to r.str("appVersion"), "entitlements" to r["entitlements"], "experiment" to r["experiment"]?.takeIf { it !is JsonNull }, "aliases" to (r["aliases"] as? JsonArray)?.takeIf { it.isNotEmpty() },
                    "attributes" to r.child("attributes")?.takeIf { it.isNotEmpty() },
                    "subscriptions" to r.list("subscriptions").map { s ->
                        if (Portrait.grant(s)) o("grant" to "free access granted in RevenueCat", "product" to s.str("product"), "access" to s["access"], "started" to iso(s.long("startsAt")),
                            "runs" to if (Portrait.access(s)) Portrait.grantEnds(s, now) else null, "ended" to if (!Portrait.access(s)) iso(Portrait.ends(s)) else null)
                        else o("offer" to if (Portrait.freeOffer(s)) "free access from an offer code; it never renews and is not a cancelled trial" else null, "product" to s.str("product"), "period" to s.str("period"), "store" to s.str("store"), "status" to s.str("status"), "autoRenew" to s.str("autoRenew"), "access" to s["access"],
                            "started" to iso(s.long("startsAt")), "periodStarts" to iso(s.long("periodStartsAt")), "periodEnds" to iso(s.long("periodEndsAt")), "ends" to iso(s.long("endsAt")),
                            "usd" to money(s.num("usd")), "country" to countryName(s.str("country")), "offering" to s.str("offering"))
                    },
                    "purchases" to r.list("purchases").map { p -> o("product" to p.str("product"), "store" to p.str("store"), "at" to iso(p.long("at")), "usd" to money(p.num("usd")), "status" to p.str("status"), "country" to countryName(p.str("country")), "offering" to p.str("offering")) })
            },
            "history" to events.map { e ->
                o("at" to iso(e.long("at")), "kind" to e.str("kind"), "product" to e.str("product"), "period" to e.str("period"), "store" to e.str("store"), "country" to countryName(e.str("country")),
                    "usd" to e.num("usd").takeIf { it != 0.0 }?.let(::money),
                    "localAmount" to if (e.str("currency").isNotEmpty() && e.str("currency") != "USD" && e.num("amount") != 0.0) "${money(e.num("amount"))} ${e.str("currency")}" else null)
            },
            "posthog" to ph?.let { p ->
                o("firstSeen" to iso(seenAt(p.long("firstSeen"))), "lastSeen" to iso(p.long("lastSeen")), "events" to p.long("events"), "activeDays" to p.long("days"), "sessions" to p.long("sessions"),
                    "versions" to p["versions"], "firstVersion" to p.str("firstVersion"), "appVersion" to p.str("appVersion"), "device" to p.str("device"), "os" to listOf(p.str("os"), p.str("osVersion")).filter { it.isNotEmpty() }.joinToString(" "),
                    "eventsPerDay" to (p["daily"] as? JsonArray)?.mapNotNull { (it as? JsonArray)?.takeIf { d -> d.size >= 3 }?.let { d -> "${d[0].jsonPrimitive.content}: ${d[1].jsonPrimitive.content} events, ${d[2].jsonPrimitive.content} sessions" } },
                    "topEvents" to (p["top"] as? JsonArray)?.mapNotNull { (it as? JsonArray)?.takeIf { t -> t.size >= 3 } }?.filter { Portrait.notable(it[0].jsonPrimitive.content) }?.map { t ->
                        val event = t[0].jsonPrimitive.content
                        o("event" to event, "label" to Portrait.eventLabel(event), "failure" to failure.containsMatchIn(event).takeIf { it }, "count" to t[1].jsonPrimitive.longOrNull, "last" to iso(t[2].jsonPrimitive.longOrNull ?: 0L))
                    },
                    "appSettings" to p.child("properties")?.filterKeys { !it.startsWith("$") }?.takeIf { it.isNotEmpty() }?.let(::JsonObject),
                    "personProperties" to p.child("properties")?.filterKeys { it.startsWith("$") }?.takeIf { it.isNotEmpty() }?.let(::JsonObject))
            },
            "sessions" to if (sessionCount > 0) Portrait.sessions(ph?.get("recent") as? JsonArray, sessionCount, steps) else null,
            "latestEvents" to (ph?.get("recent") as? JsonArray)?.mapNotNull { it as? JsonArray }?.filter { it.size >= 5 }?.sortedByDescending { it[0].jsonPrimitive.longOrNull ?: 0L }?.take(recent)?.map { e ->
                o("at" to iso(e[0].jsonPrimitive.longOrNull ?: 0L), "event" to e[1].jsonPrimitive.content, "session" to e[2].jsonPrimitive.contentOrNull?.take(12), "version" to e[3].jsonPrimitive.contentOrNull,
                    "screen" to e[4].jsonPrimitive.contentOrNull, "platform" to (e.getOrNull(6) as? JsonPrimitive)?.contentOrNull?.let { Portrait.platformLabels[Portrait.normalizePlatform(it)] }, "properties" to (e.getOrNull(5) as? JsonObject)?.takeIf { it.isNotEmpty() })
            },
            "sentryIssues" to issues.map { i ->
                o("id" to i.str("shortId").ifEmpty { i.str("id") }, "title" to i.str("title"), "level" to i.str("level"), "crash" to Portrait.crash(i).takeIf { it }, "unhandled" to (i["unhandled"] == JsonPrimitive(true)).takeIf { it },
                    "platform" to i.str("platform"), "events" to i.long("events"), "firstSeen" to iso(i.long("firstSeen")), "lastSeen" to iso(i.long("lastSeen")), "versions" to i["versions"],
                    "byDay" to errorDays[i.str("id")]?.groupBy({ it.first }, { it.second })?.mapValues { (_, n) -> n.sum() }?.toSortedMap(),
                    "url" to Portrait.sentryIssueLink(i.str("id"), c.str("id")))
            },
            "links" to o("revenuecat" to if (project.isNotEmpty()) "https://app.revenuecat.com/projects/${project.encodeURLPathPart()}/customers/${c.str("id").encodeURLPathPart()}" else null,
                "posthogEvents" to Portrait.posthogLink(links?.long("posthog") ?: 0L, ph?.texts("persons").orEmpty()),
                "sentry" to if ((links?.long("sentry") ?: 0L) > 0) Portrait.sentryLink(c.str("id")) else null),
            "about" to "PostHog activity covers 180 days and keeps their latest 400 events; Sentry errors cover 90 days. Sessions group those latest events; steps are UTC times. " +
                "Spent is what the stores charged so far, before fees. Keep this customer's details private.")
    }

    // ---- Server ----

    private suspend fun resources(refresh: Boolean = false) = projects.projects(refresh).list("resources")
    private fun displayName(r: JsonObject) = r.child("meta")?.str("display_name")?.ifEmpty { null } ?: r.str("name")
    private suspend fun findProject(query: String): JsonObject {
        val all = resources(); val key = query.trim().lowercase()
        all.firstOrNull { it.str("uuid") == query.trim() || displayName(it).lowercase() == key || it.str("name").lowercase() == key }?.let { return it }
        return all.filter { displayName(it).lowercase().contains(key) || it.str("name").lowercase().contains(key) || it.str("url").lowercase().contains(key) }.singleOrNull()
            ?: throw IllegalArgumentException("No single resource matches \"$query\". Use a UUID or name from list_projects.")
    }
    private suspend fun names(): Map<String, String> = runCatching { resources().associate { it.str("uuid") to displayName(it) } }.getOrDefault(emptyMap())

    private suspend fun listProjects(a: JsonObject): JsonElement {
        val status = a.text("status")?.lowercase() ?: "all"; val search = a.text("search")?.lowercase()
        require(status in setOf("all", "problems", "running", "stopped")) { "Status is all, problems, running or stopped." }
        val snapshot = projects.projects(a.flag("refresh", false)); val monitoring = features?.monitoring()
        val health = monitoring?.list("health")?.associateBy { it.str("uuid") }.orEmpty()
        val errors = monitoring?.list("errors")?.associate { it.str("uuid") to it.long("count") }.orEmpty()
        val open = monitoring?.list("incidents")?.filter { it.long("resolved") == 0L }?.associateBy { it.str("uuid").removePrefix("url:").removePrefix("cert:") }.orEmpty()
        val uptime = monitoring?.list("uptime")?.associateBy { it.str("uuid") }.orEmpty()
        val rows = snapshot.list("resources").map { r ->
            val uuid = r.str("uuid"); val st = r.str("status"); val healthy = st.startsWith("running") && !st.contains("unhealthy"); val meta = r.child("meta"); val h = health[uuid]
            Triple(r, healthy, o("uuid" to uuid, "name" to displayName(r), "coolifyName" to r.str("name").takeIf { it != displayName(r) }, "type" to r.str("type"), "status" to st, "healthy" to healthy,
                "project" to r.str("project"), "environment" to r.str("environment"), "url" to r.str("url"), "description" to r.str("description"), "notes" to meta?.str("note"),
                "pinned" to (meta?.long("favorite") == 1L).takeIf { it }, "isThisPanel" to (r["canControl"] == JsonPrimitive(false)).takeIf { it },
                "runtime24hPct" to h?.takeIf { it.long("samples") > 0 }?.let { pct(it.long("healthy").toDouble() / it.long("samples")) }, "errorLines24h" to errors[uuid],
                "websiteUptime24hPct" to uptime[uuid]?.let { round1(it.num("successPct")) }, "websiteDown" to (uptime[uuid]?.get("ok") == JsonPrimitive(false)).takeIf { it },
                "certificateDaysLeft" to (uptime[uuid]?.get("certDays") as? JsonPrimitive)?.longOrNull,
                "openIncident" to open[uuid]?.let { o("since" to iso(it.long("at")), "detail" to it.str("detail")) },
                "containers" to r.list("containers").takeIf { it.size > 1 || r.str("type") == "service" }?.map { c -> o("name" to c.str("name"), "uuid" to c.str("uuid"), "status" to c.str("status")) },
                "dashboard" to r.str("dashboard")))
        }
        val shown = rows.filter { (r, healthy, row) ->
            when (status) { "problems" -> !healthy || row["openIncident"] != null || row["websiteDown"] != null; "running" -> r.str("status").startsWith("running"); "stopped" -> !r.str("status").startsWith("running"); else -> true } &&
                (search == null || listOf(displayName(r), r.str("name"), r.str("url"), r.str("project"), r.child("meta")?.str("note").orEmpty()).any { it.lowercase().contains(search) })
        }.map { it.third }
        return o("updated" to iso(snapshot.long("updatedAt")), "total" to rows.size, "unhealthy" to rows.count { !it.second }, "resources" to shown)
    }

    private suspend fun projectLogs(a: JsonObject, grant: Grant): JsonElement {
        val r = findProject(a.text("project") ?: throw IllegalArgumentException("Name the resource (UUID or name from list_projects)."))
        val containers = r.list("containers"); val wanted = a.text("container")
        val container = wanted?.let { w -> containers.firstOrNull { it.str("uuid") == w || it.str("name").equals(w, ignoreCase = true) }
            ?: throw IllegalArgumentException("Unknown container \"$w\". Containers: ${containers.joinToString { it.str("name") }}.") }
        val filter = a.text("filter")?.lowercase(); val lines = a.int("lines", 100, 1..150)
        val text = redactLogs(projects.logs(r.str("uuid"), container?.str("uuid").orEmpty()), secrets)
        db.audit(actor(grant), r.str("uuid"), "logs", "read")
        val matched = text.lines().filter { it.isNotBlank() && (filter == null || it.lowercase().contains(filter)) }
        return o("resource" to displayName(r), "container" to (container ?: containers.firstOrNull())?.str("name"), "status" to r.str("status"), "matchingLines" to matched.size,
            "logs" to matched.takeLast(lines).joinToString("\n") { it.take(1000) })
    }

    private suspend fun operations(a: JsonObject): JsonElement {
        val f = features ?: throw IllegalArgumentException("Operations are not available on this server.")
        val r = a.text("project")?.let { findProject(it) }; val names = names()
        return o("operations" to f.operations(r?.str("uuid")).take(a.int("limit", 30, 1..100)).map { op ->
                o("at" to iso(op.long("at")), "updated" to iso(op.long("updated")), "resource" to (names[op.str("uuid")] ?: op.str("uuid")), "action" to op.str("action"), "status" to op.str("status"), "detail" to op.str("detail"))
            },
            "deployments" to if (r?.str("type") == "application") runCatching { projects.history(r.str("uuid"))["history"] }.getOrNull() else null)
    }

    private suspend fun monitoring(): JsonElement {
        val f = features ?: throw IllegalArgumentException("Monitoring is not available on this server.")
        val m = f.monitoring(); val now = System.currentTimeMillis(); val names = names()
        val metrics = m.list("metrics"); val day = metrics.filter { it.long("at") >= now - DAY }
        fun stats(list: List<JsonObject>) = o("cpu" to o("avg" to round1(list.map { it.num("cpu") }.average()), "max" to round1(list.maxOf { it.num("cpu") })),
            "memory" to o("avg" to round1(list.map { it.num("memory") }.average()), "max" to round1(list.maxOf { it.num("memory") })),
            "disk" to o("avg" to round1(list.map { it.num("disk") }.average()), "max" to round1(list.maxOf { it.num("disk") })))
        val incidents = m.list("incidents")
        fun resource(uuid: String) = names[uuid] ?: uuid.removePrefix("host:").let { if (uuid.startsWith("host:")) "host $it" else it }
        return o("hostLatest" to metrics.lastOrNull()?.let { o("at" to iso(it.long("at")), "cpuPct" to round1(it.num("cpu")), "memoryPct" to round1(it.num("memory")), "diskPct" to round1(it.num("disk"))) },
            "host24h" to day.takeIf { it.isNotEmpty() }?.let(::stats), "host7dPeak" to metrics.takeIf { it.isNotEmpty() }?.let { stats(it) }?.let { s -> JsonObject(s.mapValues { (_, v) -> v.jsonObject["max"]!! }) },
            "openIncidents" to incidents.filter { it.long("resolved") == 0L }.map { o("since" to iso(it.long("at")), "resource" to resource(it.str("uuid")), "detail" to it.str("detail")) },
            "recentIncidents" to incidents.filter { it.long("resolved") != 0L }.take(10).map { o("at" to iso(it.long("at")), "resolved" to iso(it.long("resolved")), "resource" to resource(it.str("uuid")), "detail" to it.str("detail")) },
            "runtime24h" to m.list("health").filter { it.long("samples") > 0 }.map { o("resource" to resource(it.str("uuid")), "runtimePct" to pct(it.long("healthy").toDouble() / it.long("samples"))) }.sortedBy { it.num("runtimePct") },
            "errorLines24h" to m.list("errors").associate { resource(it.str("uuid")) to it.long("count") },
            "backups" to f.backups.list().let { b -> o("count" to b.size, "keepLast" to (f.db.setting("backup_keep") ?: "30").toLongOrNull(), "everyHours" to (f.db.setting("backup_hours") ?: "24").toLongOrNull(),
                "latest" to b.take(3).map { x -> o("at" to iso(x.long("at")), "bytes" to x.long("bytes"), "uploaded" to iso(x.long("uploaded")), "waitingForUploader" to (x.long("uploaded") == 0L).takeIf { it }) }) },
            "telegramAlerts" to (m["alerts"] == JsonPrimitive(true)), "appAlerts" to (m["appAlerts"] == JsonPrimitive(true)), "weeklyDigest" to (m["weeklyDigest"] == JsonPrimitive(true)),
            "websiteUptime24h" to m.list("uptime").map { u -> o("resource" to resource(u.str("uuid")), "url" to u.str("url"), "up" to (u["ok"] == JsonPrimitive(true)), "lastStatus" to u.long("status").takeIf { it > 0 }, "error" to u.str("error"),
                "successPct" to round1(u.num("successPct")), "medianMs" to (u["medianMs"] as? JsonPrimitive)?.longOrNull, "certificateDaysLeft" to (u["certDays"] as? JsonPrimitive)?.longOrNull) }.sortedBy { it.num("successPct") },
            "about" to "Runtime is the share of minute samples in which Coolify reported the resource running and healthy. Website uptime is each public URL fetched from the server every two minutes (status, speed, certificate expiry). Error lines are distinct log lines with error, exception or fatal, scanned every 15 minutes. Backups are encrypted snapshots of the panel's database that the host uploads to a GitHub release.")
    }
}

fun rpcError(id: JsonElement?, code: Int, message: String) = obj("jsonrpc" to "2.0", "id" to (id ?: JsonNull), "error" to obj("code" to code, "message" to message))

/** POST /mcp: one JSON-RPC message per request, answered with JSON. No sessions and no server-sent stream (GET and DELETE answer 405). */
fun Route.mcpRoutes(mcp: Mcp, oauth: OAuth) {
    suspend fun ApplicationCall.challenge(invalid: Boolean) {
        val params = listOfNotNull("resource_metadata=\"${oauth.origin}/.well-known/oauth-protected-resource/mcp\"", "scope=\"${OAuth.scopes.keys.joinToString(" ")}\"",
            if (invalid) "error=\"invalid_token\", error_description=\"The access token is invalid or expired.\"" else null)
        response.header(HttpHeaders.WWWAuthenticate, "Bearer " + params.joinToString(", "))
        respondText(obj("error" to if (invalid) "invalid_token" else "unauthorized").toString(), ContentType.Application.Json, HttpStatusCode.Unauthorized)
    }
    fun ApplicationCall.bearer(): String? = request.headers[HttpHeaders.Authorization]?.takeIf { it.startsWith("Bearer ", ignoreCase = true) }?.substring(7)?.trim()

    post("/mcp") {
        val token = call.bearer()
        val grant = token?.let { oauth.bearer(it) } ?: return@post call.challenge(token != null)
        val version = call.request.headers["MCP-Protocol-Version"]
        if (version != null && version !in Mcp.versions) return@post call.respondText(rpcError(null, -32600, "Unsupported MCP-Protocol-Version $version.").toString(), ContentType.Application.Json, HttpStatusCode.BadRequest)
        val bytes = call.receiveChannel().readRemaining(1_048_577).readByteArray()
        if (bytes.size > 1_048_576) return@post call.respondText(rpcError(null, -32600, "Request is too large.").toString(), ContentType.Application.Json, HttpStatusCode.PayloadTooLarge)
        val message = try { Json.parseToJsonElement(bytes.decodeToString()) } catch (_: Exception) {
            return@post call.respondText(rpcError(null, -32700, "Parse error.").toString(), ContentType.Application.Json, HttpStatusCode.BadRequest)
        }
        if (message !is JsonObject) return@post call.respondText(rpcError(null, -32600, "Send one JSON-RPC message per request.").toString(), ContentType.Application.Json, HttpStatusCode.BadRequest)
        // Notifications and responses to us need no answer.
        if (message["method"] == null || message["id"] == null) return@post call.respond(HttpStatusCode.Accepted)
        call.respondText(mcp.handle(message, grant).toString(), ContentType.Application.Json)
    }
    get("/mcp") {
        val token = call.bearer()
        if (token?.let { oauth.bearer(it) } == null) return@get call.challenge(token != null)
        call.response.header(HttpHeaders.Allow, "POST")
        call.respondText("This server answers POST requests only.", status = HttpStatusCode.MethodNotAllowed)
    }
    delete("/mcp") {
        call.response.header(HttpHeaders.Allow, "POST")
        call.respondText("This server keeps no sessions.", status = HttpStatusCode.MethodNotAllowed)
    }
}
