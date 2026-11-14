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
class McpTool(val name: String, val title: String, val scope: String, val description: String, val schema: JsonObject, val readOnly: Boolean = true, val run: suspend (JsonObject, Grant) -> JsonElement)
class McpPrompt(val name: String, val title: String, val scope: String, val description: String, val arguments: List<Triple<String, String, Boolean>>, val text: (JsonObject) -> String)

private const val DAY = 86_400_000L
private val failure = Regex("(_failed|_timed_out)$|^\\\$exception$")
/** Fewer people than this behind a rate and it says little; the panel uses the same bar. */
private const val MIN_PEOPLE = 20

private fun iso(ms: Long): String? = if (ms <= 0) null else Instant.ofEpochMilli(ms).truncatedTo(ChronoUnit.SECONDS).toString()
private fun utcDay(ms: Long) = Instant.ofEpochMilli(ms).atOffset(ZoneOffset.UTC).toLocalDate().toString()
private fun today() = LocalDate.now(ZoneOffset.UTC)
private fun money(x: Double) = (x * 100).roundToLong() / 100.0
private fun round1(x: Double) = (x * 10).roundToLong() / 10.0
private fun pct(rate: Double?) = rate?.let { (it * 10000).roundToLong() / 100.0 }
private fun split(v: String) = v.split(',').map { it.trim() }.filter { it.isNotEmpty() }
private fun JsonObject.num(key: String): Double = (this[key] as? JsonPrimitive)?.doubleOrNull ?: 0.0
private fun JsonObject.child(key: String) = this[key] as? JsonObject
private fun JsonObject.list(key: String) = (this[key] as? JsonArray).orEmpty().mapNotNull { it as? JsonObject }
private fun JsonObject.text(key: String): String? = (this[key] as? JsonPrimitive)?.contentOrNull?.trim()?.takeIf { it.isNotEmpty() && it != "null" }
private fun JsonObject.int(key: String, default: Int, range: IntRange): Int {
    val p = this[key] as? JsonPrimitive
    return (p?.intOrNull ?: p?.doubleOrNull?.toInt() ?: p?.contentOrNull?.toIntOrNull() ?: default).coerceIn(range)
}
private fun JsonObject.flag(key: String, default: Boolean) = (this[key] as? JsonPrimitive)?.let { it.booleanOrNull ?: it.contentOrNull?.toBooleanStrictOrNull() } ?: default
private fun JsonObject.texts(key: String): List<String> = when (val v = this[key]) {
    is JsonArray -> v.mapNotNull { (it as? JsonPrimitive)?.contentOrNull }
    is JsonPrimitive -> v.contentOrNull?.split(',').orEmpty()
    else -> emptyList()
}.map { it.trim() }.filter { it.isNotEmpty() }
/** An object without its null and empty values: tool results go to a model, every key costs tokens. */
private fun o(vararg pairs: Pair<String, Any?>): JsonObject = obj(*pairs.filter { (_, v) -> v != null && v != "" && !(v is Collection<*> && v.isEmpty()) && !(v is Map<*, *> && v.isEmpty()) && v !is JsonNull }
    .map { (k, v) -> k to if (v is Map<*, *>) JsonObject(v.entries.associate { (mk, mv) -> mk.toString() to element(mv) }) else v }.toTypedArray())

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
private fun daysArg(default: Int, max: Int) = "days" to i("How many days back, counting today (UTC).", 1, max, default)
private val platformArg = "platform" to s("Only this platform.", AppLog.platformKeys)

/**
 * The Model Context Protocol server (Streamable HTTP, stateless JSON responses) behind `/mcp`: the panel's data as tools
 * for Claude. Each tool belongs to a scope the connection was granted, so members, like in the panel, only reach the app log.
 */
class Mcp(private val log: AppLog, private val db: Store, private val projects: ProjectControl, private val bot: BotControl, private val features: Features?,
          private val secrets: List<String>, private val screens: ChangeScreens? = null) {
    companion object {
        val versions = listOf("2025-11-25", "2025-06-18", "2025-03-26")
        private const val maxOutput = 200_000
        private val customerKinds = "trial (trial started), new (new paid subscription), conversion (trial converted to paid), renewal, purchase (one-time purchase), " +
            "cancel (auto-renew turned off), resume (auto-renew turned back on), billing (billing problem), expire (subscription ended), trial_end (trial ended unpaid), refund"
        const val instructions = "Smashy Control is the private dashboard of an indie studio's mobile and desktop apps and of the Coolify server its services run on. " +
            "Call list_apps first: it names the apps (every app argument takes a slug or name) and says when each data import last arrived; mention stale imports. " +
            "Changes are default-branch GitHub commits; releases come from App Store Connect, TestFlight, Google Play and Sparkle appcasts; revenue and customers from RevenueCat; " +
            "usage and failures from PostHog; crashes from Sentry. Days are UTC and money is USD. Failure and crash-free rates count people, not events, and mean little " +
            "until 20 people are behind them; a release is only called better or worse than the one before when the change is large and statistically clear. " +
            "Customer IDs are RevenueCat IDs; keep customer details private."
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
        McpTool("list_apps", "List apps", "apps", "The studio's apps with their slugs, platforms, repositories, store links and linked Sentry/PostHog projects, and when each data import (commits, releases, purchases, analytics, sentry, portraits) last arrived. Start here.",
            schema()) { _, _ -> listApps() },
        McpTool("get_changes", "Get changes", "apps", "What shipped: default-branch GitHub commits per app, typed (feature, fix, aso, design, performance, localization, monetization, marketing, tooling, tests, docs, version, refactor, revert) and tagged by platform, with author, AI co-authors, whether someone marked it checked, and attached screenshots. Details include the commit body with its 'How to test' guide.",
            schema(appOptional, daysArg(7, 90), "type" to s("Only this change type, e.g. feature or fix."), platformArg, "search" to s("Only changes whose title or body contains this text."),
                "include_minor" to b("Include minor types (tooling, tests, docs, version, refactor).", true), "include_details" to b("Include each commit body (up to 2000 characters).", false),
                "limit" to i("Most changes to return, newest first.", 1, 500, 100))) { a, _ -> changes(a) },
        McpTool("get_releases", "Get store releases", "apps", "App Store, TestFlight, Google Play and direct-download (Sparkle) releases: the current release per store and track, and every status change in the window (submitted, in review, ready for sale, rolled out, ...), with release notes.",
            schema(appOptional, daysArg(30, 365), platformArg, "store" to s("Only this store.", AppLog.stores))) { a, _ -> releases(a) },
        McpTool("get_revenue", "Get revenue", "apps", "Daily RevenueCat figures summed over the period and per day, week or month, next to the period before: revenue, paid transactions, new paid subscriptions, trials, refunds, expired subscriptions and estimated cancellations (auto-renew turned off). Per app when no app is given.",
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
        McpTool("mark_change", "Mark a change checked", "apps", "Mark a change from get_changes as checked (tested), or clear the mark. This is the only thing these tools change.",
            schema("change_id" to i("The change's id from get_changes.", 1, Int.MAX_VALUE), "marked" to b("true to mark it checked, false to clear the mark.", true), required = listOf("change_id")), readOnly = false) { a, _ -> markChange(a) },
        McpTool("list_customers", "List customers", "customers", "One app's RevenueCat customers (everyone who started a trial, subscribed or bought) with a summary: paying customers, revenue, subscribers, who used the app this week, who came from ads, who hit errors. Each row: status, total spent, current plan and renewal, country, platform, app version, device, first and last seen, PostHog sessions and active days, Sentry issues and attribution (Apple Search Ads campaign, ad group, keyword).",
            schema(appRequired, "filter" to s("Which customers.", listOf("all", "paying", "subscribers", "trials", "lapsed", "billing_issues", "one_time")), "sort" to s("Order; default spent.", listOf("spent", "recent", "newest", "errors")),
                "search" to s("Only customers whose RevenueCat ID contains this."), "limit" to i("Most customers to return.", 1, 200, 30), required = listOf("app"))) { a, _ -> listCustomers(a) },
        McpTool("get_customer", "Get customer portrait", "customers", "Everything known about one customer: RevenueCat details (subscriptions, purchases, entitlements, attributes and attribution, aliases), their RevenueCat history (trials, payments, renewals, cancellations), PostHog activity over 180 days (sessions, versions, device, events per day, most frequent events, latest events with screens and properties) and the Sentry issues they hit, with links to RevenueCat and Sentry.",
            schema(appRequired, "customer" to s("RevenueCat customer ID."), "recent_events" to i("How many of their latest PostHog events to include.", 0, 400, 80), required = listOf("app", "customer"))) { a, _ -> customer(a) },
        McpTool("list_projects", "List server projects", "infra", "Every Coolify resource (applications, services, databases): status, domain, project and environment, the owner's display name and notes, containers, runtime share over 24 hours, error lines seen in its logs, and open incidents.",
            schema("status" to s("Only these resources.", listOf("all", "problems", "running", "stopped")), "search" to s("Only resources whose name, domain, project or notes contain this."), "refresh" to b("Read Coolify again instead of the 10-second cache.", false))) { a, _ -> listProjects(a) },
        McpTool("get_project_logs", "Get project logs", "infra", "The latest container log lines of a Coolify resource (up to 150), with credentials redacted. Each read is recorded in the panel's audit trail.",
            schema("project" to s("Resource UUID or name from list_projects."), "container" to s("For services with several containers: the container name or UUID."), "filter" to s("Only lines containing this text (case-insensitive)."),
                "lines" to i("How many of the latest lines.", 1, 150, 100), required = listOf("project"))) { a, g -> projectLogs(a, g) },
        McpTool("get_operations", "Get operations", "infra", "Recent lifecycle operations (start, stop, restart, deploy, rollback, automatic panel deployments) with their reconciled result, and for one application its Coolify deployment history.",
            schema("project" to s("Only this resource (UUID or name)."), "limit" to i("Most operations to return.", 1, 100, 30))) { a, _ -> operations(a) },
        McpTool("get_monitoring", "Get monitoring", "infra", "Host CPU, memory and disk (latest, 24-hour average and peak, 7-day peak), open and recent incidents, each resource's runtime share over 24 hours, error lines seen in logs, and whether Telegram alerts are on.",
            schema()) { _, _ -> monitoring() },
        McpTool("get_bot_overview", "Get table tennis bot overview", "infra", "The Table Tennis Bot's statistics and seven-day usage, pending profile claims, feedback waiting for a reply, verified player links and readiness.",
            schema()) { _, _ -> bot.overview() },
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

    fun visible(grant: Grant) = tools.filter { it.scope in grant.scopes }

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
                        "annotations" to obj("title" to t.title, "readOnlyHint" to t.readOnly, "destructiveHint" to false, "idempotentHint" to true, "openWorldHint" to false))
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
        val limits = linkedMapOf("commits" to 30, "releases" to 45, "purchases" to 180, "analytics" to 180, "sentry" to 180, "portraits" to 180)
        return o("today" to today().toString(),
            "apps" to apps().map { a ->
                o("slug" to a.str("slug"), "name" to a.str("name"), "devices" to a["platforms"], "platforms" to a["platformKeys"], "repos" to a["repos"], "website" to a.str("website"),
                    "appStore" to a.str("appStore"), "googlePlay" to a.str("playStore"), "appcast" to a.str("appcast"), "sentryProjects" to a["sentryProjects"],
                    "posthog" to (a.long("posthogProject") > 0), "changes" to a.long("total"), "lastChange" to iso(a.long("lastAt")))
            },
            "imports" to limits.map { (k, minutes) -> val at = times.long(k); o("source" to k, "lastArrived" to iso(at), "stale" to (now - at > minutes * 60_000L)) })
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
                    "screenshots" to (c["screens"] as? JsonArray)?.size, "details" to if (details) c.str("details").take(2000) else null)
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
        val end = today(); val from = end.minusDays(days - 1L); val previousFrom = from.minusDays(days.toLong()); val previousTo = from.minusDays(1)
        val rows = log.purchases(app?.long("id")); val names = slugs()
        fun between(first: LocalDate, last: LocalDate) = rows.filter { it.str("day") >= first.toString() && it.str("day") <= last.toString() }
        val current = between(from, end); val previous = between(previousFrom, previousTo)
        fun totals(list: List<JsonObject>): JsonObject {
            val cancellations = list.mapNotNull { (it["cancellations"] as? JsonPrimitive)?.longOrNull }
            return o("revenue" to money(list.sumOf { it.num("revenue") }), "transactions" to list.sumOf { it.long("transactions") }, "newSubscriptions" to list.sumOf { it.long("subscriptions") },
                "trials" to list.sumOf { it.long("trials") }, "refunds" to list.sumOf { it.long("refunds") }, "expired" to list.sumOf { it.long("expired") },
                "cancellations" to cancellations.takeIf { it.isNotEmpty() }?.sum(), "unsettledDays" to list.count { it.long("incomplete") == 1L }.takeIf { it > 0 })
        }
        fun bucket(day: String) = when (group) { "week" -> LocalDate.parse(day).with(DayOfWeek.MONDAY).toString(); "month" -> day.take(7); else -> day }
        return o("from" to from.toString(), "to" to end.toString(), "currency" to current.map { it.str("currency") }.distinct().joinToString().ifEmpty { "USD" },
            "total" to totals(current), "previousPeriod" to JsonObject(mapOf("from" to JsonPrimitive(previousFrom.toString()), "to" to JsonPrimitive(previousTo.toString())) + totals(previous)),
            "byApp" to if (app != null) null else current.groupBy { it.long("appId") }.map { (id, list) ->
                JsonObject(mapOf("app" to JsonPrimitive(names[id] ?: "?")) + totals(list) + ("previousRevenue" to JsonPrimitive(money(previous.filter { it.long("appId") == id }.sumOf { it.num("revenue") }))))
            }.sortedByDescending { it.num("revenue") },
            "series" to if (group == "none") null else current.groupBy { bucket(it.str("day")) }.toSortedMap().map { (k, list) -> JsonObject(mapOf((if (group == "day") "day" else "${group}Of") to JsonPrimitive(k)) + totals(list)) },
            "about" to "RevenueCat chart figures across stores. Cancellations are estimated from RevenueCat's daily set-to-cancel snapshot plus that day's expirations, so early days may lack them; unsettled days can still change.")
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

    // ---- Release health: the panel's rules (web/src/lib/health.ts) ----

    private class Totals(val users: Long, val weekUsers: Long, val events: Map<String, LongArray>)
    private class Share(val failed: Long, val of: Long) { val rate get() = if (of > 0) minOf(1.0, failed.toDouble() / of) else 0.0 }
    private fun combine(rows: List<JsonObject>): Totals {
        val events = mutableMapOf<String, LongArray>()
        for (r in rows) for ((name, pair) in r.child("events").orEmpty()) {
            val n = (pair as? JsonArray)?.mapNotNull { (it as? JsonPrimitive)?.longOrNull } ?: continue
            if (n.size == 2) events.getOrPut(name) { LongArray(2) }.let { it[0] += n[0]; it[1] += n[1] }
        }
        return Totals(rows.sumOf { it.long("users") }, rows.sumOf { it.long("weekUsers") }, events)
    }
    /** export_failed counts attempts in export_started; `$exception` has no attempt event. */
    private fun attemptOf(event: String) = event.replace(Regex("(_failed|_timed_out)$"), "_started").takeIf { it != event }
    private fun hasAttempts(event: String, vararg totals: Totals?) = attemptOf(event)?.let { attempt -> totals.any { it?.events?.containsKey(attempt) == true } } ?: false
    private fun share(t: Totals, event: String, attempts: Boolean) = Share(t.events[event]?.get(1) ?: 0, if (attempts) t.events[attemptOf(event)]?.get(1) ?: 0 else t.users)
    /** Better or worse only when the change is large (three points and half again, or down by 40%) and a two-proportion z-test reaches 2, with three people affected. */
    private fun verdict(now: Share, before: Share?): String? {
        if (before == null || maxOf(now.failed, before.failed) < 3) return null
        val pooled = (now.failed + before.failed).toDouble() / (now.of + before.of)
        val error = sqrt(pooled * (1 - pooled) * (1.0 / now.of + 1.0 / before.of)); val diff = now.rate - before.rate
        if (error == 0.0 || error.isNaN() || abs(diff / error) < 2) return null
        return if (diff >= 0.03 && now.rate >= before.rate * 1.5) "worse" else if (-diff >= 0.03 && now.rate <= before.rate * 0.6) "better" else null
    }
    private fun plainVersion(v: String) = Regex("\\(([\\d.]+)\\)\\s*$").find(v)?.groupValues?.get(1) ?: v.trim()
    private val newestFirst = Comparator<String> { x, y ->
        val a = x.split(Regex("\\D+")).filter { it.isNotEmpty() }.map { it.toLongOrNull() ?: 0 }; val b = y.split(Regex("\\D+")).filter { it.isNotEmpty() }.map { it.toLongOrNull() ?: 0 }
        (0 until maxOf(a.size, b.size)).map { (b.getOrElse(it) { 0 }).compareTo(a.getOrElse(it) { 0 }) }.firstOrNull { it != 0 } ?: 0
    }
    private fun older(version: String, than: String) = newestFirst.compare(version, than) > 0

    private class CrashTotals(val users: Long, val rate: Double?, val newIssues: Long, val url: String)
    private fun crashTotals(rows: List<JsonObject>): CrashTotals {
        val rated = rows.filter { (it["crashFreeUsers"] as? JsonPrimitive)?.doubleOrNull != null && it.long("users") > 0 }; val weight = rated.sumOf { it.long("users") }
        return CrashTotals(rows.sumOf { it.long("users") }, if (weight > 0) rated.sumOf { it.num("crashFreeUsers") * it.long("users") } / weight else null,
            rows.sumOf { it.long("newIssues") }, rows.maxByOrNull { it.long("users") }?.str("url").orEmpty())
    }
    private fun crashLine(rows: List<JsonObject>, v: String): JsonObject? {
        val current = rows.filter { plainVersion(it.str("version")) == v }
        if (current.isEmpty()) return null
        val now = crashTotals(current)
        val previous = rows.map { plainVersion(it.str("version")) }.filter { older(it, v) }.distinct().sortedWith(newestFirst)
            .map { version -> version to crashTotals(rows.filter { plainVersion(it.str("version")) == version }) }.firstOrNull { (_, t) -> t.users >= MIN_PEOPLE && t.rate != null }
        val rate = if (now.users >= MIN_PEOPLE) now.rate else null
        fun crashed(t: CrashTotals) = Share(Math.round(t.users * (1 - (t.rate ?: 1.0))), t.users)
        return o("people" to now.users, "crashFreeUsersPct" to pct(rate), "tooFewPeople" to (now.users < MIN_PEOPLE).takeIf { it },
            "previous" to if (rate != null && previous != null) o("version" to previous.first, "crashFreeUsersPct" to pct(previous.second.rate), "people" to previous.second.users) else null,
            "verdict" to if (rate != null && previous != null) verdict(crashed(now), crashed(previous.second)) else null, "newIssues" to now.newIssues, "url" to now.url)
    }

    private fun issueBrief(i: JsonObject, app: String?) = o("app" to app, "id" to i.str("shortId").ifEmpty { i.str("id") }, "title" to i.str("title"), "culprit" to i.str("culprit"), "level" to i.str("level"),
        "unhandled" to (i.long("unhandled") == 1L).takeIf { it }, "status" to listOf(i.str("status"), i.str("substatus")).filter { it.isNotEmpty() }.joinToString("/"), "platform" to i.str("platform"),
        "version" to i.str("version"), "firstSeen" to iso(i.long("firstSeen")), "lastSeen" to iso(i.long("lastSeen")), "people" to i.long("users"), "events" to i.long("events"), "url" to i.str("url"))

    private fun health(versions: List<JsonObject>, crash: List<JsonObject>, issues: List<JsonObject>, platform: String, version: String): JsonObject? {
        val v = plainVersion(version)
        val mine = versions.filter { it.str("platform") == platform }; val current = mine.filter { it.str("version") == v }
        val crashes = crashLine(crash.filter { it.str("platform") == platform }, v)
        if (v.isEmpty() || (current.isEmpty() && crashes == null)) return null
        val now = combine(current); val all = combine(mine.filter { it.str("version") == "" })
        val previous = mine.map { it.str("version") }.filter { it.isNotEmpty() && older(it, v) }.distinct().sortedWith(newestFirst)
            .firstOrNull { p -> combine(mine.filter { it.str("version") == p }).users >= MIN_PEOPLE }
        val before = previous?.let { p -> combine(mine.filter { it.str("version") == p }) }
        val lines = (now.events.keys + before?.events?.keys.orEmpty()).filter { failure.containsMatchIn(it) }.mapNotNull { event ->
            val attempts = hasAttempts(event, now, before); val s = share(now, event, attempts)
            if (s.of < MIN_PEOPLE) return@mapNotNull null
            val was = before?.let { share(it, event, attempts) }?.takeIf { it.of >= MIN_PEOPLE }
            if (s.failed == 0L && (was?.failed ?: 0L) == 0L) return@mapNotNull null
            val attempt = attemptOf(event)
            o("event" to event, "outOf" to if (attempts) "people who sent $attempt" else "people on the version", "people" to s.failed, "of" to s.of, "ratePct" to pct(s.rate),
                "events" to (now.events[event]?.get(0) ?: 0L), "attempts" to if (attempts) now.events[attempt]?.get(0) else null,
                "previous" to was?.let { o("people" to it.failed, "of" to it.of, "ratePct" to pct(it.rate)) }, "verdict" to verdict(s, was))
        }.sortedWith(compareByDescending<JsonObject> { it.str("verdict") == "worse" }.thenByDescending { it.num("ratePct") })
        return o("platform" to platform, "version" to v, "firstSeen" to iso(current.minOfOrNull { it.long("firstSeen") } ?: 0), "lastSeen" to iso(current.maxOfOrNull { it.long("lastSeen") } ?: 0),
            "people" to if (current.isNotEmpty()) now.users else null, "peopleThisWeek" to if (current.isNotEmpty()) now.weekUsers else null,
            "shareOfPlatformThisWeekPct" to if (current.isNotEmpty() && all.weekUsers > 0) pct(minOf(1.0, now.weekUsers.toDouble() / all.weekUsers)) else null,
            "tooFewPeople" to (current.isNotEmpty() && now.users < MIN_PEOPLE).takeIf { it }, "previousVersion" to previous, "failures" to lines, "crashes" to crashes,
            "newIssues" to issues.filter { it.str("platform") == platform && plainVersion(it.str("version")) == v }.sortedByDescending { it.long("users") }.take(5).map { issueBrief(it, null) })
    }

    private fun releaseHealth(a: JsonObject): JsonElement {
        val app = requireApp(a); val id = app.long("id"); val platform = platform(a); val version = a.text("version"); val count = a.int("versions", 3, 1..10)
        val versions = log.versionStats(id); val crash = log.crashFree(id); val issues = log.issues(id, System.currentTimeMillis() - 120 * DAY)
        val platforms = (platform?.let(::listOf) ?: (versions.map { it.str("platform") } + crash.map { it.str("platform") }).distinct()).sortedBy(AppLog.platformKeys::indexOf)
        val releases = platforms.flatMap { p ->
            val candidates = version?.let { listOf(plainVersion(it)) }
                ?: (versions.filter { it.str("platform") == p && it.str("version").isNotEmpty() }.map { it.str("version") } + crash.filter { it.str("platform") == p }.map { plainVersion(it.str("version")) })
                    .distinct().sortedWith(newestFirst).take(count)
            candidates.mapNotNull { health(versions, crash, issues, p, it) }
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
        return o("since" to utcDay(since), "total" to list.size, "issues" to list.take(limit).map { issueBrief(it, names[it.long("appId")]) })
    }

    private class DayFailures { var people = 0L; var events = 0L; val by = mutableMapOf<String, Long>() }
    /** Unusual days, as the app log finds them: at least 5 people, 2.5 times the 14-day median and twice the usual share of active people, after a week of history. */
    private fun unusualDays(rows: List<JsonObject>, from: String): List<JsonObject> {
        val active = mutableMapOf<String, Long>(); val failures = mutableMapOf<String, MutableMap<String, DayFailures>>()
        for (r in rows) {
            val event = r.str("event"); val people = r.long("users")
            if (event == "\$active") { active.merge(r.str("day"), people, Long::plus); continue }
            if (!failure.containsMatchIn(event)) continue
            val d = failures.getOrPut(event) { mutableMapOf() }.getOrPut(r.str("day")) { DayFailures() }
            d.people += people; d.events += r.long("count"); d.by.merge("${r.str("platform")} ${r.str("version")}".trim(), people, Long::plus)
        }
        val covered = active.keys.sorted(); val out = mutableListOf<JsonObject>()
        for ((event, days) in failures) for (day in covered) {
            if (day < from) continue
            val today = days[day] ?: continue
            if (today.people < 5) continue
            val start = LocalDate.parse(day).minusDays(14).toString(); val prior = covered.filter { it >= start && it < day }
            if (prior.size < 7) continue
            val series = prior.map { days[it]?.people ?: 0L }.sorted(); val usual = if (series.size % 2 == 1) series[series.size / 2].toDouble() else (series[series.size / 2 - 1] + series[series.size / 2]) / 2.0
            if (today.people < 2.5 * maxOf(usual, 1.0)) continue
            val act = active[day] ?: 0L; val priorActive = prior.sumOf { active[it] ?: 0L }
            val rate = if (act > 0) today.people.toDouble() / act else null; val usualRate = if (priorActive > 0) series.sum().toDouble() / priorActive else null
            if (rate != null && usualRate != null && usualRate > 0 && rate < 2 * usualRate) continue
            out += o("day" to day, "event" to event, "people" to today.people, "usualPeople" to Math.round(usual), "events" to today.events, "shareOfActivePct" to pct(rate), "usualSharePct" to pct(usualRate),
                "mostlyOn" to today.by.entries.sortedByDescending { it.value }.take(2).map { o("platformVersion" to it.key, "people" to it.value) })
        }
        return out.sortedWith(compareByDescending<JsonObject> { it.str("day") }.thenByDescending { it.long("people") })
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
            "unusualDays" to unusualDays(rows, from),
            "about" to "activePeople: people active that day. failurePeople: per failure event, the people it hit that day, summed over versions (one person on two versions counts twice). Shows the top five events per day.")
    }

    private fun markChange(a: JsonObject): JsonElement {
        val id = (a["change_id"] as? JsonPrimitive)?.let { it.longOrNull ?: it.contentOrNull?.toLongOrNull() } ?: throw IllegalArgumentException("Give the change_id from get_changes.")
        val c = log.edit(id, obj("marked" to a.flag("marked", true)))
        return o("id" to c.long("id"), "title" to c.str("title"), "marked" to (c["marked"] == JsonPrimitive(true)))
    }

    // ---- Customers ----

    private fun plan(c: JsonObject): JsonObject? {
        val subs = c.child("revenuecat")?.list("subscriptions").orEmpty()
        return subs.firstOrNull { (it["access"] as? JsonPrimitive)?.booleanOrNull == true } ?: subs.firstOrNull()
    }
    private fun attribution(c: JsonObject): JsonObject? {
        val a = c.child("revenuecat")?.child("attributes"); val p = c.child("posthog")?.child("properties")
        val media = a?.text("\$mediaSource")
        val source = media ?: when (p?.text("asa_attributed")) { "true" -> "Apple Search Ads"; "false" -> "Organic"; else -> null }
        val details = o("campaign" to (a?.text("\$campaign") ?: p?.text("asa_campaign_id")), "adGroup" to (a?.text("\$adGroup") ?: p?.text("asa_ad_group_id")),
            "keyword" to (a?.text("\$keyword") ?: p?.text("asa_keyword_id")), "country" to (a?.text("\$appleAdsCountryOrRegion") ?: p?.text("asa_country")),
            "install" to (a?.text("\$conversionType") ?: p?.text("asa_conversion_type")))
        if (source == null && details.isEmpty()) return null
        return JsonObject(mapOf("source" to JsonPrimitive(source ?: "Unknown"), "ads" to JsonPrimitive(source != null && !source.contains("organic", ignoreCase = true) && source != "Unknown")) + details)
    }
    private fun lastActive(c: JsonObject) = maxOf(c.child("posthog")?.long("lastSeen") ?: 0, c.child("revenuecat")?.long("lastSeen") ?: 0)
    private fun firstSeen(c: JsonObject) = listOfNotNull(c.child("posthog")?.long("firstSeen"), c.child("revenuecat")?.long("firstSeen")).filter { it > 0 }.minOrNull() ?: 0
    private fun paying(c: JsonObject) = c.num("spent") > 0 && c.str("status") != "expired"
    private fun state(c: JsonObject): String {
        val p = plan(c); val cancelled = p?.str("autoRenew") == "will_not_renew"
        return when (c.str("status")) {
            "trialing" -> if (cancelled) "trial cancelled" else "in trial"
            "active" -> if (cancelled) "cancelled, access until period end" else "subscriber"
            "in_grace_period", "in_billing_retry" -> "billing issue"
            "expired" -> if (c.num("spent") > 0) "lapsed" else "trial ended unpaid"
            else -> if (c.child("revenuecat")?.list("purchases")?.firstOrNull()?.str("status") == "refunded") "refunded" else "bought (one-time)"
        }
    }

    private fun listCustomers(a: JsonObject): JsonElement {
        val app = requireApp(a); val filter = a.text("filter")?.lowercase() ?: "all"; val sort = a.text("sort")?.lowercase() ?: "spent"
        val search = a.text("search")?.lowercase(); val limit = a.int("limit", 30, 1..200); val now = System.currentTimeMillis()
        val data = log.customers(app.long("id")); val all = data.list("customers")
        val errors = { c: JsonObject -> c.child("sentry")?.list("issues")?.size ?: 0 }
        val chosen = all.filter { c ->
            when (filter) {
                "paying" -> paying(c); "subscribers" -> c.str("status") == "active"; "trials" -> c.str("status") == "trialing"; "lapsed" -> c.str("status") == "expired"
                "billing_issues" -> c.str("status") in setOf("in_grace_period", "in_billing_retry"); "one_time" -> c.str("status") == "purchase"
                "all" -> true; else -> throw IllegalArgumentException("Filter is all, paying, subscribers, trials, lapsed, billing_issues or one_time.")
            } && (search == null || c.str("id").lowercase().contains(search))
        }.sortedWith(when (sort) {
            "recent" -> compareByDescending<JsonObject> { lastActive(it) }; "newest" -> compareByDescending<JsonObject> { firstSeen(it) }; "errors" -> compareByDescending<JsonObject> { errors(it) }.thenByDescending { it.num("spent") }
            else -> compareByDescending<JsonObject> { it.num("spent") }
        })
        return o("app" to app.str("slug"),
            "summary" to o("customers" to all.size, "paying" to all.count(::paying), "revenueUsd" to money(all.sumOf { it.num("spent") }), "subscribers" to all.count { it.str("status") == "active" },
                "inTrial" to all.count { it.str("status") == "trialing" }, "usedAppThisWeek" to all.count { lastActive(it) >= now - 7 * DAY }, "fromAds" to all.count { attribution(it)?.get("ads") == JsonPrimitive(true) },
                "hitErrors" to all.count { errors(it) > 0 }, "posthogLinked" to data.child("links")?.long("posthogMatched"), "sentryLinked" to data.child("links")?.long("sentryMatched")),
            "matching" to chosen.size,
            "customers" to chosen.take(limit).map { c ->
                val rc = c.child("revenuecat"); val ph = c.child("posthog"); val p = plan(c)
                val activeDays = ph?.list("daily")?.size
                o("id" to c.str("id"), "state" to state(c), "spentUsd" to money(c.num("spent")), "plan" to p?.let { o("product" to it.str("product"), "period" to it.str("period"), "store" to it.str("store"),
                    "autoRenew" to it.str("autoRenew"), "periodEnds" to iso(it.long("periodEndsAt").takeIf { e -> e > 0 } ?: it.long("endsAt"))) },
                    "country" to rc?.str("country"), "platform" to rc?.str("platform"), "appVersion" to (ph?.str("appVersion")?.ifEmpty { null } ?: rc?.str("appVersion")), "device" to ph?.str("device"),
                    "firstSeen" to iso(firstSeen(c)), "lastActive" to iso(lastActive(c)), "sessions" to ph?.long("sessions"), "activeDays" to (ph?.long("days") ?: activeDays?.toLong()),
                    "sentryIssues" to errors(c).takeIf { it > 0 }, "attribution" to attribution(c))
            })
    }

    private fun customer(a: JsonObject): JsonElement {
        val app = requireApp(a); val id = a.text("customer") ?: throw IllegalArgumentException("Give the RevenueCat customer ID.")
        val recent = a.int("recent_events", 80, 0..400)
        val data = log.customer(app.long("id"), id); val c = data.child("customer")!!; val links = data.child("links")
        val ph = c.child("posthog"); val rc = c.child("revenuecat"); val sentry = c.child("sentry")
        val project = links?.str("project").orEmpty()
        return o("app" to app.str("slug"), "id" to c.str("id"), "state" to state(c), "status" to c.str("status"), "spentUsd" to money(c.num("spent")), "updated" to iso(c.long("updated")),
            "attribution" to attribution(c),
            "revenuecat" to rc?.let { r ->
                o("firstSeen" to iso(r.long("firstSeen")), "lastSeen" to iso(r.long("lastSeen")), "country" to r.str("country"), "platform" to r.str("platform"), "platformVersion" to r.str("platformVersion"),
                    "appVersion" to r.str("appVersion"), "entitlements" to r["entitlements"], "experiment" to r["experiment"]?.takeIf { it !is JsonNull }, "aliases" to (r["aliases"] as? JsonArray)?.takeIf { it.isNotEmpty() },
                    "attributes" to r.child("attributes")?.takeIf { it.isNotEmpty() },
                    "subscriptions" to r.list("subscriptions").map { s ->
                        o("product" to s.str("product"), "period" to s.str("period"), "store" to s.str("store"), "status" to s.str("status"), "autoRenew" to s.str("autoRenew"), "access" to s["access"],
                            "started" to iso(s.long("startsAt")), "periodStarts" to iso(s.long("periodStartsAt")), "periodEnds" to iso(s.long("periodEndsAt")), "ends" to iso(s.long("endsAt")),
                            "usd" to money(s.num("usd")), "country" to s.str("country"), "offering" to s.str("offering"))
                    },
                    "purchases" to r.list("purchases").map { p -> o("product" to p.str("product"), "store" to p.str("store"), "at" to iso(p.long("at")), "usd" to money(p.num("usd")), "status" to p.str("status"), "country" to p.str("country")) })
            },
            "history" to data.list("events").map { e -> o("at" to iso(e.long("at")), "kind" to e.str("kind"), "product" to e.str("product"), "period" to e.str("period"), "store" to e.str("store"), "usd" to e.num("usd").takeIf { it != 0.0 }?.let(::money)) },
            "posthog" to ph?.let { p ->
                o("firstSeen" to iso(p.long("firstSeen")), "lastSeen" to iso(p.long("lastSeen")), "events" to p.long("events"), "activeDays" to p.long("days"), "sessions" to p.long("sessions"),
                    "versions" to p["versions"], "firstVersion" to p.str("firstVersion"), "appVersion" to p.str("appVersion"), "device" to p.str("device"), "os" to listOf(p.str("os"), p.str("osVersion")).filter { it.isNotEmpty() }.joinToString(" "),
                    "eventsPerDay" to (p["daily"] as? JsonArray)?.mapNotNull { (it as? JsonArray)?.takeIf { d -> d.size >= 3 }?.let { d -> "${d[0].jsonPrimitive.content}: ${d[1].jsonPrimitive.content} events, ${d[2].jsonPrimitive.content} sessions" } },
                    "topEvents" to (p["top"] as? JsonArray)?.mapNotNull { (it as? JsonArray)?.takeIf { t -> t.size >= 3 }?.let { t -> o("event" to t[0].jsonPrimitive.content, "count" to t[1].jsonPrimitive.longOrNull, "last" to iso(t[2].jsonPrimitive.longOrNull ?: 0L)) } },
                    "latestEvents" to (p["recent"] as? JsonArray)?.mapNotNull { it as? JsonArray }?.filter { it.size >= 5 }?.sortedByDescending { it[0].jsonPrimitive.longOrNull ?: 0L }?.take(recent)?.map { e ->
                        o("at" to iso(e[0].jsonPrimitive.longOrNull ?: 0L), "event" to e[1].jsonPrimitive.content, "session" to e[2].jsonPrimitive.contentOrNull?.take(12), "version" to e[3].jsonPrimitive.contentOrNull,
                            "screen" to e[4].jsonPrimitive.contentOrNull, "properties" to (e.getOrNull(5) as? JsonObject)?.takeIf { it.isNotEmpty() })
                    },
                    "personProperties" to p.child("properties")?.takeIf { it.isNotEmpty() })
            },
            "sentryIssues" to sentry?.list("issues")?.map { i ->
                o("id" to i.str("shortId").ifEmpty { i.str("id") }, "title" to i.str("title"), "level" to i.str("level"), "unhandled" to (i["unhandled"] == JsonPrimitive(true)).takeIf { it }, "platform" to i.str("platform"),
                    "events" to i.long("events"), "firstSeen" to iso(i.long("firstSeen")), "lastSeen" to iso(i.long("lastSeen")), "versions" to i["versions"],
                    "url" to if (i.str("id").matches(Regex("[0-9]{1,20}"))) "https://nineva-studios.sentry.io/issues/${i.str("id")}/" else null)
            },
            "links" to o("revenuecat" to if (project.isNotEmpty()) "https://app.revenuecat.com/projects/${project.encodeURLPathPart()}/customers/${c.str("id").encodeURLPathPart()}" else null))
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
        val open = monitoring?.list("incidents")?.filter { it.long("resolved") == 0L }?.associateBy { it.str("uuid") }.orEmpty()
        val rows = snapshot.list("resources").map { r ->
            val uuid = r.str("uuid"); val st = r.str("status"); val healthy = st.startsWith("running") && !st.contains("unhealthy"); val meta = r.child("meta"); val h = health[uuid]
            Triple(r, healthy, o("uuid" to uuid, "name" to displayName(r), "coolifyName" to r.str("name").takeIf { it != displayName(r) }, "type" to r.str("type"), "status" to st, "healthy" to healthy,
                "project" to r.str("project"), "environment" to r.str("environment"), "url" to r.str("url"), "description" to r.str("description"), "notes" to meta?.str("note"),
                "pinned" to (meta?.long("favorite") == 1L).takeIf { it }, "isThisPanel" to (r["canControl"] == JsonPrimitive(false)).takeIf { it },
                "runtime24hPct" to h?.takeIf { it.long("samples") > 0 }?.let { pct(it.long("healthy").toDouble() / it.long("samples")) }, "errorLines24h" to errors[uuid],
                "openIncident" to open[uuid]?.let { o("since" to iso(it.long("at")), "detail" to it.str("detail")) },
                "containers" to r.list("containers").takeIf { it.size > 1 || r.str("type") == "service" }?.map { c -> o("name" to c.str("name"), "uuid" to c.str("uuid"), "status" to c.str("status")) },
                "dashboard" to r.str("dashboard")))
        }
        val shown = rows.filter { (r, healthy, row) ->
            when (status) { "problems" -> !healthy || row["openIncident"] != null; "running" -> r.str("status").startsWith("running"); "stopped" -> !r.str("status").startsWith("running"); else -> true } &&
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
            "telegramAlerts" to (m["alerts"] == JsonPrimitive(true)),
            "about" to "Runtime is the share of minute samples in which Coolify reported the resource running and healthy; it is not external uptime. Error lines are distinct log lines with error, exception or fatal, scanned every 15 minutes.")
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
