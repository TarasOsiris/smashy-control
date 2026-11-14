package com.smashy.admin

import kotlinx.serialization.json.*
import java.time.LocalDate
import kotlin.math.abs
import kotlin.math.sqrt

/**
 * The app log's health rules (web/src/lib/health.ts), for the MCP tools and alerts: failure rates count people, rates
 * need 20 people, a release is better or worse than the one before only when the change is large and a z-test agrees,
 * and an unusual day needs 5 people, 2.5 times the 14-day median and twice the usual share of active people.
 */
object Health {

    class Totals(val users: Long, val weekUsers: Long, val events: Map<String, LongArray>)
    class Share(val failed: Long, val of: Long) { val rate get() = if (of > 0) minOf(1.0, failed.toDouble() / of) else 0.0 }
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
    fun plainVersion(v: String) = Regex("\\(([\\d.]+)\\)\\s*$").find(v)?.groupValues?.get(1) ?: v.trim()
    val newestFirst = Comparator<String> { x, y ->
        val a = x.split(Regex("\\D+")).filter { it.isNotEmpty() }.map { it.toLongOrNull() ?: 0 }; val b = y.split(Regex("\\D+")).filter { it.isNotEmpty() }.map { it.toLongOrNull() ?: 0 }
        (0 until maxOf(a.size, b.size)).map { (b.getOrElse(it) { 0 }).compareTo(a.getOrElse(it) { 0 }) }.firstOrNull { it != 0 } ?: 0
    }
    fun older(version: String, than: String) = newestFirst.compare(version, than) > 0

    class CrashTotals(val users: Long, val rate: Double?, val newIssues: Long, val url: String)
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

    fun release(versions: List<JsonObject>, crash: List<JsonObject>, issues: List<JsonObject>, platform: String, version: String): JsonObject? {
        val v = plainVersion(version)
        val mine = versions.filter { it.str("platform") == platform }; val current = mine.filter { it.str("version") == v }
        val crashes = crashLine(crash.filter { it.str("platform") == platform }, v)
        if (v.isEmpty() || (current.isEmpty() && crashes == null)) return null
        val now = combine(current); val all = combine(mine.filter { it.str("version") == "" })
        val previous = mine.map { it.str("version") }.filter { it.isNotEmpty() && older(it, v) }.distinct().sortedWith(newestFirst)
            .firstOrNull { p -> combine(mine.filter { it.str("version") == p }).users >= MIN_PEOPLE }
        val before = previous?.let { p -> combine(mine.filter { it.str("version") == p }) }
        // Of the people who saw the paywall ($paywall), those who started a trial or bought ($purchase): higher is better.
        fun bought(t: Totals) = Share(t.events["\$purchase"]?.get(1) ?: 0, t.events["\$paywall"]?.get(1) ?: 0)
        val sold = bought(now); val soldBefore = before?.let(::bought)?.takeIf { it.of >= MIN_PEOPLE }
        val conversion = if (sold.of < MIN_PEOPLE) null else o("people" to sold.failed, "sawPaywall" to sold.of, "ratePct" to pct(sold.rate),
            "previous" to soldBefore?.let { o("people" to it.failed, "sawPaywall" to it.of, "ratePct" to pct(it.rate)) },
            "verdict" to soldBefore?.let { verdict(sold, it) }?.let { if (it == "worse") "better" else "worse" })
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
            "tooFewPeople" to (current.isNotEmpty() && now.users < MIN_PEOPLE).takeIf { it }, "previousVersion" to previous, "paywallToPurchase" to conversion, "failures" to lines, "crashes" to crashes,
            "newIssues" to issues.filter { it.str("platform") == platform && plainVersion(it.str("version")) == v }.sortedByDescending { it.long("users") }.take(5).map { issueBrief(it, null) })
    }

    class DayFailures { var people = 0L; var events = 0L; val by = mutableMapOf<String, Long>() }
    /** Unusual days, as the app log finds them: at least 5 people, 2.5 times the 14-day median and twice the usual share of active people, after a week of history. */
    fun unusualDays(rows: List<JsonObject>, from: String): List<JsonObject> {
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


    fun issueBrief(i: JsonObject, app: String?) = o("app" to app, "id" to i.str("shortId").ifEmpty { i.str("id") }, "title" to i.str("title"), "culprit" to i.str("culprit"), "level" to i.str("level"),
        "unhandled" to (i.long("unhandled") == 1L).takeIf { it }, "status" to listOf(i.str("status"), i.str("substatus")).filter { it.isNotEmpty() }.joinToString("/"), "platform" to i.str("platform"),
        "version" to i.str("version"), "firstSeen" to iso(i.long("firstSeen")), "lastSeen" to iso(i.long("lastSeen")), "people" to i.long("users"), "events" to i.long("events"), "url" to i.str("url"))
}
