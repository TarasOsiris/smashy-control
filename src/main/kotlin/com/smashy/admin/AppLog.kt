package com.smashy.admin

import io.ktor.http.*
import io.ktor.server.application.*
import io.ktor.server.response.*
import io.ktor.server.routing.*
import kotlinx.serialization.json.*

/**
 * The full log of each app: every change (imported from GitHub commits) and which ones are marked, every App Store,
 * TestFlight, Google Play and direct-download (Sparkle appcast) release with its status history, daily RevenueCat
 * figures and each customer's purchases, renewals, cancellations and expiries, and PostHog usage of every app version
 * (how many people run it and how often its actions fail, per version and per day), and Sentry crash-free rates per release
 * and the issues people hit, and a portrait of every RevenueCat customer (RevenueCat details, PostHog activity and Sentry errors,
 * linked by RevenueCat ID).
 * Changes and releases are tagged by platform (iOS, Mac, Android, ...). Store, GitHub and PostHog data are
 * collected by the host timer and handed to the panel through its CLI; no store or analytics credentials enter the panel.
 */
class AppLog(private val db: Store, seedApps: Boolean = false) {
    companion object {
        /** The most customers one app can have; the host import (PORTRAIT_LIMIT in maintenance.py) stops at the same number. */
        private const val PORTRAIT_LIMIT = 20_000
        /** The customers an app's lists read: biggest spenders first, as many as an import accepts (the Customers tab and the overview count the same ones). */
        private const val CUSTOMER_ORDER = "ORDER BY spent DESC, customer LIMIT $PORTRAIT_LIMIT"
        /**
         * Customers in brief: paying, renewing, in a trial, and at risk with the monthly revenue at stake (USD, cents),
         * by why (a failing payment the store retries, renewal turned off, a cancelled trial), biggest first.
         */
        fun customerBrief(all: List<JsonObject>): JsonObject {
            val risks = all.mapNotNull(Portrait::risk)
            val reasons = risks.groupBy { it.first }.map { (why, list) -> obj("reason" to why, "customers" to list.size, "monthly" to money(list.sumOf { it.third })) }.sortedByDescending { it.long("customers") }
            return obj("customers" to all.size, "paying" to all.count(Portrait::paying), "subscribedNow" to all.count(Portrait::renewing),
                "inTrial" to all.count(Portrait::inTrial), "atRisk" to risks.size, "atRiskMonthly" to money(risks.sumOf { it.third }), "riskReasons" to reasons)
        }
        /** Device platforms an app can list, and the log platform each belongs to. */
        val devices = linkedMapOf("iPhone" to "ios", "iPad" to "ios", "Watch" to "ios", "Mac" to "mac", "Android" to "android", "Windows" to "windows", "Linux" to "linux", "Web" to "web")
        val platformKeys = listOf("ios", "mac", "android", "windows", "linux", "web")
        val stores = setOf("app_store", "testflight", "play", "direct")
        /** Customer events from RevenueCat: what happened to one subscriber or buyer. */
        val customerKinds = setOf("trial", "new", "conversion", "renewal", "purchase", "cancel", "trial_cancel", "resume", "billing", "expire", "trial_end", "refund", "family_share", "family_end")
        /** Where an active person came from, as the host classifies them. */
        /** The customer events that are money for a subscription, as an SQL condition. */
        private const val SUBSCRIPTION_PAYMENT = "kind IN ('new','conversion','renewal') AND usd>0 AND ownership!='family_shared'"
        private val audienceSources = setOf("ads", "organic", "unknown")
        /** The install cohort of an audience row: `installs`, then the parts of them that were activated or came back. */
        private val COHORT_COLUMNS = listOf("installs", "activated", "d1", "d7", "d30")
        /** The App Store states of a version that people can download (the web's LIVE). */
        val liveStatuses = setOf("READY_FOR_SALE", "READY_FOR_DISTRIBUTION")
        /** A release event that put a version in front of users, as an SQL condition on events `e` of releases `r` (web: `reachesUsers`). */
        private val LIVE_EVENT = "((r.store='app_store' AND e.status IN (${liveStatuses.joinToString(",") { "'$it'" }})) OR " +
            "(r.store='play' AND r.track='production' AND (e.status='completed' OR e.status LIKE 'inProgress%' OR e.status LIKE 'halted%')) OR (r.store='direct' AND e.status LIKE 'published%'))"
        /** Where each optional import (`Alerts.optionalImports`) keeps its data. */
        private val optionalTables = mapOf("ads" to listOf("app_ads", "app_ad_state"), "website" to listOf("app_website", "site_website"), "aso" to listOf("app_aso"))
        private val imports = listOf("commits", "releases", "purchases", "analytics", "sentry", "portraits", "reviews", "uptime", "ads", "website", "aso")
        /** RevenueCat subscription metrics per day: import field → column and type. */
        private val subscriptionColumns = linkedMapOf("mrr" to ("mrr" to "REAL"), "actives" to ("actives" to "INTEGER"), "activeTrials" to ("active_trials" to "INTEGER"),
            "trialConversions" to ("trial_conversions" to "INTEGER"), "completedTrials" to ("completed_trials" to "INTEGER"), "newCustomers" to ("new_customers" to "INTEGER"))
        /** RevenueCat customer states of portrayed customers; "purchase" is a one-time buyer without a subscription. */
        private val portraitStatuses = setOf("active", "trialing", "in_grace_period", "in_billing_retry", "expired", "purchase", "free", "paused")
        private val customerId = Regex("[A-Za-z0-9$:._@+-]{1,200}")
        private val linkKeys = setOf("posthog", "posthogMatched", "sentry", "sentryMatched", "discovered", "pending")
        private val sentryProject = Regex("[a-z0-9][a-z0-9_-]{0,49}")
        private val sentryLink = Regex("https://[a-z0-9-]+\\.sentry\\.io/[^\\s\"<>]{0,380}")
        private val issueLevels = setOf("fatal", "error", "warning", "info", "debug", "sample")
        /** Sentry projects of the seeded apps, by app slug. */
        private val sentrySeeds = mapOf("captions-bro" to "captions-bro,captions-bro-android", "screenshot-bro" to "screenshot-bro", "tennis-tracker" to "tennis-tracker-ios,tennis-tracker-android,big-tennis-tracker-ios,big-tennis-tracker-android",
            "table-tennis-tracker" to "tt-tracker-ios,tt-tracker-android", "checklist-routines" to "todo-ios,todo-android")
        /** App versions as PostHog reports them ("1.11", "0.1.18"); empty in daily rows means events without a version. */
        private val versionName = Regex("[A-Za-z0-9._()+ -]{0,60}")
        private val eventName = Regex("\\$?[A-Za-z0-9_.:-]{1,80}")
        /** A timing row, such as `transcription_completed.seconds:p50`: platform `all` holds the quantile of all platforms together. */
        private val timingName = Regex("[a-z0-9_]+\\.[a-z0-9_]+:p(50|90)")
        private val repo = Regex("[A-Za-z0-9_.-]{1,39}/[A-Za-z0-9_.-]{1,100}")
        private val sha = Regex("[a-f0-9]{40}")
        private val day = Regex("\\d{4}-\\d{2}-\\d{2}")
        private val releaseKey = Regex("[A-Za-z0-9:._,()% -]{1,200}")
        private val mentionsAndroid = Regex("\\bAndroid\\b", RegexOption.IGNORE_CASE)
        private val mentionsIos = Regex("\\b(iOS|iPadOS|iPhone|iPad|watchOS)\\b")
        private val mentionsMac = Regex("\\b(Mac|Macs|macOS|AppKit|Catalyst)\\b")

        private fun rx(pattern: String) = Regex(pattern, RegexOption.IGNORE_CASE)
        /** Change types in match order, each flagged minor when it is not product work (docs, tooling, ASO, ...). The first match wins; feature is the fallback. */
        private val changeTypes = listOf(
            Triple("revert", false, rx("^revert\\b")),
            Triple("release", true, rx("^(bump|release|prepare (the )?release)\\b|^version \\d")),
            Triple("tests", true, rx("^tests?(\\([^)]*\\))?!?:|^(add|adds|added|update|updates|fix|fixes|cover|extend|adapt)\\s+(the\\s+)?(unit\\s+|ui\\s+|e2e\\s+|snapshot\\s+|regression\\s+)?(tests?|e2e)\\b|\\b(e2e|unit tests?|ui tests?|test suite|flaky)\\b")),
            Triple("docs", true, rx("^docs?(\\([^)]*\\))?!?:|^(document|record|explain|note)\\b|\\b(readme|agents\\.md|claude\\.md|changelog|decision log)\\b")),
            Triple("tooling", true, rx("^(ci|chore|build|style)(\\([^)]*\\))?!?:|\\b(skills?|scripts?|workflows?|lint\\w*|tooling|mcp|appium|benchmarks?|perf tools|fastlane|review loop)\\b")),
            Triple("aso", true, rx("\\b(aso|keywords?|subtitles? field|product pages?|store listing|screenshot (seeds?|scenes?)|app store (copy|listing|screenshots)|metadata|search ads)\\b")),
            Triple("marketing", true, rx("^(website|site|marketing|landing)\\b|\\b(posters?|blog( post)?|carousel|threads|press kit|promo\\w*)\\b")),
            Triple("monetization", false, rx("\\b(paywall|subscriptions?|trials?|discount|\\d+% off|pricing|offers?|purchases?|revenuecat|premium|lifetime)\\b")),
            Triple("l10n", false, rx("\\b(translat\\w*|locali[sz]\\w*|rtl|languages?)\\b")),
            Triple("fix", false, rx("^(fix|fixes|fixed|stop|stops|prevent|don't|dont|avoid|handle|repair|restore|correct|resolve|guard|catch(?! up)|refuse|keep)\\b|\\b(bugs?|crash\\w*|anr|regression|broken|failing|fails?|stuck|lockup|freez\\w*|wrong)\\b")),
            Triple("perf", false, rx("\\b(perf\\w*|faster|speeds? up|smooth\\w*|lag\\w*|jank\\w*|memory|latency|caching|optimi[sz]\\w*)\\b")),
            Triple("ui", false, rx("^(draw|restyle|redesign|align|pad|tidy|polish|lay out|round|fade)\\b|\\b(design|layouts?|ui|ux|icons?|colou?rs?|themes?|animation\\w*|tooltips?|glass|typography|spacing)\\b")),
            Triple("refactor", false, rx("^(refactor|move|rename|extract|simplify|clean\\s?up|isolate|split|consolidate|unify)\\b")),
        )

        /** The kind of change a commit title describes: feature, fix, aso, ui, release, ... */
        fun typeOf(title: String): String = changeTypes.firstOrNull { it.third.containsMatchIn(title) }?.first ?: "feature"

        /** Minor changes (docs, tooling, tests, versions, store listing, marketing) collapse into groups in the log. */
        fun isMinor(type: String): Boolean = changeTypes.firstOrNull { it.first == type }?.second ?: false

        /** Log platforms covered by an app's device list. */
        fun keys(devices: List<String>): List<String> = devices.mapNotNull { this.devices[it] }.distinct().sortedBy(platformKeys::indexOf)

        /**
         * Which platforms a commit touches, from the changed-path hints the host computes (android, ios, mac, apple,
         * shared, other), the commit title and the repository name. Empty means general: not specific to a platform.
         */
        fun platformsFor(title: String, hints: List<String>, repoName: String, appKeys: List<String>): List<String> {
            val name = repoName.substringAfter('/').lowercase()
            val repoDefault = when { "android" in name -> "android"; Regex("(^|[^a-z])mac").containsMatchIn(name) -> "mac"; Regex("(^|[^a-z])win(dows)?([^a-z]|$)").containsMatchIn(name) -> "windows"; else -> null }
            val found = linkedSetOf<String>()
            if (repoDefault == "android") { if (hints.isEmpty() || hints.any { it != "other" }) found += "android" }
            else {
                if ("android" in hints || mentionsAndroid.containsMatchIn(title)) found += "android"
                if ("ios" in hints || mentionsIos.containsMatchIn(title)) found += "ios"
                if ("mac" in hints || mentionsMac.containsMatchIn(title)) found += "mac"
                if ("shared" in hints) { found += "ios"; found += "android" }
                if ("apple" in hints && "ios" !in found && "mac" !in found) found += repoDefault ?: if ("ios" in appKeys || appKeys.isEmpty()) "ios" else "mac"
                if (hints.isEmpty() && found.isEmpty() && repoDefault != null) found += repoDefault
            }
            val result = found.filter { appKeys.isEmpty() || it in appKeys }.sortedBy(platformKeys::indexOf)
            // An app on a single platform: anything that is not purely docs or website work is for that platform.
            return if (result.isEmpty() && appKeys.size == 1 && (hints.isEmpty() || hints.any { it != "other" })) appKeys else result
        }

        private val seeds = listOf(
            obj("name" to "Captions Bro", "platforms" to listOf("iPhone", "iPad", "Mac", "Android"), "repos" to listOf("TarasOsiris/caption-bro", "TarasOsiris/captions-bro-android"),
                "website" to "https://captionsbro.app/", "appStore" to "https://apps.apple.com/us/app/captions-bro-auto-subtitles/id6770987720", "playStore" to "https://play.google.com/store/apps/details?id=com.smashyapps.captionsbro",
                "ascId" to "6770987720", "playPackage" to "com.smashyapps.captionsbro"),
            obj("name" to "Screenshot Bro", "platforms" to listOf("iPhone", "iPad", "Mac"), "repos" to listOf("TarasOsiris/screenshot-mac"),
                "website" to "https://screenshotbro.app/", "appStore" to "https://apps.apple.com/us/app/screenshot-bro-mockup-maker/id6760177675", "playStore" to "",
                "ascId" to "6760177675", "playPackage" to "", "appcast" to "https://screenshotbro.app/appcast.xml"),
            obj("name" to "Tennis Tracker", "platforms" to listOf("iPhone", "iPad", "Android"), "repos" to listOf("TarasOsiris/Tennis-tacker"),
                "website" to "https://tennisapp.smashyapps.com/", "appStore" to "https://apps.apple.com/us/app/tennis-tracker-match-log/id6821315884", "playStore" to "https://play.google.com/store/apps/details?id=xyz.tleskiv.tennis",
                "ascId" to "6821315884", "playPackage" to "xyz.tleskiv.tennis"),
            obj("name" to "Table Tennis Tracker", "platforms" to listOf("iPhone", "iPad", "Android"), "repos" to listOf("TarasOsiris/tttracker"),
                "website" to "https://ttapp.smashyapps.com/", "appStore" to "https://apps.apple.com/us/app/table-tennis-training-tracker/id6758044383", "playStore" to "https://play.google.com/store/apps/details?id=xyz.tleskiv.tt",
                "ascId" to "6758044383", "playPackage" to "xyz.tleskiv.tt"),
            obj("name" to "Checklist Routines", "platforms" to listOf("iPhone", "iPad", "Android"), "repos" to listOf("TarasOsiris/checklist-routines"),
                "website" to "https://routines.smashyapps.com/", "appStore" to "https://apps.apple.com/us/app/my-checklist-routines/id6759321248", "playStore" to "https://play.google.com/store/apps/details?id=xyz.tleskiv.cc",
                "ascId" to "6759321248", "playPackage" to "xyz.tleskiv.cc"),
        )
    }

    init {
        db.execute("CREATE TABLE IF NOT EXISTS apps(id INTEGER PRIMARY KEY, slug TEXT NOT NULL UNIQUE, name TEXT NOT NULL, platforms TEXT NOT NULL DEFAULT '', repos TEXT NOT NULL DEFAULT '', website TEXT NOT NULL DEFAULT '', app_store TEXT NOT NULL DEFAULT '', play_store TEXT NOT NULL DEFAULT '', asc_id TEXT NOT NULL DEFAULT '', play_package TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL)")
        db.execute("CREATE TABLE IF NOT EXISTS app_changes(id INTEGER PRIMARY KEY, app_id INTEGER NOT NULL REFERENCES apps(id) ON DELETE CASCADE, day TEXT, at INTEGER NOT NULL, title TEXT NOT NULL, details TEXT NOT NULL DEFAULT '', platforms TEXT NOT NULL DEFAULT '', source TEXT NOT NULL, repo TEXT NOT NULL DEFAULT '', sha TEXT, url TEXT NOT NULL DEFAULT '', testing TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', tested_at INTEGER, hidden INTEGER NOT NULL DEFAULT 0, UNIQUE(app_id, sha))")
        db.execute("CREATE INDEX IF NOT EXISTS app_changes_by_app ON app_changes(app_id, at)")
        // Columns added after the first release of this table.
        val appColumns = db.rows("PRAGMA table_info(apps)").map { it.str("name") }
        if ("icon" !in appColumns) db.execute("ALTER TABLE apps ADD COLUMN icon TEXT NOT NULL DEFAULT ''")
        if ("icon_at" !in appColumns) db.execute("ALTER TABLE apps ADD COLUMN icon_at INTEGER NOT NULL DEFAULT 0")
        if ("appcast" !in appColumns) db.execute("ALTER TABLE apps ADD COLUMN appcast TEXT NOT NULL DEFAULT ''")
        if ("posthog_project" !in appColumns) db.execute("ALTER TABLE apps ADD COLUMN posthog_project INTEGER NOT NULL DEFAULT 0")
        if ("sentry" !in appColumns) db.execute("ALTER TABLE apps ADD COLUMN sentry TEXT NOT NULL DEFAULT ''")
        if ("ga_property_id" !in appColumns) db.execute("ALTER TABLE apps ADD COLUMN ga_property_id TEXT NOT NULL DEFAULT ''")
        val changeColumns = db.rows("PRAGMA table_info(app_changes)").map { it.str("name") }
        if ("author" !in changeColumns) db.execute("ALTER TABLE app_changes ADD COLUMN author TEXT NOT NULL DEFAULT ''")
        if ("coauthors" !in changeColumns) db.execute("ALTER TABLE app_changes ADD COLUMN coauthors TEXT NOT NULL DEFAULT ''")
        db.execute("CREATE TABLE IF NOT EXISTS app_releases(id INTEGER PRIMARY KEY, app_id INTEGER NOT NULL REFERENCES apps(id) ON DELETE CASCADE, key TEXT NOT NULL, platform TEXT NOT NULL, store TEXT NOT NULL, track TEXT NOT NULL DEFAULT '', version TEXT NOT NULL DEFAULT '', build TEXT NOT NULL DEFAULT '', status TEXT NOT NULL, url TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL, updated INTEGER NOT NULL, UNIQUE(app_id, key))")
        db.execute("CREATE TABLE IF NOT EXISTS app_release_events(id INTEGER PRIMARY KEY, release_id INTEGER NOT NULL REFERENCES app_releases(id) ON DELETE CASCADE, at INTEGER NOT NULL, status TEXT NOT NULL, first INTEGER NOT NULL, dated INTEGER NOT NULL)")
        db.execute("CREATE INDEX IF NOT EXISTS app_release_events_by_time ON app_release_events(at)")
        if ("notes" !in db.rows("PRAGMA table_info(app_releases)").map { it.str("name") }) db.execute("ALTER TABLE app_releases ADD COLUMN notes TEXT NOT NULL DEFAULT ''")
        db.execute("CREATE TABLE IF NOT EXISTS app_customer_events(id INTEGER PRIMARY KEY, app_id INTEGER NOT NULL REFERENCES apps(id) ON DELETE CASCADE, key TEXT NOT NULL, at INTEGER NOT NULL, kind TEXT NOT NULL, project TEXT NOT NULL, customer TEXT NOT NULL, product TEXT NOT NULL DEFAULT '', period TEXT NOT NULL DEFAULT '', store TEXT NOT NULL DEFAULT '', country TEXT NOT NULL DEFAULT '', usd REAL NOT NULL DEFAULT 0, amount REAL NOT NULL DEFAULT 0, currency TEXT NOT NULL DEFAULT '', updated INTEGER NOT NULL, UNIQUE(app_id, key))")
        if ("ownership" !in db.rows("PRAGMA table_info(app_customer_events)").map { it.str("name") }) db.execute("ALTER TABLE app_customer_events ADD COLUMN ownership TEXT NOT NULL DEFAULT ''")
        db.execute("CREATE INDEX IF NOT EXISTS app_customer_events_by_time ON app_customer_events(at)")
        db.execute("CREATE TABLE IF NOT EXISTS app_purchases(app_id INTEGER NOT NULL REFERENCES apps(id) ON DELETE CASCADE, day TEXT NOT NULL, currency TEXT NOT NULL, revenue REAL NOT NULL, transactions INTEGER NOT NULL, subscriptions INTEGER NOT NULL, trials INTEGER NOT NULL, refunds INTEGER NOT NULL, incomplete INTEGER NOT NULL, updated INTEGER NOT NULL, PRIMARY KEY(app_id, day))")
        val purchaseColumns = db.rows("PRAGMA table_info(app_purchases)").map { it.str("name") }
        if ("expired" !in purchaseColumns) db.execute("ALTER TABLE app_purchases ADD COLUMN expired INTEGER NOT NULL DEFAULT 0")
        if ("set_to_cancel" !in purchaseColumns) db.execute("ALTER TABLE app_purchases ADD COLUMN set_to_cancel INTEGER")
        // Subscription metrics, NULL until an import carries them: MRR, active paid subscriptions and active trials are each day's
        // snapshot; trial conversions and completed trials belong to the day the trials started; new customers are first seen that day.
        for ((column, type) in subscriptionColumns.values) if (column !in purchaseColumns) db.execute("ALTER TABLE app_purchases ADD COLUMN $column $type")
        // PostHog usage: per app version (people, and failure and attempt events with the people they happened to) and per day.
        db.execute("CREATE TABLE IF NOT EXISTS app_versions(app_id INTEGER NOT NULL REFERENCES apps(id) ON DELETE CASCADE, platform TEXT NOT NULL, version TEXT NOT NULL, first_seen INTEGER NOT NULL, last_seen INTEGER NOT NULL, users INTEGER NOT NULL, week_users INTEGER NOT NULL, events TEXT NOT NULL DEFAULT '{}', updated INTEGER NOT NULL, PRIMARY KEY(app_id, platform, version))")
        db.execute("CREATE TABLE IF NOT EXISTS app_usage_days(app_id INTEGER NOT NULL REFERENCES apps(id) ON DELETE CASCADE, day TEXT NOT NULL, platform TEXT NOT NULL, version TEXT NOT NULL, event TEXT NOT NULL, count INTEGER NOT NULL, users INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(app_id, day, platform, version, event))")
        // People active per UTC day, platform and acquisition source, and the paying customers among them (NULL without RevenueCat data).
        db.execute("CREATE TABLE IF NOT EXISTS app_audience_days(app_id INTEGER NOT NULL REFERENCES apps(id) ON DELETE CASCADE, day TEXT NOT NULL, platform TEXT NOT NULL, source TEXT NOT NULL, users INTEGER NOT NULL, customers INTEGER, updated INTEGER NOT NULL, PRIMARY KEY(app_id, day, platform, source))")
        // Sentry: crash-free rates and new issues per release, and the issues themselves.
        db.execute("CREATE TABLE IF NOT EXISTS app_crash_free(app_id INTEGER NOT NULL REFERENCES apps(id) ON DELETE CASCADE, platform TEXT NOT NULL, version TEXT NOT NULL, release TEXT NOT NULL DEFAULT '', sessions INTEGER NOT NULL, users INTEGER NOT NULL, crash_free_users REAL, crash_free_sessions REAL, new_issues INTEGER NOT NULL DEFAULT 0, url TEXT NOT NULL DEFAULT '', updated INTEGER NOT NULL, PRIMARY KEY(app_id, platform, version))")
        db.execute("CREATE TABLE IF NOT EXISTS app_issues(app_id INTEGER NOT NULL REFERENCES apps(id) ON DELETE CASCADE, issue TEXT NOT NULL, short_id TEXT NOT NULL DEFAULT '', platform TEXT NOT NULL, title TEXT NOT NULL, culprit TEXT NOT NULL DEFAULT '', level TEXT NOT NULL, unhandled INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT '', substatus TEXT NOT NULL DEFAULT '', first_seen INTEGER NOT NULL, last_seen INTEGER NOT NULL, events INTEGER NOT NULL, users INTEGER NOT NULL, version TEXT NOT NULL DEFAULT '', url TEXT NOT NULL DEFAULT '', updated INTEGER NOT NULL, PRIMARY KEY(app_id, issue))")
        // Customer portraits: what RevenueCat, PostHog and Sentry know about each customer, as JSON the host assembled.
        db.execute("CREATE TABLE IF NOT EXISTS app_customers(app_id INTEGER NOT NULL REFERENCES apps(id) ON DELETE CASCADE, customer TEXT NOT NULL, status TEXT NOT NULL, spent REAL NOT NULL, revenuecat TEXT, posthog TEXT, sentry TEXT, updated INTEGER NOT NULL, PRIMARY KEY(app_id, customer))")
        if ("posthog_checked" !in db.rows("PRAGMA table_info(app_customers)").map { it.str("name") }) {
            db.execute("ALTER TABLE app_customers ADD COLUMN posthog_checked INTEGER NOT NULL DEFAULT 0")
            db.execute("UPDATE app_customers SET posthog_checked=updated WHERE posthog IS NOT NULL")
        }
        // The people who installed the app on a day: how many, how many of them did the app's key result in 24 hours, and how many came back 1, 7 and 30 days later.
        val audienceColumns = db.rows("PRAGMA table_info(app_audience_days)").map { it.str("name") }
        // Days imported before then have no install count (null), not 0.
        for (column in COHORT_COLUMNS) if (column !in audienceColumns) db.execute("ALTER TABLE app_audience_days ADD COLUMN $column INTEGER${if (column == "installs") "" else " NOT NULL DEFAULT 0"}")
        if ("baseline" !in db.rows("PRAGMA table_info(app_release_events)").map { it.str("name") }) {
            db.execute("ALTER TABLE app_release_events ADD COLUMN baseline INTEGER NOT NULL DEFAULT 0")
            // Before this column existed only the first import recorded undated releases: they are that baseline.
            db.execute("UPDATE app_release_events SET baseline=1 WHERE first=1 AND dated=0")
        }
        // Testing statuses became plain marks: only "passed" (now "marked") carries over.
        if (db.setting("app_marks") != "1") { db.execute("UPDATE app_changes SET testing='none' WHERE testing<>'passed'"); db.setting("app_marks", "1") }
        // Import freshness starts counting from the first start of this version, so a timer that never runs is noticed.
        // An optional import has no time until it arrives. Earlier versions gave it one at the first start, so one without data goes back to none, once.
        if (db.setting("optional_imports_reset") == null) {
            fun empty(table: String) = db.rows("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", table).isEmpty() || db.rows("SELECT 1 FROM $table LIMIT 1").isEmpty()
            optionalTables.filterValues { it.all(::empty) }.keys.forEach { db.setting("import_${it}_at", "0") }
            db.setting("optional_imports_reset", "1")
        }
        imports.filter { it !in Alerts.optionalImports }.forEach { if (db.setting("import_${it}_at") == null) db.setting("import_${it}_at", System.currentTimeMillis().toString()) }
        // Screenshot Bro also ships outside the Mac App Store; its Sparkle appcast lists those releases.
        if (db.setting("appcast_seeded") == null) { db.execute("UPDATE apps SET appcast='https://screenshotbro.app/appcast.xml' WHERE slug='screenshot-bro' AND appcast=''"); db.setting("appcast_seeded", "1") }
        // Seed once: deleting a seeded app must not bring it back on the next start.
        if (db.setting("apps_seeded") == null) {
            if (seedApps && db.rows("SELECT COUNT(*) n FROM apps").single().long("n") == 0L) seeds.forEach(::create)
            db.setting("apps_seeded", "1")
        }
        // Link the seeded apps to their Sentry projects once; the Edit dialog changes them after that.
        if (db.setting("sentry_seeded") == null) { sentrySeeds.forEach { (slug, projects) -> db.execute("UPDATE apps SET sentry=? WHERE slug=? AND sentry=''", projects, slug) }; db.setting("sentry_seeded", "1") }
    }

    /** Remembers that an import arrived; with an app, also when that app's own part did. */
    private fun stamp(kind: String, app: Long? = null) {
        val now = System.currentTimeMillis().toString()
        db.setting("import_${kind}_at", now); if (app != null) db.setting("import_${kind}_at_$app", now)
    }
    /** One app's part of an import, and when it last arrived. */
    data class AppImport(val app: Long, val name: String, val at: Long)
    /**
     * When each app's part of an import last arrived. One app can fail while the others arrive, which the time of the whole
     * import hides. An app silent for two weeks no longer counts: its key or its project was removed on purpose.
     */
    fun appImports(kind: String): List<AppImport> = db.rows("SELECT a.id, a.name, CAST(s.value AS INTEGER) at FROM apps a JOIN settings s ON s.key='import_' || ? || '_at_' || a.id", kind)
        .map { AppImport(it.long("id"), it.str("name"), it.long("at")) }.filter { it.at > System.currentTimeMillis() - 14 * 86_400_000L }
    /** When any part of an import last arrived. */
    fun importTime(kind: String) = db.setting("import_${kind}_at")?.toLongOrNull() ?: 0L
    /** When each host import last reached the panel, so the page can warn when one stops: the oldest app's time, or that of one app. */
    fun importTimes(app: Long? = null): JsonObject = buildJsonObject { imports.forEach { kind ->
        val all = importTime(kind)
        put(kind, appImports(kind).filter { app == null || it.app == app }.minOfOrNull { it.at }?.coerceAtMost(all) ?: all)
    } }

    private fun list(value: JsonElement?): List<String> = (value as? JsonArray)?.mapNotNull { (it as? JsonPrimitive)?.contentOrNull?.trim() }?.filter { it.isNotEmpty() }.orEmpty()
    private fun url(value: String, label: String): String {
        val v = value.trim()
        require(v.isEmpty() || (v.length <= 300 && v.startsWith("https://") && runCatching { java.net.URI(v) }.isSuccess)) { "$label must be an https:// link." }
        return v
    }
    private fun slug(name: String) = name.lowercase().replace(Regex("[^a-z0-9]+"), "-").trim('-').ifEmpty { "app" }
    private fun split(value: String) = value.split(',').filter { it.isNotEmpty() }

    private fun fields(value: JsonObject): List<Any> {
        val name = value.str("name").trim()
        require(name.length in 1..60) { "Give the app a name of up to 60 characters." }
        val p = list(value["platforms"]).distinct()
        require(p.isNotEmpty() && p.all { it in devices }) { "Choose at least one platform." }
        val r = list(value["repos"]).distinct()
        require(r.size <= 6 && r.all { repo.matches(it) }) { "Repositories must look like owner/name (up to six)." }
        val asc = value.str("ascId").trim(); require(asc.matches(Regex("[0-9]{0,15}"))) { "The App Store app ID is the number in the App Store link." }
        val play = value.str("playPackage").trim(); require(play.matches(Regex("([A-Za-z][A-Za-z0-9_]*(\\.[A-Za-z][A-Za-z0-9_]*)+)?")) && play.length <= 150) { "The Google Play package looks like com.example.app." }
        val sentry = list(value["sentryProjects"]).map { it.lowercase() }.distinct()
        require(sentry.size <= 6 && sentry.all { sentryProject.matches(it) }) { "Sentry projects are project slugs like captions-bro (up to six)." }
        val ga = value.str("gaPropertyId").trim()
        require(ga.matches(Regex("[0-9]{0,20}"))) { "The Google Analytics property ID is the numeric ID from GA4 Admin." }
        return listOf(name, p.joinToString(","), r.joinToString(","), url(value.str("website"), "Website"), url(value.str("appStore"), "App Store link"), url(value.str("playStore"), "Google Play link"), asc, play, url(value.str("appcast"), "Appcast"), sentry.joinToString(","), ga)
    }

    private fun shape(row: JsonObject) = buildJsonObject {
        put("id", row.long("id")); put("slug", row.str("slug")); put("name", row.str("name"))
        val devices = split(row.str("platforms"))
        put("platforms", JsonArray(devices.map(::JsonPrimitive)))
        put("platformKeys", JsonArray(keys(devices).map(::JsonPrimitive)))
        put("repos", JsonArray(split(row.str("repos")).map(::JsonPrimitive)))
        put("website", row.str("website")); put("appStore", row.str("app_store")); put("playStore", row.str("play_store"))
        put("ascId", row.str("asc_id")); put("playPackage", row.str("play_package")); put("appcast", row.str("appcast")); put("created", row.long("created"))
        put("icon", row.str("icon")); put("iconAt", row.long("icon_at")); put("posthogProject", row.long("posthog_project"))
        put("sentryProjects", JsonArray(split(row.str("sentry")).map(::JsonPrimitive)))
        put("gaPropertyId", row.str("ga_property_id"))
        listOf("total", "lastAt").forEach { k -> put(k, row[k] ?: JsonPrimitive(0)) }
    }

    fun apps(): List<JsonObject> = db.rows(
        "SELECT a.id, a.slug, a.name, a.platforms, a.repos, a.website, a.app_store, a.play_store, a.asc_id, a.play_package, a.appcast, a.created, a.icon, a.icon_at, a.posthog_project, a.sentry, a.ga_property_id, COUNT(c.id) total, COALESCE(MAX(c.at),0) lastAt " +
            "FROM apps a LEFT JOIN app_changes c ON c.app_id=a.id AND c.hidden=0 GROUP BY a.id ORDER BY a.name COLLATE NOCASE"
    ).map(::shape)

    fun app(id: Long): JsonObject = apps().firstOrNull { it.long("id") == id } ?: throw NoSuchElementException("App not found.")
    private fun appKeys(id: Long) = keys(split(db.rows("SELECT platforms FROM apps WHERE id=?", id).firstOrNull()?.str("platforms") ?: throw NoSuchElementException("App not found.")))

    fun create(value: JsonObject): JsonObject = db.atomic {
        val f = fields(value)
        val base = slug(f[0] as String)
        var candidate = base; var n = 2
        while (db.rows("SELECT id FROM apps WHERE slug=?", candidate).isNotEmpty()) candidate = "$base-${n++}"
        db.execute("INSERT INTO apps(slug,name,platforms,repos,website,app_store,play_store,asc_id,play_package,appcast,sentry,ga_property_id,created) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)", candidate, *f.toTypedArray(), System.currentTimeMillis())
        app(db.rows("SELECT id FROM apps WHERE slug=?", candidate).single().long("id"))
    }

    fun update(id: Long, value: JsonObject): JsonObject {
        val f = fields(value)
        require(db.execute("UPDATE apps SET name=?,platforms=?,repos=?,website=?,app_store=?,play_store=?,asc_id=?,play_package=?,appcast=?,sentry=?,ga_property_id=? WHERE id=?", *f.toTypedArray(), id) == 1) { "App not found." }
        return app(id)
    }

    fun delete(id: Long) { if (db.execute("DELETE FROM apps WHERE id=?", id) != 1) throw NoSuchElementException("App not found.") }

    private val columns = "SELECT c.id, c.app_id appId, c.day, c.at, c.title, c.details, c.platforms, c.source, c.repo, c.sha, c.url, c.author, c.coauthors, c.testing, c.note, c.tested_at testedAt FROM app_changes c"
    fun changes(app: Long?, limit: Int): List<JsonObject> {
        val sql = "$columns WHERE c.hidden=0 ${if (app == null) "" else "AND c.app_id=?"} ORDER BY COALESCE(c.day, date(c.at/1000,'unixepoch')) DESC, c.at DESC LIMIT ?"
        return (if (app == null) db.rows(sql, limit.coerceIn(1, 2000)) else db.rows(sql, app, limit.coerceIn(1, 2000))).map(::typed)
    }
    /** Changes dated on or after a UTC day, newest first. */
    fun changesSince(app: Long?, day: String, limit: Int): List<JsonObject> {
        val date = "COALESCE(c.day, date(c.at/1000,'unixepoch'))"
        val sql = "$columns WHERE c.hidden=0 AND $date>=? ${if (app == null) "" else "AND c.app_id=?"} ORDER BY $date DESC, c.at DESC LIMIT ?"
        return (if (app == null) db.rows(sql, day, limit.coerceIn(1, 5000)) else db.rows(sql, day, app, limit.coerceIn(1, 5000))).map(::typed)
    }
    fun change(id: Long): JsonObject = typed(db.rows("$columns WHERE c.id=?", id).firstOrNull() ?: throw NoSuchElementException("Change not found."))
    /** Types are derived on read, so improving the classifier also re-labels changes imported earlier. */
    private fun typed(row: JsonObject): JsonObject {
        val type = typeOf(row.str("title"))
        return JsonObject(row.filterKeys { it != "testing" && it != "testedAt" } + mapOf("type" to JsonPrimitive(type), "minor" to JsonPrimitive(isMinor(type)), "marked" to JsonPrimitive(row.str("testing") == "passed"), "markedAt" to (row["testedAt"] ?: JsonNull)))
    }

    private fun platformList(value: JsonElement?, appId: Long): String {
        val p = list(value).distinct(); val allowed = appKeys(appId)
        require(p.all { it in allowed }) { "Choose platforms this app supports." }
        return p.sortedBy(platformKeys::indexOf).joinToString(",")
    }

    /** Entries come only from GitHub and the stores; the owner can mark them and correct platform tags. */
    fun edit(id: Long, value: JsonObject): JsonObject {
        val current = db.rows("SELECT * FROM app_changes WHERE id=?", id).firstOrNull() ?: throw NoSuchElementException("Change not found.")
        val marked = (value["marked"] as? JsonPrimitive)?.booleanOrNull ?: (current.str("testing") == "passed")
        val platforms = if (value.containsKey("platforms")) platformList(value["platforms"], current.long("app_id")) else current.str("platforms")
        val wasMarked = current.str("testing") == "passed"
        val markedAt = if (marked == wasMarked) current["tested_at"]?.jsonPrimitive?.longOrNull else if (marked) System.currentTimeMillis() else null
        db.execute("UPDATE app_changes SET testing=?,platforms=?,tested_at=? WHERE id=?", if (marked) "passed" else "none", platforms, markedAt, id)
        return change(id)
    }

    /** Every repository linked to an app, for the host commit importer. */
    fun repos(): List<String> = db.rows("SELECT repos FROM apps").flatMap { split(it.str("repos")) }.distinct().sorted()

    /** Import default-branch commits for one repository into every app that links it. Known commits are left untouched. */
    fun import(value: JsonObject): Int {
        val r = value.str("repo"); require(repo.matches(r)) { "Invalid repository." }
        val apps = db.rows("SELECT id, repos, platforms FROM apps").filter { r in split(it.str("repos")) }.map { it.long("id") to keys(split(it.str("platforms"))) }
        val commits = (value["commits"] as? JsonArray).orEmpty().map { it.jsonObject }
        require(commits.size <= 2000) { "Too many commits in one import." }
        val trailer = Regex("^(Co-Authored-By|Signed-off-by|Change-Id|Claude-Session):", RegexOption.IGNORE_CASE)
        val coauthor = Regex("^Co-Authored-By:\\s*([^<]+?)\\s*(<[^>]*>)?\\s*$", RegexOption.IGNORE_CASE)
        data class Commit(val at: Long, val title: String, val details: String, val sha: String, val hints: List<String>, val author: String, val coauthors: String)
        val parsed = commits.mapNotNull { c ->
            val s = c.str("sha"); if (!sha.matches(s) || c.long("parents") > 1) return@mapNotNull null
            val lines = c.str("message").lines()
            val title = lines.firstOrNull().orEmpty().trim().take(200); if (title.isEmpty()) return@mapNotNull null
            val details = lines.drop(1).filterNot { trailer.containsMatchIn(it.trim()) }.joinToString("\n").trim().take(4000)
            val at = runCatching { java.time.OffsetDateTime.parse(c.str("date")).toInstant().toEpochMilli() }.getOrNull() ?: return@mapNotNull null
            val co = lines.mapNotNull { coauthor.find(it.trim())?.groupValues?.get(1) }.distinct().joinToString(", ").take(200)
            Commit(at, title, details, s, list(c["hints"]), c.str("author").trim().take(80), co)
        }
        var added = 0
        stamp("commits")
        db.atomic {
            for (c in parsed) for ((appId, keys) in apps) {
                val inserted = db.execute(
                    "INSERT OR IGNORE INTO app_changes(app_id,day,at,title,details,platforms,source,repo,sha,url,testing,author,coauthors) VALUES(?,NULL,?,?,?,?,'git',?,?,?,?,?,?)",
                    appId, c.at, c.title, c.details, platformsFor(c.title, c.hints, r, keys).joinToString(","), r, c.sha, "https://github.com/$r/commit/${c.sha}", "none", c.author, c.coauthors
                )
                // Commits imported before authors were recorded pick them up on a later import.
                if (inserted == 0 && c.author.isNotEmpty()) db.execute("UPDATE app_changes SET author=?, coauthors=? WHERE app_id=? AND sha=? AND author=''", c.author, c.coauthors, appId, c.sha)
                added += inserted
            }
        }
        return added
    }

    /** Store the app's icon, fetched from its store listing by the host, as a small data URI (the page's CSP allows only data: images). */
    fun setIcon(value: JsonObject) {
        val appId = value.long("app"); val icon = value.str("icon")
        val match = Regex("data:image/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)").matchEntire(icon) ?: throw IllegalArgumentException("Icons must be PNG, JPEG or WebP data.")
        require(icon.length <= 200_000) { "Icon is too large." }
        val bytes = java.util.Base64.getDecoder().decode(match.groupValues[2])
        val magic = when (match.groupValues[1]) { "png" -> bytes.size > 8 && bytes[0] == 0x89.toByte() && bytes[1] == 'P'.code.toByte(); "jpeg" -> bytes.size > 3 && bytes[0] == 0xFF.toByte() && bytes[1] == 0xD8.toByte(); else -> bytes.size > 12 && String(bytes, 8, 4) == "WEBP" }
        require(magic) { "Icon data does not match its type." }
        if (db.execute("UPDATE apps SET icon=?, icon_at=? WHERE id=?", icon, System.currentTimeMillis(), appId) != 1) throw NoSuchElementException("App not found.")
    }

    /** Store identifiers of every app, for the host release, icon, purchase and website analytics importers. */
    fun storeIds(): List<JsonObject> = db.rows("SELECT id, slug, asc_id, play_package, appcast, repos, sentry, website, ga_property_id FROM apps")
        .map { obj("id" to it.long("id"), "slug" to it.str("slug"), "ascId" to it.str("asc_id"), "playPackage" to it.str("play_package"), "appcast" to it.str("appcast"), "repos" to split(it.str("repos")), "sentry" to split(it.str("sentry")), "website" to it.str("website"), "gaPropertyId" to it.str("ga_property_id")) }

    /**
     * Daily purchase figures from RevenueCat; days are re-imported while they are incomplete. Subscription metrics (MRR, active
     * subscriptions and trials, trial conversions, new customers) are optional: a day keeps its stored ones when an import has none.
     */
    fun importPurchases(value: JsonObject): Int {
        val appId = value.long("app")
        if (db.rows("SELECT id FROM apps WHERE id=?", appId).isEmpty()) throw NoSuchElementException("App not found.")
        val currency = value.str("currency", "USD").uppercase(); require(currency.matches(Regex("[A-Z]{3}"))) { "Invalid currency." }
        val days = (value["days"] as? JsonArray).orEmpty().map { it.jsonObject }
        require(days.size <= 400) { "Too many days in one import." }
        fun count(d: JsonObject, key: String) = ((d[key] as? JsonPrimitive)?.doubleOrNull ?: 0.0).also { require(it.isFinite() && it >= 0) { "Invalid $key." } }
        fun metric(d: JsonObject, key: String): Any? {
            val v = d[key]; if (v == null || v is JsonNull) return null
            val n = (v as? JsonPrimitive)?.takeIf { !it.isString }?.doubleOrNull
            require(n != null && n.isFinite() && n in 0.0..1_000_000_000.0) { "Invalid $key." }
            return if (key == "mrr") n else n.toLong()
        }
        val metrics = subscriptionColumns.entries.toList()
        val now = System.currentTimeMillis()
        stamp("purchases", appId)
        return db.atomic {
            days.sumOf { d ->
                val date = d.str("day"); require(day.matches(date)) { "Invalid day." }
                val setToCancel = (d["setToCancel"] as? JsonPrimitive)?.longOrNull?.also { require(it >= 0) { "Invalid setToCancel." } }
                // A day's "set to cancel" snapshot survives later imports that do not carry one.
                val columns = metrics.map { it.value.first }
                db.execute("INSERT INTO app_purchases(app_id,day,currency,revenue,transactions,subscriptions,trials,refunds,incomplete,updated,expired,set_to_cancel,${columns.joinToString(",")}) VALUES(?,?,?,?,?,?,?,?,?,?,?,?${",?".repeat(columns.size)}) " +
                    "ON CONFLICT(app_id,day) DO UPDATE SET currency=excluded.currency, revenue=excluded.revenue, transactions=excluded.transactions, subscriptions=excluded.subscriptions, trials=excluded.trials, refunds=excluded.refunds, " +
                    "incomplete=excluded.incomplete, updated=excluded.updated, expired=excluded.expired, set_to_cancel=COALESCE(excluded.set_to_cancel, app_purchases.set_to_cancel)" +
                    columns.joinToString("") { ", $it=COALESCE(excluded.$it, app_purchases.$it)" },
                    appId, date, currency, count(d, "revenue"), count(d, "transactions").toLong(), count(d, "subscriptions").toLong(), count(d, "trials").toLong(), count(d, "refunds").toLong(),
                    if ((d["incomplete"] as? JsonPrimitive)?.booleanOrNull == true) 1 else 0, now, count(d, "expired").toLong(), setToCancel, *metrics.map { metric(d, it.key) }.toTypedArray())
            }
        }
    }

    /**
     * What happened to individual RevenueCat customers (trials, new subscriptions, renewals, cancellations, expiries,
     * one-time purchases), computed by the host from each paying customer's subscriptions. Events are keyed, so
     * re-imports update them in place.
     */
    fun importCustomers(value: JsonObject): Int {
        val appId = value.long("app")
        if (db.rows("SELECT id FROM apps WHERE id=?", appId).isEmpty()) throw NoSuchElementException("App not found.")
        val project = value.str("project"); require(project.matches(Regex("(proj)?[a-f0-9]{6,20}"))) { "Invalid RevenueCat project." }
        val events = (value["events"] as? JsonArray).orEmpty().map { it.jsonObject }
        require(events.size <= 5000) { "Too many events in one import." }
        // An unknown kind means the host script and the panel disagree: fail the import so the host retries it, instead of losing the events.
        events.map { it.str("kind") }.firstOrNull { it !in customerKinds }?.let { throw IllegalArgumentException("Unknown customer event kind: ${it.take(40)}.") }
        val now = System.currentTimeMillis()
        fun text(e: JsonObject, key: String, max: Int) = e.str(key).trim().take(max)
        fun amount(e: JsonObject, key: String) = ((e[key] as? JsonPrimitive)?.doubleOrNull ?: 0.0).takeIf { it.isFinite() && it in -100_000.0..100_000.0 } ?: 0.0
        stamp("purchases")
        return db.atomic {
            events.sumOf { e ->
                val key = e.str("key"); val kind = e.str("kind"); val customer = e.str("customer"); val at = e.long("at")
                if (!releaseKey.matches(key) || customer.isEmpty() || customer.length > 300 || at !in 1..(now + 86_400_000)) return@sumOf 0
                val currency = text(e, "currency", 3).uppercase().takeIf { it.matches(Regex("[A-Z]{3}")) }.orEmpty()
                db.execute("INSERT INTO app_customer_events(app_id,key,at,kind,project,customer,product,period,store,country,usd,amount,currency,ownership,updated) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) " +
                    "ON CONFLICT(app_id,key) DO UPDATE SET at=excluded.at, kind=excluded.kind, project=excluded.project, customer=excluded.customer, product=excluded.product, period=excluded.period, store=excluded.store, " +
                    "country=excluded.country, usd=excluded.usd, amount=excluded.amount, currency=excluded.currency, ownership=CASE WHEN excluded.ownership='' THEN app_customer_events.ownership ELSE excluded.ownership END, updated=excluded.updated",
                    appId, key, at, kind, project.removePrefix("proj"), customer, text(e, "product", 120), text(e, "period", 20), text(e, "store", 40), text(e, "country", 2).uppercase(), amount(e, "usd"), amount(e, "amount"), currency, e.str("ownership").takeIf { it in setOf("purchased", "family_shared", "assigned") }.orEmpty(), now)
            }
        }
    }

    /** Renewals per app over the last `days` days, counted in full (the event feed above stops at 4,000 events). */
    fun renewals(app: Long?, days: Long = 90): List<JsonObject> {
        val sql = "SELECT app_id appId, COUNT(*) count FROM app_customer_events WHERE kind='renewal' AND at>=? ${if (app == null) "" else "AND app_id=?"} GROUP BY app_id"
        val since = System.currentTimeMillis() - days * 86_400_000
        return if (app == null) db.rows(sql, since) else db.rows(sql, since, app)
    }

    /**
     * Recent customer events, newest first. `lump` marks a subscription's single "start" payment from a store without
     * transaction history (Stripe, Web Billing, Paddle, ...): it holds the lifetime total, not one payment.
     */
    fun customerEvents(app: Long?): List<JsonObject> {
        val since = System.currentTimeMillis() - 180L * 86_400_000
        val sql = "SELECT id, app_id appId, at, kind, project, customer, product, period, store, country, usd, amount, currency, ownership, key LIKE 'txn:%:start' lump FROM app_customer_events WHERE at>=? ${if (app == null) "" else "AND app_id=?"} ORDER BY at DESC LIMIT 4000"
        return if (app == null) db.rows(sql, since) else db.rows(sql, since, app)
    }

    /**
     * How much each customer with a recent event used the app: PostHog's sessions, time in the app, active days and last use
     * over the 180 days before the last import. `timed` counts the sessions that have a length. Customers that PostHog does not
     * know have zero active days; customers whose activity was not read yet are left out.
     */
    fun customerUsage(app: Long?): List<JsonObject> {
        val since = System.currentTimeMillis() - 180L * 86_400_000
        val sql = "SELECT app_id appId, customer, COALESCE(json_extract(posthog,'$.sessions'),0) sessions, COALESCE(json_extract(posthog,'$.days'),0) days, COALESCE(json_extract(posthog,'$.lastSeen'),0) lastSeen, " +
            "COALESCE(json_extract(posthog,'$.sessionUsage.count'),0) timed, COALESCE(json_extract(posthog,'$.sessionUsage.totalMs'),0) totalMs FROM app_customers " +
            "WHERE (posthog IS NOT NULL OR posthog_checked>0) AND (app_id, customer) IN (SELECT app_id, customer FROM app_customer_events WHERE at>=?) ${if (app == null) "" else "AND app_id=?"}"
        return if (app == null) db.rows(sql, since) else db.rows(sql, since, app)
    }

    /**
     * Where each customer with a recent event came from, by the rule of the customer portraits (Portrait.attribution): the source,
     * whether it is an ad, and the names of the campaign, ad group and keyword. Customers without a known source are left out.
     */
    fun customerSources(app: Long?): List<JsonObject> {
        val since = System.currentTimeMillis() - 180L * 86_400_000
        val sql = "SELECT app_id appId, customer, json_extract(revenuecat,'$.attributes') attributes, json_extract(posthog,'$.properties') properties FROM app_customers " +
            "WHERE (app_id, customer) IN (SELECT app_id, customer FROM app_customer_events WHERE at>=?) ${if (app == null) "" else "AND app_id=?"}"
        return (if (app == null) db.rows(sql, since) else db.rows(sql, since, app)).mapNotNull { row ->
            val from = Portrait.attribution(obj("revenuecat" to obj("attributes" to parsed(row, "attributes")), "posthog" to obj("properties" to parsed(row, "properties"))))
            if (from == null || from.str("source") == "Unknown") null
            else JsonObject(row.filterKeys { it == "appId" || it == "customer" } + from.filterKeys { it in setOf("source", "ads", "campaign", "adGroup", "keyword") })
        }
    }

    /**
     * Daily purchase figures. RevenueCat has no daily cancellation chart, so cancellations (auto-renew turned off) are
     * estimated from consecutive days' "set to cancel" snapshots: the change in that count plus the subscriptions that expired.
     * `mrr`, `actives` (active paid subscriptions) and `activeTrials` are that day's snapshot, so a period takes its last day's
     * value rather than a sum; `trialConversions` and `completedTrials` count the trials that started that day; null when not imported.
     * `since` leaves out the days before it.
     */
    fun purchases(app: Long?, since: String = ""): List<JsonObject> {
        val sql = "SELECT app_id appId, day, currency, revenue, transactions, subscriptions, trials, refunds, expired, set_to_cancel setToCancel, incomplete, " +
            "mrr, actives, active_trials activeTrials, trial_conversions trialConversions, completed_trials completedTrials, new_customers newCustomers FROM app_purchases WHERE day>=? ${if (app == null) "" else "AND app_id=?"} ORDER BY app_id, day"
        val rows = if (app == null) db.rows(sql, since) else db.rows(sql, since, app)
        val previous = mutableMapOf<Long, JsonObject>()
        return rows.map { row ->
            val before = previous[row.long("appId")]; previous[row.long("appId")] = row
            val now = (row["setToCancel"] as? JsonPrimitive)?.longOrNull; val then = (before?.get("setToCancel") as? JsonPrimitive)?.longOrNull
            val consecutive = before != null && java.time.LocalDate.parse(before.str("day")).plusDays(1).toString() == row.str("day")
            val cancellations = if (now != null && then != null && consecutive) (now - then + row.long("expired")).coerceAtLeast(0) else null
            JsonObject(row + ("cancellations" to (cancellations?.let(::JsonPrimitive) ?: JsonNull)))
        }.sortedByDescending { it.str("day") }
    }

    /**
     * Record the current state of an app's store releases. A release seen for the first time, and every later status
     * change, becomes an event in the log. Store-dated releases (App Store versions, TestFlight builds) keep their own
     * date; releases the store gives no date for (Google Play tracks) are dated when first seen.
     */
    fun importReleases(value: JsonObject): Int {
        val appId = value.long("app")
        if (db.rows("SELECT id FROM apps WHERE id=?", appId).isEmpty()) throw NoSuchElementException("App not found.")
        val items = (value["releases"] as? JsonArray).orEmpty().map { it.jsonObject }
        require(items.size <= 1000) { "Too many releases in one import." }
        val now = System.currentTimeMillis(); var events = 0
        stamp("releases")
        // The first import from a store records what already exists; undated parts of it are not news in the log.
        val tracked = db.rows("SELECT DISTINCT store FROM app_releases WHERE app_id=?", appId).map { it.str("store") }.toSet()
        db.atomic {
            for (r in items) {
                val key = r.str("key"); val platform = r.str("platform"); val store = r.str("store"); val status = r.str("status").trim()
                if (!releaseKey.matches(key) || platform !in platformKeys || store !in stores || status.isEmpty() || status.length > 60) continue
                val track = r.str("track").take(40); val version = r.str("version").take(60); val build = r.str("build").take(60)
                val link = r.str("url").takeIf { it.startsWith("https://") && it.length <= 300 }.orEmpty()
                val notes = r.str("notes").trim().take(4000)
                val dated = r.long("at") > 0; val at = if (dated) r.long("at").coerceAtMost(now) else now
                val releasedAt = r.long("releasedAt").takeIf { it in 1..now }
                val existing = db.rows("SELECT id, status, notes FROM app_releases WHERE app_id=? AND key=?", appId, key).firstOrNull()
                if (existing == null) {
                    db.execute("INSERT INTO app_releases(app_id,key,platform,store,track,version,build,status,url,created,updated,notes) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)", appId, key, platform, store, track, version, build, status, link, at, now, notes)
                    val id = db.rows("SELECT last_insert_rowid() id").single().long("id")
                    db.execute("INSERT INTO app_release_events(release_id,at,status,first,dated,baseline) VALUES(?,?,?,1,?,?)", id, at, status, if (dated) 1 else 0, if (store in tracked) 0 else 1); events++
                } else {
                    // An import that didn't read a release's notes leaves them out (the App Store's are read only while a version is on its way): keep what was read.
                    db.execute("UPDATE app_releases SET track=?,version=?,build=?,url=?,status=?,updated=?,notes=? WHERE id=?", track, version, build, link, status, now, if ("notes" in r) notes else existing.str("notes"), existing.long("id"))
                    if (existing.str("status") != status) { db.execute("INSERT INTO app_release_events(release_id,at,status,first,dated) VALUES(?,?,?,0,1)", existing.long("id"), now, status); events++ }
                }
                // Releases found on the first import with no store date take their version-bump commit's date, marked approximate (dated=2).
                val approxAt = r.long("approxAt").takeIf { it in 1..now }
                if (approxAt != null) db.execute("UPDATE app_release_events SET at=?, dated=2, baseline=0 WHERE release_id=(SELECT id FROM app_releases WHERE app_id=? AND key=?) AND first=1 AND dated=0 AND baseline=1", approxAt, appId, key)
                // Apple publishes when the live version was released; that is when its "released" event happened.
                if (releasedAt != null) db.execute("UPDATE app_release_events SET at=?, dated=1 WHERE release_id=(SELECT id FROM app_releases WHERE app_id=? AND key=?) AND status=?", releasedAt, appId, key, status)
            }
        }
        return events
    }

    /**
     * PostHog usage collected by the host for one app: every version seen on each platform in the last 90 days (people
     * using it, people this week, and per failure, attempt or conversion event its count and the people it happened to), with
     * platform totals under an empty version, and per day each failure and conversion event by platform and version (events
     * and people) with the people active per platform (event `$active`, empty version). Conversion events are the apps' own
     * paywall and purchase events plus `$paywall` (people who saw a paywall) and `$purchase` (people who started a trial or
     * bought), counted once per person across the apps' differently named events.
     * Versions upsert; days are refreshed in place, so days the host no longer re-reads keep their figures.
     */
    fun importAnalytics(value: JsonObject): Int {
        val appId = value.long("app")
        if (db.rows("SELECT id FROM apps WHERE id=?", appId).isEmpty()) throw NoSuchElementException("App not found.")
        val project = value.long("project"); require(project in 1..999_999_999_999) { "Invalid PostHog project." }
        val versions = (value["versions"] as? JsonArray).orEmpty().map { it.jsonObject }
        val days = (value["days"] as? JsonArray).orEmpty().map { it.jsonObject }
        require(versions.size <= 2000 && days.size <= 50_000) { "Too many rows in one import." }
        fun count(o: JsonObject, key: String) = ((o[key] as? JsonPrimitive)?.longOrNull ?: 0L).also { require(it in 0..1_000_000_000) { "Invalid $key." } }
        val now = System.currentTimeMillis()
        stamp("analytics", appId)
        return db.atomic {
            db.execute("UPDATE apps SET posthog_project=? WHERE id=?", project, appId)
            var rows = 0
            for (v in versions) {
                val platform = v.str("platform"); val version = v.str("version").trim()
                if (platform !in platformKeys || !versionName.matches(version)) continue
                val events = buildJsonObject {
                    for ((name, pair) in (v["events"] as? JsonObject).orEmpty()) {
                        val numbers = (pair as? JsonArray)?.mapNotNull { (it as? JsonPrimitive)?.longOrNull }
                        if (eventName.matches(name) && numbers != null && numbers.size == 2 && numbers.all { it in 0..1_000_000_000 }) put(name, JsonArray(numbers.map(::JsonPrimitive)))
                    }
                }
                val first = v.long("firstSeen"); val last = v.long("lastSeen")
                if (first !in 1..now + 86_400_000 || last !in first..now + 86_400_000) continue
                db.execute("INSERT INTO app_versions(app_id,platform,version,first_seen,last_seen,users,week_users,events,updated) VALUES(?,?,?,?,?,?,?,?,?) " +
                    "ON CONFLICT(app_id,platform,version) DO UPDATE SET first_seen=MIN(app_versions.first_seen, excluded.first_seen), last_seen=excluded.last_seen, users=excluded.users, week_users=excluded.week_users, events=excluded.events, updated=excluded.updated",
                    appId, platform, version, first, last, count(v, "users"), count(v, "weekUsers"), events.toString(), now)
                rows++
            }
            for (d in days) {
                val date = d.str("day"); val platform = d.str("platform"); val version = d.str("version").trim(); val event = d.str("event")
                require(day.matches(date)) { "Invalid day." }
                if ((platform !in platformKeys && !(platform == "all" && timingName.matches(event))) || !versionName.matches(version) || !eventName.matches(event)) continue
                db.execute("INSERT INTO app_usage_days(app_id,day,platform,version,event,count,users) VALUES(?,?,?,?,?,?,?) ON CONFLICT(app_id,day,platform,version,event) DO UPDATE SET count=excluded.count, users=excluded.users",
                    appId, date, platform, version, event, count(d, "count"), count(d, "users"))
                rows++
            }
            rows
        }
    }

    /**
     * The people active per day, platform and source (`ads`, `organic`, `unknown`) in one app, with the paying customers among
     * them, and the people who installed the app that day (see COHORT_COLUMNS; without `installs` the installs are not known and
     * the other figures are 0). The import replaces
     * every day from `from` to `to`, because a person's source can become known later.
     */
    fun importAudience(value: JsonObject): Int {
        val appId = value.long("app")
        db.requireApp(appId)
        val from = value.str("from"); val to = value.str("to")
        require(day.matches(from) && day.matches(to) && from <= to) { "Invalid days." }
        // The import deletes the period first, so a payload without its rows must not pass as a period without people.
        val days = requireNotNull(value["days"] as? JsonArray) { "Days are missing." }.map { it.jsonObject }
        require(days.size <= 5000) { "Too many rows in one import." }
        val now = System.currentTimeMillis()
        return db.atomic {
            db.execute("DELETE FROM app_audience_days WHERE app_id=? AND day>=? AND day<=?", appId, from, to)
            for (d in days) {
                val users = d.long("users"); val customers = (d["customers"] as? JsonPrimitive)?.longOrNull
                val installs = (d["installs"] as? JsonPrimitive)?.longOrNull; val parts = COHORT_COLUMNS.drop(1).map { (d[it] as? JsonPrimitive)?.longOrNull ?: 0L }
                require(d.str("day") in from..to && day.matches(d.str("day")) && d.str("platform") in platformKeys && d.str("source") in audienceSources) { "Invalid audience row." }
                require(users in 0..1_000_000_000 && (customers == null || customers in 0..users)) { "Invalid audience count." }
                require((installs == null || installs in 0..1_000_000_000) && parts.all { it in 0..(installs ?: 0) }) { "Invalid install count." }
                db.execute("INSERT INTO app_audience_days(app_id,day,platform,source,users,customers,${COHORT_COLUMNS.joinToString(",")},updated) VALUES(?,?,?,?,?,?${",?".repeat(COHORT_COLUMNS.size)},?)",
                    appId, d.str("day"), d.str("platform"), d.str("source"), users, customers, installs, *parts.toTypedArray(), now)
            }
            days.size
        }
    }
    /** The last 180 days of an app's active people, paying customers and installs per platform and source, oldest first. */
    fun audience(app: Long): JsonObject {
        val since = today().minusDays(180).toString()
        val updated = db.rows("SELECT MAX(updated) at FROM app_audience_days WHERE app_id=?", app).first().long("at")
        return obj("updated" to updated, "days" to db.rows("SELECT day, platform, source, users, customers, ${COHORT_COLUMNS.joinToString(", ")} FROM app_audience_days WHERE app_id=? AND day>=? ORDER BY day, platform, source", app, since))
    }
    /** The dates of each customer's subscription payments, by app and RevenueCat ID, so the host does not count trial days as paid days. */
    fun subscriptionPayments(): JsonObject = JsonObject(db.rows("SELECT app_id, customer, at FROM app_customer_events WHERE $SUBSCRIPTION_PAYMENT ORDER BY at")
        .groupBy { it.long("app_id").toString() }.mapValues { (_, rows) -> JsonObject(rows.groupBy({ it.str("customer") }, { JsonPrimitive(it.long("at")) }).mapValues { JsonArray(it.value) }) })

    /**
     * Sentry figures collected by the host for one app: per release on each platform its sessions, users, crash-free
     * rates and new issues, and the issues first seen in the last 90 days with the people they hit so far. Both upsert.
     */
    fun importSentry(value: JsonObject): Int {
        val appId = value.long("app")
        if (db.rows("SELECT id FROM apps WHERE id=?", appId).isEmpty()) throw NoSuchElementException("App not found.")
        val releases = (value["releases"] as? JsonArray).orEmpty().map { it.jsonObject }
        val issues = (value["issues"] as? JsonArray).orEmpty().map { it.jsonObject }
        require(releases.size <= 2000 && issues.size <= 2000) { "Too many rows in one import." }
        fun count(o: JsonObject, key: String) = ((o[key] as? JsonPrimitive)?.longOrNull ?: 0L).also { require(it in 0..1_000_000_000) { "Invalid $key." } }
        fun rate(o: JsonObject, key: String) = (o[key] as? JsonPrimitive)?.doubleOrNull?.takeIf { it.isFinite() && it in 0.0..1.0 }
        fun link(o: JsonObject) = o.str("url").takeIf { sentryLink.matches(it) }.orEmpty()
        val now = System.currentTimeMillis()
        stamp("sentry")
        return db.atomic {
            var rows = 0
            for (r in releases) {
                val platform = r.str("platform"); val version = r.str("version").trim()
                if (platform !in platformKeys || version.isEmpty() || !versionName.matches(version)) continue
                db.execute("INSERT INTO app_crash_free(app_id,platform,version,release,sessions,users,crash_free_users,crash_free_sessions,new_issues,url,updated) VALUES(?,?,?,?,?,?,?,?,?,?,?) " +
                    "ON CONFLICT(app_id,platform,version) DO UPDATE SET release=excluded.release, sessions=excluded.sessions, users=excluded.users, crash_free_users=excluded.crash_free_users, crash_free_sessions=excluded.crash_free_sessions, new_issues=excluded.new_issues, url=excluded.url, updated=excluded.updated",
                    appId, platform, version, r.str("release").take(200), count(r, "sessions"), count(r, "users"), rate(r, "crashFreeUsers"), rate(r, "crashFreeSessions"), count(r, "newIssues"), link(r), now)
                rows++
            }
            for (i in issues) {
                val id = i.str("id"); val platform = i.str("platform"); val level = i.str("level"); val version = i.str("version").trim()
                val first = i.long("firstSeen"); val last = i.long("lastSeen")
                if (!id.matches(Regex("[0-9]{1,20}")) || platform !in platformKeys || level !in issueLevels || !versionName.matches(version) || first !in 1..now + 86_400_000 || last < first) continue
                db.execute("INSERT INTO app_issues(app_id,issue,short_id,platform,title,culprit,level,unhandled,status,substatus,first_seen,last_seen,events,users,version,url,updated) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) " +
                    "ON CONFLICT(app_id,issue) DO UPDATE SET short_id=excluded.short_id, platform=excluded.platform, title=excluded.title, culprit=excluded.culprit, level=excluded.level, unhandled=excluded.unhandled, status=excluded.status, substatus=excluded.substatus, " +
                    "first_seen=excluded.first_seen, last_seen=excluded.last_seen, events=excluded.events, users=excluded.users, version=CASE WHEN excluded.version='' THEN app_issues.version ELSE excluded.version END, url=excluded.url, updated=excluded.updated",
                    appId, id, i.str("shortId").take(60), platform, i.str("title").trim().take(300).ifEmpty { "Untitled issue" }, i.str("culprit").trim().take(300), level,
                    if ((i["unhandled"] as? JsonPrimitive)?.booleanOrNull == true) 1 else 0, i.str("status").take(20), i.str("substatus").take(20), first, last, count(i, "events"), count(i, "users"), version, link(i), now)
                rows++
            }
            rows
        }
    }

    /** PostHog usage for the log: app versions, and the last 120 days of daily events as compact [app, day, platform, version, event, count, people] rows; with Sentry's crash-free releases and recent issues. */
    fun analytics(app: Long?): JsonObject {
        val since = java.time.LocalDate.now(java.time.ZoneOffset.UTC).minusDays(120).toString()
        val days = usageDays(app, since)
            .map { JsonArray(listOf(JsonPrimitive(it.long("app_id")), JsonPrimitive(it.str("day")), JsonPrimitive(it.str("platform")), JsonPrimitive(it.str("version")), JsonPrimitive(it.str("event")), JsonPrimitive(it.long("count")), JsonPrimitive(it.long("users")))) }
        return obj("versions" to versionStats(app), "days" to days, "crashFree" to crashFree(app), "issues" to issues(app, System.currentTimeMillis() - 120L * 86_400_000))
    }
    /** Every app version PostHog saw per platform, with platform totals under an empty version; `events` maps each failure or attempt event to [events, people]. */
    fun versionStats(app: Long?): List<JsonObject> {
        val sql = "SELECT app_id appId, platform, version, first_seen firstSeen, last_seen lastSeen, users, week_users weekUsers, events FROM app_versions WHERE 1=1 ${if (app == null) "" else "AND app_id=?"} ORDER BY app_id, platform, first_seen LIMIT 5000"
        return (if (app == null) db.rows(sql) else db.rows(sql, app)).map { JsonObject(it + ("events" to Json.parseToJsonElement(it.str("events", "{}")))) }
    }
    /** Daily PostHog rows (failure events by platform and version, and `$active` people per platform) from a UTC day on. */
    fun usageDays(app: Long?, since: String): List<JsonObject> {
        val sql = "SELECT app_id, day, platform, version, event, count, users FROM app_usage_days WHERE day>=? ${if (app == null) "" else "AND app_id=?"} ORDER BY day LIMIT 60000"
        return if (app == null) db.rows(sql, since) else db.rows(sql, since, app)
    }
    fun crashFree(app: Long?): List<JsonObject> {
        val sql = "SELECT app_id appId, platform, version, release, sessions, users, crash_free_users crashFreeUsers, crash_free_sessions crashFreeSessions, new_issues newIssues, url FROM app_crash_free WHERE 1=1 ${if (app == null) "" else "AND app_id=?"} LIMIT 5000"
        return if (app == null) db.rows(sql) else db.rows(sql, app)
    }
    /** Sentry issues first seen since a time, newest first. */
    fun issues(app: Long?, since: Long): List<JsonObject> {
        val sql = "SELECT app_id appId, issue id, short_id shortId, platform, title, culprit, level, unhandled, status, substatus, first_seen firstSeen, last_seen lastSeen, events, users, version, url FROM app_issues WHERE first_seen>=? ${if (app == null) "" else "AND app_id=?"} ORDER BY first_seen DESC LIMIT 2000"
        return if (app == null) db.rows(sql, since) else db.rows(sql, since, app)
    }

    /**
     * Portraits of an app's RevenueCat customers, including people who only use free features, collected by the host: RevenueCat details (last seen, attribution
     * and other attributes, subscriptions, purchases), PostHog activity over 180 days and the Sentry errors they hit in 90 days.
     * `all` lists every current customer, so people who no longer qualify are removed; RevenueCat details missing from an import
     * keep their stored value. `links` says how many customers PostHog and Sentry could be matched for.
     */
    fun importPortraits(value: JsonObject): Int {
        val appId = value.long("app")
        if (db.rows("SELECT id FROM apps WHERE id=?", appId).isEmpty()) throw NoSuchElementException("App not found.")
        val project = value.str("project"); require(project.matches(Regex("(proj)?[a-f0-9]{6,20}"))) { "Invalid RevenueCat project." }
        val customers = (value["customers"] as? JsonArray).orEmpty().map { it.jsonObject }
        require("all" !in value || value["all"] is JsonArray) { "The customer directory must be a list." }
        val all = list(value["all"]).toSet()
        require(all.all { customerId.matches(it) }) { "Invalid customer ID in directory." }
        require(customers.size <= 200 && all.size <= PORTRAIT_LIMIT) { "Too many customers in one import." }
        val links = (links(appId) + (value["links"] as? JsonObject).orEmpty()).filterKeys { it in linkKeys }
            .mapValues { (_, v) -> JsonPrimitive(((v as? JsonPrimitive)?.longOrNull ?: 0L).coerceIn(0, 999_999_999_999)) }
        fun blob(c: JsonObject, key: String, max: Int): String? = (c[key] as? JsonObject)?.toString()?.also { require(it.length <= max) { "The $key part of a customer is too large." } }
        val now = System.currentTimeMillis()
        stamp("portraits", appId)
        return db.atomic {
            if ("all" in value) db.rows("SELECT customer FROM app_customers WHERE app_id=?", appId).map { it.str("customer") }.filter { it !in all }
                .forEach { db.execute("DELETE FROM app_customers WHERE app_id=? AND customer=?", appId, it) }
            val imported = customers.sumOf { c ->
                val id = c.str("id"); val status = c.str("status"); val spent = (c["spent"] as? JsonPrimitive)?.doubleOrNull ?: -1.0
                if (!customerId.matches(id) || status !in portraitStatuses || !spent.isFinite() || spent !in 0.0..1_000_000.0) return@sumOf 0
                db.execute("INSERT INTO app_customers(app_id,customer,status,spent,revenuecat,posthog,sentry,updated,posthog_checked) VALUES(?,?,?,?,?,?,?,?,?) " +
                    "ON CONFLICT(app_id,customer) DO UPDATE SET status=excluded.status, spent=excluded.spent, revenuecat=COALESCE(excluded.revenuecat, app_customers.revenuecat), " +
                    "posthog=CASE WHEN ? THEN app_customers.posthog ELSE excluded.posthog END, sentry=CASE WHEN ? THEN app_customers.sentry ELSE excluded.sentry END, " +
                    "posthog_checked=CASE WHEN ? THEN excluded.posthog_checked ELSE app_customers.posthog_checked END, updated=excluded.updated",
                    appId, id, status, spent, blob(c, "revenuecat", 100_000), blob(c, "posthog", 400_000), blob(c, "sentry", 200_000), now, if ("posthog" in c) now else 0,
                    "posthog" !in c, "sentry" !in c, "posthog" in c)
            }
            val matched = db.rows("SELECT COALESCE(SUM(posthog IS NOT NULL),0) posthogMatched, COALESCE(SUM(COALESCE(json_array_length(sentry,'$.issues'),0)>0),0) sentryMatched FROM app_customers WHERE app_id=?", appId).first()
            db.setting("customer_links_$appId", JsonObject(links + matched + ("project" to JsonPrimitive(project.removePrefix("proj")))).toString())
            imported
        }
    }

    private fun parsed(row: JsonObject, key: String): JsonObject? = row.str(key).takeIf { it.isNotEmpty() }?.let { runCatching { Json.parseToJsonElement(it).jsonObject }.getOrNull() }
    private fun links(app: Long): JsonObject = db.setting("customer_links_$app")?.let { runCatching { Json.parseToJsonElement(it).jsonObject }.getOrNull() } ?: JsonObject(emptyMap())
    private fun portrait(row: JsonObject, full: Boolean) = obj(
        "id" to row.str("customer"), "status" to row.str("status"), "spent" to row["spent"], "updated" to row.long("updated"), "posthogChecked" to row.long("posthogChecked"), "revenuecat" to parsed(row, "revenuecat"),
        // The list needs no event trail, top events or daily errors, and of the person properties only the Apple Search Ads
        // attribution (asa_*), OS fallback and IP country (the location flag); a single portrait has everything.
        "posthog" to parsed(row, "posthog")?.let { p ->
            if (full) p else JsonObject(p.filterKeys { it !in setOf("recent", "properties", "top", "sessionDurations", "sessionUsage") } + ("properties" to JsonObject((p["properties"] as? JsonObject).orEmpty().filterKeys { it.startsWith("asa_") || it == "\$os" || it == "\$geoip_country_code" })))
        },
        "sentry" to parsed(row, "sentry")?.let { if (full) it else JsonObject(it.filterKeys { k -> k != "days" }) },
    )

    /** An app's customers, biggest spenders first, with how PostHog and Sentry link to them. */
    fun customers(app: Long): JsonObject {
        val rows = db.rows("SELECT customer, status, spent, revenuecat, posthog, sentry, updated, posthog_checked posthogChecked FROM app_customers WHERE app_id=? $CUSTOMER_ORDER", app)
        return obj("customers" to rows.map { portrait(it, false) }, "links" to links(app))
    }

    /** Every app's customers in brief, for the apps overview (the browser gets the counts, not every portrait). */
    fun customerSummary(now: Long = System.currentTimeMillis()): List<JsonObject> = db.rows("SELECT id FROM apps ORDER BY id").map { a ->
        // Only the summary and upcoming plans need these fields; omit PostHog and Sentry.
        val rows = db.rows("SELECT customer, status, spent, revenuecat FROM app_customers WHERE app_id=? $CUSTOMER_ORDER", a.long("id"))
            .map { obj("id" to it.str("customer"), "status" to it.str("status"), "spent" to it.num("spent"), "revenuecat" to parsed(it, "revenuecat")) }
        // The most recent actual charge for this customer and plan is a per-period estimate, unlike total spend.
        val paidEvents = db.rows("SELECT customer, product, store, period, country, usd, at FROM app_customer_events WHERE app_id=? AND $SUBSCRIPTION_PAYMENT ORDER BY at DESC, id DESC", a.long("id"))
        val paid = paidEvents.groupBy { Triple(it.str("customer"), it.str("product"), it.str("store")) }
        val regionalPrices = paidEvents.filter { it.long("at") >= now - 90 * 86_400_000L && it.long("at") <= now && it.str("country").isNotBlank() }
            .groupBy { listOf(it.str("product"), it.str("store"), it.str("period"), it.str("country")) }
        // Leave a timezone and daylight-saving buffer; the browser trims to its next seven local calendar days.
        val upcoming = rows.flatMap { c -> c.child("revenuecat")?.list("subscriptions").orEmpty().mapNotNull { p ->
            val at = Portrait.ends(p)
            if (!Portrait.access(p) || at <= now || at >= now + 9 * 86_400_000L || p.str("ownership") == "family_shared" ||
                (p.str("autoRenew") == "will_not_renew" && !Portrait.free(p))) return@mapNotNull null
            val charge = !Portrait.grant(p) &&
                p.str("autoRenew") == "will_renew" && p.str("status") in setOf("active", "trialing")
            val lastCharge = if (charge && p.str("status") != "trialing") paid[Triple(c.str("id"), p.str("product"), p.str("store"))]
                ?.firstOrNull { it.str("period") == p.str("period") }?.num("usd") else null
            val catalogPrice = Portrait.catalogPrice(p)
            val country = p.str("country").ifBlank { c.child("revenuecat")?.str("country").orEmpty() }
            val regionalPrice = regionalPrices[listOf(p.str("product"), p.str("store"), p.str("period"), country)]?.firstOrNull()?.num("usd")
            val amount = if (charge) lastCharge ?: catalogPrice ?: regionalPrice ?: Portrait.otherStorePrice(p) else null
            obj("customer" to c.str("id"), "at" to at, "kind" to if (charge) "charge" else "expiration",
                "trial" to (p.str("status") == "trialing" && !Portrait.free(p)), "product" to p.str("product"), "store" to p.str("store"),
                "country" to country,
                "amountUsd" to amount, "priceSource" to when { amount == null -> ""; lastCharge != null -> "last_charge"; catalogPrice != null -> "product_price"; regionalPrice != null -> "regional_charge"; else -> "other_store" })
        } }.sortedBy { it.long("at") }
        JsonObject(obj("appId" to a.long("id"), "upcoming" to upcoming) + customerBrief(rows))
    }

    /** One customer's full portrait with their whole RevenueCat history (trials, payments, renewals, cancellations, ...). */
    fun customer(app: Long, id: String): JsonObject {
        val row = db.rows("SELECT customer, status, spent, revenuecat, posthog, sentry, updated, posthog_checked posthogChecked FROM app_customers WHERE app_id=? AND customer=?", app, id).firstOrNull() ?: throw NoSuchElementException("Customer not found.")
        val events = db.rows("SELECT id, app_id appId, at, kind, project, customer, product, period, store, country, usd, amount, currency, ownership FROM app_customer_events WHERE app_id=? AND customer=? ORDER BY at LIMIT 2000", app, id)
        return obj("customer" to portrait(row, true), "events" to events, "links" to links(app))
    }

    fun releases(app: Long?): List<JsonObject> {
        val sql = "SELECT id, app_id appId, platform, store, track, version, build, status, url, notes, created, updated FROM app_releases ${if (app == null) "" else "WHERE app_id=?"} ORDER BY created DESC LIMIT 1000"
        return if (app == null) db.rows(sql) else db.rows(sql, app)
    }

    /**
     * Store release events, newest first. With `live`, only the events that put a version in front of users: live on the
     * App Store, a Google Play production rollout (started, halted or complete) or a published direct download. An app has
     * few of those, so the limit reaches back to its first release.
     */
    /** The newest release events; a null `limit` returns them all. */
    fun releaseEvents(app: Long?, limit: Int?, live: Boolean = false): List<JsonObject> {
        val filter = listOfNotNull(if (app == null) null else "r.app_id=?", if (live) LIVE_EVENT else null).joinToString(" AND ").let { if (it.isEmpty()) "" else "WHERE $it" }
        val sql = "SELECT e.id, e.release_id releaseId, e.at, e.status, e.first, e.dated, e.baseline, r.app_id appId, r.platform, r.store, r.track, r.version, r.build, r.url, r.notes " +
            "FROM app_release_events e JOIN app_releases r ON r.id=e.release_id $filter ORDER BY e.at DESC LIMIT ?"
        // SQLite reads a LIMIT of -1 as no limit.
        val n = limit?.coerceIn(1, 2000) ?: -1
        return if (app == null) db.rows(sql, n) else db.rows(sql, app, n)
    }
}

fun Route.appLogRoutes(log: AppLog, db: Store, screens: ChangeScreens? = null) {
    fun ApplicationCall.id(): Long = parameters["id"]?.toLongOrNull() ?: throw IllegalArgumentException("Invalid id.")
    fun ApplicationCall.app(): Long? = request.queryParameters["app"]?.let { it.toLongOrNull() ?: throw IllegalArgumentException("Invalid app.") }
    get("/api/apps") { call.json(obj("apps" to log.apps(), "platforms" to AppLog.devices.keys.toList(), "imports" to log.importTimes())) }
    post("/api/apps") { val a = log.create(call.input()); db.audit(call.actor(db), "app:${a.str("slug")}", "app", "created"); call.json(a) }
    post("/api/apps/{id}") { val a = log.update(call.id(), call.input()); db.audit(call.actor(db), "app:${a.str("slug")}", "app", "saved"); call.json(a) }
    post("/api/apps/{id}/delete") { val a = log.app(call.id()); log.delete(call.id()); db.audit(call.actor(db), "app:${a.str("slug")}", "app", "deleted"); call.json(obj("ok" to true)) }
    get("/api/changes") {
        val changes = log.changes(call.app(), call.request.queryParameters["limit"]?.toIntOrNull() ?: 400)
        call.json(obj("changes" to (screens?.addTo(changes) ?: changes)))
    }
    get("/api/screens/{file}") {
        val file = screens?.file(call.parameters["file"].orEmpty()) ?: throw NoSuchElementException("Screenshot not found.")
        // Names are random and never reused, so the signed-in browser may keep each image.
        call.response.header(HttpHeaders.CacheControl, "private, max-age=31536000, immutable")
        call.respondBytes(java.nio.file.Files.readAllBytes(file), ContentType.Image.JPEG)
    }
    get("/api/purchases") {
        val app = call.app()
        val data = obj("purchases" to log.purchases(app, today().minusDays(180).toString()), "customers" to log.customerEvents(app), "renewals" to log.renewals(app))
        // Usage and sources come from the customer portraits, which app-log members may not see.
        call.json(if (call.appsOnly()) data else JsonObject(data + obj("usage" to log.customerUsage(app), "sources" to log.customerSources(app))))
    }
    get("/api/analytics") { call.json(log.analytics(call.app())) }
    // Owner only: members are not allowed these routes.
    get("/api/audience") { call.json(log.audience(call.app() ?: throw IllegalArgumentException("Choose an app."))) }
    get("/api/customers/summary") { call.json(obj("apps" to log.customerSummary())) }
    get("/api/customers") { call.json(log.customers(call.app() ?: throw IllegalArgumentException("Choose an app."))) }
    get("/api/customer") { call.json(log.customer(call.app() ?: throw IllegalArgumentException("Choose an app."), call.request.queryParameters["id"].orEmpty())) }
    get("/api/releases") {
        val app = call.app(); val live = call.request.queryParameters["live"] == "1"
        // The live events alone are for the Analytics charts. They need each version's first one, so one app's list has no limit,
        // and they do not need the store entries.
        val limit = if (live && app != null) null else call.request.queryParameters["limit"]?.toIntOrNull() ?: 600
        call.json(obj("releases" to if (live) emptyList() else log.releases(app), "events" to log.releaseEvents(app, limit, live)))
    }
    post("/api/changes/{id}") {
        val input = call.input()
        // Members may only mark changes.
        call.json(log.edit(call.id(), if (call.appsOnly()) JsonObject(input.filterKeys { it == "marked" }) else input))
    }
}
