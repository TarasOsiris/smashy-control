package com.smashy.admin

import kotlinx.coroutines.CancellationException
import kotlinx.serialization.json.*
import java.time.DayOfWeek
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset
import java.time.format.TextStyle
import java.time.temporal.IsoFields
import java.util.Locale
import kotlin.math.abs
import kotlin.math.roundToLong

/**
 * Telegram alerts for app events and a weekly digest, sent to the owner's chat through the panel's [Notifier], like
 * incidents. Every run (each 10 minutes) asks each detector what is worth telling now (new or
 * escalating crashes, unusual failure days, store releases, stopped imports, refunds), each under a stable key;
 * app_alerts remembers the keys, so an alert goes out once. The first run, and runs while app alerts are off, only
 * remember what they find, so turning alerts on never floods Telegram with the past.
 */
class Alerts(private val db: Store, private val log: AppLog, private val notifier: Notifier, origin: String, private val clock: () -> Long = System::currentTimeMillis, private val manualImports: Boolean = false) {
    /** One Telegram message; [key] stays the same across runs, so it is sent once. */
    class Alert(val key: String, val message: String)
    /** A source of alerts, given the time of the run. More (store reviews, uptime) are added to [detectors]. */
    class Detector(val name: String, val find: suspend (now: Long) -> List<Alert>)
    /** What a store release status means: [once] fires once per release (live, ready to test), otherwise once per occurrence (a rejection). */
    private class Note(val kind: String, val once: Boolean, val what: String, val store: String, val text: String)

    companion object {
        /** Telegram's limit for one message. */
        const val MAX_MESSAGE = 4096
        /** At most this many alerts a run; the rest wait for the next run rather than flooding the chat. */
        private const val PER_RUN = 10
        /** How long each host import may stay away before it counts as stopped, as the Apps page warns (`staleImports` in web/src/lib/applog.ts). */
        // ASO reports are weekly: the hourly check brings nothing until Pumf has a new report, so they are late after 9 days.
        val importLimits = linkedMapOf("commits" to 30L, "releases" to 45L, "purchases" to 180L, "analytics" to 180L, "sentry" to 180L, "portraits" to 180L, "reviews" to 420L, "uptime" to 30L, "ads" to 840L, "website" to 180L, "aso" to 12_960L).mapValues { it.value * 60_000 }
        /** Imports that run only when their account is set up: one that never arrived is not late. */
        val optionalImports = setOf("ads", "website", "aso")
        /** Whether an import is late. Only an optional import that never arrived has no time, and that one is not late. */
        fun late(kind: String, at: Long, now: Long) = at > 0L && now - at > importLimits.getValue(kind)
        private val importNames = mapOf("commits" to "GitHub commits", "releases" to "Store releases", "purchases" to "RevenueCat purchases", "analytics" to "PostHog analytics", "sentry" to "Sentry issues", "portraits" to "Customer portraits", "reviews" to "Store reviews", "uptime" to "Uptime checks", "ads" to "Apple Ads figures", "website" to "Website analytics", "aso" to "ASO reports")
        private val platforms = mapOf("ios" to "iOS", "mac" to "Mac", "android" to "Android", "windows" to "Windows", "linux" to "Linux", "web" to "Web")
        /** Change types as the app log labels them. */
        private val types = mapOf("feature" to "Feature", "fix" to "Fix", "perf" to "Performance", "ui" to "Design", "l10n" to "Localization", "aso" to "ASO", "monetization" to "Monetization",
            "release" to "Version", "refactor" to "Refactor", "tests" to "Tests", "docs" to "Docs", "tooling" to "Tooling", "marketing" to "Marketing", "revert" to "Revert")
        private val notable = "(i.unhandled=1 OR i.level IN ('fatal','error'))"

        /** Splits at line breaks so no message is longer than [max]; only a single line longer than that is cut. */
        fun chunks(text: String, max: Int = MAX_MESSAGE): List<String> {
            val out = mutableListOf<String>(); val current = StringBuilder()
            for (line in text.lines().flatMap { if (it.length <= max) listOf(it) else it.chunked(max) }) {
                if (current.isNotEmpty() && current.length + 1 + line.length > max) { out += current.toString(); current.clear() }
                if (current.isNotEmpty()) current.append('\n')
                current.append(line)
            }
            if (current.isNotBlank()) out += current.toString()
            return out
        }
    }

    private val site = origin.trimEnd('/')
    private val logger = org.slf4j.LoggerFactory.getLogger("Alerts")
    val detectors = mutableListOf(
        Detector("issues") { issues(it) }, Detector("unusual days") { unusualDays(it) }, Detector("store releases") { releases(it) },
        Detector("imports") { if (manualImports) emptyList() else imports(it) }, Detector("refunds") { refunds(it) }, Detector("reviews") { lowReviews(it) },
    )

    init { db.execute("CREATE TABLE IF NOT EXISTS app_alerts(key TEXT PRIMARY KEY, at INTEGER NOT NULL, sent INTEGER NOT NULL DEFAULT 1)") }

    /** One pass: send what is new since the last run, then the weekly digest when it is due. */
    suspend fun run() {
        val now = clock(); val baseline = db.setting("app_alerts_started") == null
        val quiet = baseline || db.setting("app_alerts") == "off"
        var sent = 0; var down = false
        for (detector in detectors) {
            val found = try { detector.find(now) } catch (e: CancellationException) { throw e } catch (e: Exception) { logger.warn("Alert detector {} failed ({})", detector.name, e.javaClass.simpleName); continue }
            for (alert in found.distinctBy { it.key }) {
                if (db.rows("SELECT 1 FROM app_alerts WHERE key=?", alert.key).isNotEmpty()) continue
                if (!quiet) {
                    // Left unrecorded, an alert over the limit or one the bot could not take goes out on a later run.
                    if (down || sent >= PER_RUN) continue
                    try { notifier.send(alert.message.take(MAX_MESSAGE)); sent++ }
                    catch (e: CancellationException) { throw e } catch (e: Exception) { logger.warn("App alert not sent ({})", e.javaClass.simpleName); down = true; continue }
                }
                db.execute("INSERT OR IGNORE INTO app_alerts(key,at,sent) VALUES(?,?,?)", alert.key, now, if (quiet) 0 else 1)
            }
        }
        if (baseline) db.setting("app_alerts_started", now.toString())
        digest(now, baseline)
    }

    /** New Sentry issues that matter (first seen in 48 hours, 5 people, a crash or error: the app log's bar), and issues that turn escalating or regressed. */
    private fun issues(now: Long): List<Alert> {
        val since = now - 2 * DAY
        val rows = db.rows("SELECT i.app_id, i.issue, i.platform, i.title, i.level, i.unhandled, i.substatus, i.first_seen, i.users, i.events, i.version, i.url, a.name, a.slug FROM app_issues i JOIN apps a ON a.id=i.app_id " +
            "WHERE (i.first_seen>=? AND i.users>=5 AND $notable) OR i.substatus IN ('escalating','regressed')", since)
        val out = mutableListOf<Alert>()
        for (i in rows) {
            val crash = i.long("unhandled") == 1L || i.str("level") == "fatal"
            val detail = "${release(i)} · ${count(i.long("users"), "person", "people")}, ${count(i.long("events"), "event")}\n${i.str("url").ifEmpty { appLink(i.str("slug")) }}"
            if (i.long("first_seen") >= since && i.long("users") >= 5 && (crash || i.str("level") == "error"))
                out += Alert("issue:${i.long("app_id")}:${i.str("issue")}", "New ${if (crash) "crash" else "error"} in ${i.str("name")}: ${i.str("title")}\n$detail")
            when (i.str("substatus")) {
                "escalating" -> out += Alert("issue-turned:${i.long("app_id")}:${i.str("issue")}:escalating", "${i.str("name")}: Sentry issue is escalating: ${i.str("title")}\n$detail")
                "regressed" -> out += Alert("issue-turned:${i.long("app_id")}:${i.str("issue")}:regressed", "${i.str("name")}: Sentry issue came back (regressed): ${i.str("title")}\n$detail")
            }
        }
        // An issue that calmed down may turn again: forgetting its earlier turn lets the next one alert too.
        val turned = out.map { it.key }.filter { it.startsWith("issue-turned:") }.toSet()
        db.rows("SELECT key FROM app_alerts WHERE key LIKE 'issue-turned:%'").map { it.str("key") }.filter { it !in turned }.forEach { db.execute("DELETE FROM app_alerts WHERE key=?", it) }
        return out
    }

    /** Unusual failure days, today and yesterday (UTC), by the app log's rule. */
    private fun unusualDays(now: Long): List<Alert> {
        val today = date(now)
        return apps().flatMap { app ->
            Health.unusualDays(log.usageDays(app.long("id"), today.minusDays(16).toString()), today.minusDays(1).toString()).map { u ->
                Alert("unusual:${app.long("id")}:${u.str("day")}:${u.str("event")}", "${app.str("name")}: unusual day for ${u.str("event")}. ${unusual(u)}\n${appLink(app.str("slug"))}")
            }
        }
    }

    /** Store release statuses worth knowing (live, approved, ready to test, rejected, halted, failed). First imports are history, not news. */
    private fun releases(now: Long): List<Alert> = releaseRows(null, now - 7 * DAY, Long.MAX_VALUE).mapNotNull { e ->
        val n = note(e) ?: return@mapNotNull null
        Alert(if (n.once) "release:${e.long("rid")}:${n.kind}" else "release-event:${e.long("id")}", "${e.str("name")} ${n.text}.\n${e.str("url").ifEmpty { appLink(e.str("slug")) }}")
    }

    /** A host import that stopped arriving: one alert when it stops, one when it is back (only after a stop that was sent). */
    private fun imports(now: Long): List<Alert> {
        val out = mutableListOf<Alert>()
        fun follow(part: String, name: String, at: Long, limit: Long) {
            if (now - at > limit) { out += Alert("import-stale:$part:$at", "Smashy Control: $name stopped arriving. The last import was ${ago(now - at)} ago; check the host maintenance timer.\n$site/#apps"); return }
            val stopped = db.rows("SELECT key FROM app_alerts WHERE key LIKE ? AND sent=1 ORDER BY at DESC LIMIT 1", "import-stale:$part:%").firstOrNull()?.str("key")?.substringAfterLast(':')?.toLongOrNull() ?: return
            if (at > stopped) out += Alert("import-back:$part:$stopped", "Smashy Control: $name are arriving again, after ${ago(at - stopped)}.")
        }
        for ((kind, limit) in importLimits) {
            val at = log.importTime(kind); if (at == 0L) continue
            val name = importNames.getValue(kind)
            follow(kind, name, at, limit)
            // While the import arrives, each app has its own alert: one late app must not hide a second one, or a stop of the whole import.
            if (now - at <= limit) log.appImports(kind).forEach { follow("$kind/${it.app}", "$name for ${it.name}", it.at, limit) }
        }
        return out
    }

    /** One- and two-star store reviews from the last week, each once. */
    private fun lowReviews(now: Long): List<Alert> = db.rows("SELECT r.app_id, r.store, r.review_id, r.rating, r.title, r.body, r.territory, r.language, r.version, a.name, a.slug FROM app_reviews r JOIN apps a ON a.id=r.app_id WHERE r.rating<=2 AND r.at>=?", now - 7 * DAY).map { r ->
        val place = r.str("territory").takeIf { it.isNotEmpty() }?.let(::countryLabel) ?: r.str("language").takeIf { it.isNotEmpty() }?.let(::languageName)
        val where = listOf(if (r.str("store") == "play") "Google Play" else "App Store", place, r.str("version").takeIf { it.isNotEmpty() }?.let { "version $it" }).filter { !it.isNullOrEmpty() }.joinToString(", ")
        Alert("review:${r.long("app_id")}:${r.str("store")}:${r.str("review_id")}", "${r.str("name")}: ${"★".repeat(r.long("rating").toInt())}${"☆".repeat(5 - r.long("rating").toInt())} review ($where)" +
            "${r.str("title").takeIf { it.isNotEmpty() }?.let { "\n$it" } ?: ""}\n${r.str("body").take(600)}\n$site/#apps?app=${r.str("slug")}&tab=reviews")
    }

    /** RevenueCat refunds, as the customer import finds them (dated by the purchase, so found by when they were imported). */
    private fun refunds(now: Long): List<Alert> = db.rows("SELECT e.app_id, e.key, e.product, e.usd, e.amount, e.currency, e.country, a.name, a.slug FROM app_customer_events e JOIN apps a ON a.id=e.app_id WHERE e.kind='refund' AND e.updated>=?", now - 30 * DAY).map { e ->
        val paid = abs(e.num("usd")).takeIf { it > 0 }?.let { price(it, "USD") } ?: abs(e.num("amount")).takeIf { it > 0 }?.let { price(it, e.str("currency")) }
        Alert("refund:${e.long("app_id")}:${e.str("key")}", "${e.str("name")}: refund of ${listOfNotNull(e.str("product").ifEmpty { "a purchase" }, paid, e.str("country").ifEmpty { null }).joinToString(", ")}.\n${appLink(e.str("slug"))}")
    }

    /** The weekly digest goes out on Monday from 08:00 UTC (or the first run after), once per ISO week. */
    private suspend fun digest(now: Long, baseline: Boolean) {
        val monday = date(now).with(DayOfWeek.MONDAY)
        val week = "%d-W%02d".format(monday.get(IsoFields.WEEK_BASED_YEAR), monday.get(IsoFields.WEEK_OF_WEEK_BASED_YEAR))
        if (now < monday.atTime(8, 0).toInstant(ZoneOffset.UTC).toEpochMilli() || db.setting("weekly_digest_week") == week) return
        // Off, or the very first run: this week's digest is skipped rather than sent once it is turned on.
        if (baseline || db.setting("weekly_digest") == "off") { db.setting("weekly_digest_week", week); return }
        for ((n, message) in weekly(monday).withIndex()) {
            try { notifier.send(message) } catch (e: CancellationException) { throw e } catch (e: Exception) {
                logger.warn("Weekly digest not sent ({})", e.javaClass.simpleName)
                // Nothing out yet: the next run tries again. Once part of it is out the week counts as sent, so nothing repeats.
                if (n == 0) return else continue
            }
            if (n == 0) db.setting("weekly_digest_week", week)
        }
    }

    /** The digest for the week before [monday]: one message per app with anything to report (split to fit Telegram), against the week before that. */
    fun weekly(monday: LocalDate): List<String> {
        val from = monday.minusDays(7)
        val out = apps().flatMap { app ->
            val lines = week(app, from) ?: return@flatMap emptyList()
            val body = (listOf("${app.str("name")} · week of ${span(from)} (the week before in brackets)") + lines + appLink(app.str("slug"))).joinToString("\n")
            chunks(body, MAX_MESSAGE - 100).mapIndexed { i, part -> if (i == 0) part else "${app.str("name")} digest, continued\n$part" }
        }
        return out.ifEmpty { listOf("Weekly digest · ${span(from)}: no revenue, changes, releases or crashes in any app.\n$site/#apps") }
    }

    /** One app's 7 days from [from] against the 7 before, as message lines; null when nothing happened in either. */
    private fun week(app: JsonObject, from: LocalDate): List<String>? {
        val id = app.long("id"); val before = from.minusDays(7); val lines = mutableListOf<String>()
        fun sales(d: LocalDate) = db.rows("SELECT COUNT(*) days, MAX(currency) currency, COALESCE(SUM(revenue),0) revenue, COALESCE(SUM(subscriptions),0) subscriptions, COALESCE(SUM(trials),0) trials, COALESCE(SUM(refunds),0) refunds " +
            "FROM app_purchases WHERE app_id=? AND day>=? AND day<=?", id, d.toString(), d.plusDays(6).toString()).single()
        val s = sales(from); val p = sales(before)
        if (s.long("days") + p.long("days") > 0) {
            val currency = s.str("currency").ifEmpty { p.str("currency") }
            lines += "Revenue ${price(s.num("revenue"), currency)} (${price(p.num("revenue"), currency)})${change(s.num("revenue"), p.num("revenue"))}"
            lines += "New paid subscriptions ${s.long("subscriptions")} (${p.long("subscriptions")}) · trials ${s.long("trials")} (${p.long("trials")}) · refunds ${s.long("refunds")} (${p.long("refunds")})"
        }
        fun changes(d: LocalDate) = db.rows("SELECT title FROM app_changes WHERE app_id=? AND hidden=0 AND COALESCE(day, date(at/1000,'unixepoch')) BETWEEN ? AND ?", id, d.toString(), d.plusDays(6).toString()).map { AppLog.typeOf(it.str("title")) }
        val shipped = changes(from); val shippedBefore = changes(before).size
        if (shipped.size + shippedBefore > 0) lines += "Changes ${shipped.size} ($shippedBefore)" +
            shipped.groupingBy { it }.eachCount().entries.sortedByDescending { it.value }.joinToString(" · ", ": ") { "${types[it.key] ?: it.key} ${it.value}" }.takeIf { shipped.isNotEmpty() }.orEmpty()
        val notes = releaseRows(id, ms(from), ms(from.plusDays(7))).mapNotNull { e -> note(e)?.let { it to e } }
        if (notes.isNotEmpty()) {
            val live = notes.filter { it.first.kind == "live" }
            lines += "Store releases ${live.size}" + listOf("TestFlight builds" to "testflight", "rejections" to "rejected", "halted rollouts" to "halted").mapNotNull { (label, kind) ->
                notes.count { it.first.kind == kind }.takeIf { it > 0 }?.let { "$label $it" } }.joinToString("") { " · $it" } + if (live.isEmpty()) "" else ":"
            live.forEach { (n, e) -> lines += "• ${n.what} on ${n.store}, ${dayName(utcDay(e.long("at")))}" }
        }
        fun crashes(d: LocalDate) = db.rows("SELECT i.title, i.platform, i.version, i.users, i.url FROM app_issues i WHERE i.app_id=? AND i.first_seen>=? AND i.first_seen<? AND i.users>=5 AND $notable ORDER BY i.users DESC", id, ms(d), ms(d.plusDays(7)))
        val crashes = crashes(from); val crashesBefore = crashes(before).size
        if (crashes.size + crashesBefore > 0) {
            lines += "New crashes and errors ${crashes.size} ($crashesBefore)" + if (crashes.isEmpty()) "" else ":"
            crashes.take(10).forEach { lines += "• ${it.str("title")} — ${release(it)}, ${count(it.long("users"), "person", "people")} ${it.str("url")}".trimEnd() }
            if (crashes.size > 10) lines += "• and ${crashes.size - 10} more"
        }
        val (odd, oddBefore) = Health.unusualDays(log.usageDays(id, before.minusDays(16).toString()), before.toString())
            .filter { it.str("day") <= from.plusDays(6).toString() }.partition { it.str("day") >= from.toString() }
        if (odd.size + oddBefore.size > 0) {
            lines += "Unusual days ${odd.size} (${oddBefore.size})" + if (odd.isEmpty()) "" else ":"
            odd.sortedBy { it.str("day") }.take(10).forEach { lines += "• ${dayName(it.str("day"))}, ${it.str("event")}: ${unusual(it)}" }
        }
        return lines.takeIf { it.isNotEmpty() }
    }

    private fun note(e: JsonObject): Note? {
        // Play release names often carry the build already ("28 (0.1.19)").
        val word = e.str("status").substringBefore(' '); val build = e.str("build").takeIf { it.isNotEmpty() && !Regex("(^|[\\s(])${Regex.escape(it)}($|[\\s)])").containsMatchIn(e.str("version")) }
        val what = listOfNotNull(platforms[e.str("platform")] ?: e.str("platform"), e.str("version").ifEmpty { null }, build?.let { "($it)" }).joinToString(" ")
        return when (e.str("store")) {
            "app_store" -> when (word) {
                "READY_FOR_SALE", "READY_FOR_DISTRIBUTION" -> Note("live", true, what, "the App Store", "$what is live on the App Store")
                "PENDING_DEVELOPER_RELEASE" -> Note("approved", true, what, "the App Store", "$what was approved and waits for you to release it")
                "REJECTED" -> Note("rejected", false, what, "the App Store", "$what was rejected by App Review")
                "METADATA_REJECTED" -> Note("rejected", false, what, "the App Store", "$what was rejected by App Review for its metadata")
                "INVALID_BINARY" -> Note("rejected", false, what, "the App Store", "$what was rejected: invalid binary")
                else -> null
            }
            "testflight" -> when (word) {
                "VALID" -> Note("testflight", true, what, "TestFlight", "$what is ready to test in TestFlight")
                "FAILED", "INVALID" -> Note("failed", true, what, "TestFlight", "$what failed processing in TestFlight")
                else -> null
            }
            "play" -> if (e.str("track") != "production") null else when (word) {
                "completed" -> Note("live", true, what, "Google Play", "$what is live on Google Play, rollout complete")
                "halted" -> Note("halted", false, what, "Google Play", "$what: the Google Play rollout was halted")
                else -> null
            }
            "direct" -> if (word == "published") Note("live", true, what, "direct download", "$what is out as a direct download") else null
            else -> null
        }
    }

    private fun releaseRows(app: Long?, from: Long, to: Long): List<JsonObject> {
        // dated=2 marks first-import releases dated from their version bump: history, like the baseline.
        val sql = "SELECT e.id, e.at, e.status, r.id rid, r.platform, r.store, r.track, r.version, r.build, r.url, a.name, a.slug FROM app_release_events e JOIN app_releases r ON r.id=e.release_id JOIN apps a ON a.id=r.app_id " +
            "WHERE e.baseline=0 AND e.dated<>2 AND e.at>=? AND e.at<? ${if (app == null) "" else "AND r.app_id=?"} ORDER BY e.at"
        return if (app == null) db.rows(sql, from, to) else db.rows(sql, from, to, app)
    }
    private fun apps() = db.rows("SELECT id, slug, name FROM apps ORDER BY name COLLATE NOCASE")
    private fun appLink(slug: String) = "$site/#apps?app=$slug"
    private fun release(i: JsonObject) = listOfNotNull(platforms[i.str("platform")] ?: i.str("platform"), i.str("version").ifEmpty { null }?.let { "first in $it" }).joinToString(", ")
    private fun unusual(u: JsonObject): String {
        val share = u.num("shareOfActivePct").takeIf { u["shareOfActivePct"] != null }?.let { " (${it}% of active people, usually ${u.num("usualSharePct")}%)" }.orEmpty()
        val mostly = u.list("mostlyOn").joinToString(", ") { m -> val (p, v) = (m.str("platformVersion") + " ").split(' ', limit = 2); "${listOf(platforms[p] ?: p, v.trim()).filter { it.isNotEmpty() }.joinToString(" ")} (${m.long("people")})" }
        return "It hit ${count(u.long("people"), "person", "people")}, usually ${u.long("usualPeople")}$share" + if (mostly.isEmpty()) "." else "; mostly $mostly."
    }
    private fun date(ms: Long): LocalDate = Instant.ofEpochMilli(ms).atOffset(ZoneOffset.UTC).toLocalDate()
    private fun ms(d: LocalDate) = d.atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli()
    private fun dayName(day: String) = LocalDate.parse(day).let { "${it.dayOfWeek.getDisplayName(TextStyle.SHORT, Locale.ENGLISH)} ${it.dayOfMonth} ${it.month.getDisplayName(TextStyle.SHORT, Locale.ENGLISH)}" }
    private fun span(from: LocalDate): String {
        val to = from.plusDays(6); fun month(d: LocalDate) = d.month.getDisplayName(TextStyle.SHORT, Locale.ENGLISH)
        return if (from.month == to.month) "${from.dayOfMonth}–${to.dayOfMonth} ${month(to)}" else "${from.dayOfMonth} ${month(from)} – ${to.dayOfMonth} ${month(to)}"
    }
    private fun count(n: Long, one: String, many: String = one + "s") = "$n ${if (n == 1L) one else many}"
    private fun price(amount: Double, currency: String) = String.format(Locale.ROOT, "%.2f", amount).let { when (currency.uppercase()) { "USD", "" -> "$$it"; "EUR" -> "€$it"; "GBP" -> "£$it"; else -> "$it ${currency.uppercase()}" } }
    // A percentage of a small figure misleads ($90 → $0 reads "down 100%"), so small weeks show only both amounts.
    private fun change(now: Double, before: Double) = if (before < MIN_CHANGE_BASE_USD) "" else ((now - before) / before * 100).roundToLong().let { if (it > 0) ", up $it%" else if (it < 0) ", down ${-it}%" else ", flat" }
    private fun ago(ms: Long) = (ms / 60_000).let { m -> if (m < 120) count(m, "minute") else if (m < 48 * 60) count(m / 60, "hour") else count(m / 1440, "day") }
}
