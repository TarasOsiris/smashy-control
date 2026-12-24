package com.smashy.admin

import kotlinx.serialization.json.*
import java.net.URLEncoder
import java.time.Instant
import java.time.ZoneOffset

/**
 * Reading a customer portrait (RevenueCat, PostHog and Sentry, linked by RevenueCat ID) the way the panel's Customers tab
 * reads it (web/src/lib/customers.ts), so Claude and the panel tell the same story.
 */
internal object Portrait {
    private const val DAY = 86_400_000L
    /** Store trials are far shorter; a free period longer than this is a gift. */
    private const val FREE_OFFER_DAYS = 90
    private const val SENTRY = "https://nineva-studios.sentry.io"
    private val months = mapOf("week" to 12.0 / 52, "month" to 1.0, "2 months" to 2.0, "3 months" to 3.0, "6 months" to 6.0, "year" to 12.0)
    /** Bookkeeping events that say nothing about what someone did. */
    private val quiet = setOf("\$set", "\$identify", "\$create_alias", "\$groupidentify", "\$feature_flag_called", "Application Opened", "Application Backgrounded")
    private val installs = mapOf("Download" to "new download", "Redownload" to "redownload")

    fun access(s: JsonObject) = (s["access"] as? JsonPrimitive)?.booleanOrNull == true
    /** Free access granted in the RevenueCat dashboard rather than bought; it never renews, so it is never "cancelled". */
    fun grant(s: JsonObject?) = s?.str("store") == "promotional"
    /**
     * A long free period from an offer code that never renews ("1 year free"). RevenueCat calls it a cancelled trial, but nobody
     * cancelled anything and no payment was ever due.
     */
    fun freeOffer(s: JsonObject?) = s != null && !grant(s) && s.str("status") == "trialing" && s.str("autoRenew") == "will_not_renew" && s.num("usd") <= 0 &&
        s.long("periodStartsAt") > 0 && ends(s) - s.long("periodStartsAt") > FREE_OFFER_DAYS * DAY
    /** Access that costs nothing and leads to no payment: a grant or a long free offer. */
    fun free(s: JsonObject?) = grant(s) || freeOffer(s)
    /** Someone in a trial that can still become a payment. */
    fun inTrial(c: JsonObject) = c.str("status") == "trialing" && !free(plan(c))
    /** Someone whose access now is free: granted, or from a long free offer. */
    fun freeAccess(c: JsonObject) = plan(c)?.let { free(it) && access(it) } == true
    /** The subscription that decides what the customer has now: a paid one that gives access, a free one that does, else the newest. */
    fun plan(c: JsonObject): JsonObject? {
        val subs = c.child("revenuecat")?.list("subscriptions").orEmpty()
        return subs.firstOrNull { access(it) && !free(it) } ?: subs.firstOrNull(::access) ?: subs.firstOrNull()
    }
    fun ends(s: JsonObject) = s.long("periodEndsAt").takeIf { it > 0 } ?: s.long("endsAt")
    /** RevenueCat's "lifetime" grants end 200 years out; anything past 50 years is for life. */
    private fun forLife(ends: Long, now: Long) = ends <= 0 || ends - now > 50 * 365 * DAY
    fun grantEnds(s: JsonObject, now: Long = System.currentTimeMillis()) = ends(s).let { if (forLife(it, now)) "for life" else "until ${utcDay(it)}" }

    /** What the customer is now, with the date that matters next: "subscriber, renews 2026-12-01", "cancelled, access until ...". */
    fun state(c: JsonObject, now: Long = System.currentTimeMillis()): String {
        val p = plan(c); val end = p?.let(::ends) ?: 0L; val cancelled = p?.str("autoRenew") == "will_not_renew"
        fun next(word: String) = if (end > 0) ", $word ${utcDay(end)}" else ""
        if (p != null && grant(p) && access(p)) return "free access granted in RevenueCat, " + grantEnds(p, now)
        if (freeOffer(p) && access(p!!)) return "free access from an offer code" + next("until")
        return when (c.str("status")) {
            "free" -> "free user, no trial or purchase"
            "paused" -> "subscription paused"
            "trialing" -> if (cancelled) "trial cancelled" + next("ends") else "in trial" + next("pays")
            "active" -> if (cancelled) "cancelled" + next("access until") else "subscriber" + next("renews")
            "in_grace_period", "in_billing_retry" -> "billing issue, payment failing"
            "expired" -> if (c.num("spent") > 0) "lapsed" + next("ended") else "trial ended unpaid" + next("on")
            else -> c.child("revenuecat")?.list("purchases")?.firstOrNull().let { b ->
                if (b?.str("status") == "refunded") "refunded" else (if (b != null && b.num("usd") <= 0 && c.num("spent") <= 0) "free one-time purchase" else "bought (one-time)") + (b?.long("at")?.takeIf { it > 0 }?.let { ", on ${utcDay(it)}" } ?: "")
            }
        }
    }

    /**
     * The plan's price a month, as the Customers tab's monthlyValue: its USD catalog price, else `usd` (all it has brought in)
     * split over the periods it ran, else the App Store price of the same plan. A Family Sharing member pays nothing themselves.
     */
    fun monthlyValue(p: JsonObject): Double {
        if (p.str("ownership") == "family_shared") return 0.0
        val m = months[p.str("period")] ?: 1.0
        (catalogPrice(p) ?: otherStorePrice(p).takeIf { p.num("usd") <= 0 })?.let { return it / m }
        val start = p.long("startsAt"); val periods = if (start > 0) maxOf(1L, Math.round((ends(p) - start) / (m * 30.44 * DAY))) else 1L
        return p.num("usd") / periods / m
    }
    /** The plan's USD catalog price, when the catalog has a sane one. */
    fun catalogPrice(p: JsonObject): Double? = usdPrice(p, "priceUsd")
    /** For a Google Play plan without a catalog price: the USD catalog price of the same plan on the App Store. */
    fun otherStorePrice(p: JsonObject): Double? = usdPrice(p, "otherStoreUsd")
    private fun usdPrice(p: JsonObject, key: String) = (p[key] as? JsonPrimitive)?.doubleOrNull?.takeIf { it.isFinite() && it > 0 && it <= 1_000_000 }

    /** About to stop paying (the Customers tab's "At risk"): reason, when access ends, and the plan's value per month. */
    fun risk(c: JsonObject): Triple<String, Long, Double>? {
        val p = plan(c)?.takeUnless(::free) ?: return null
        val monthly = monthlyValue(p); val cancelled = p.str("autoRenew") == "will_not_renew"
        return when {
            c.str("status") in setOf("in_grace_period", "in_billing_retry") -> Triple("payment failing", ends(p), monthly)
            cancelled && c.str("status") == "active" -> Triple("turned off renewal", ends(p), monthly)
            cancelled && c.str("status") == "trialing" -> Triple("cancelled the trial", ends(p), monthly)
            else -> null
        }
    }
    /** Subscribed and renewing (the panel's "Subscribed now"): grants and cancelled plans never renew. */
    fun renewing(c: JsonObject) = c.str("status") == "active" && plan(c)?.str("autoRenew") != "will_not_renew"
    fun paying(c: JsonObject) = c.num("spent") > 0 && c.str("status") != "expired"
    fun lastActive(c: JsonObject) = maxOf(c.child("posthog")?.long("lastSeen") ?: 0, c.child("revenuecat")?.long("lastSeen") ?: 0)
    fun firstSeen(c: JsonObject) = firstSeen(c.child("posthog")?.long("firstSeen"), c.child("revenuecat")?.long("firstSeen"))
    fun firstSeen(posthog: Long?, revenuecat: Long?) = listOf(seenAt(posthog), seenAt(revenuecat)).filter { it > 0 }.minOrNull() ?: 0
    fun issues(c: JsonObject) = c.child("sentry")?.list("issues").orEmpty()
    fun crash(i: JsonObject) = i["unhandled"] == JsonPrimitive(true) || i.str("level") == "fatal"
    /** Error events across their Sentry issues (the panel's "Most errors" order). */
    fun errorEvents(c: JsonObject) = issues(c).sumOf { it.long("events") }
    /** Where they are (two letters), by IP address: where PostHog places them, else where RevenueCat last saw them. */
    fun country(c: JsonObject) = c.child("posthog")?.child("properties")?.text("\$geoip_country_code") ?: c.child("revenuecat")?.text("country").orEmpty()
    /** The country (two letters) of the store account their plan that gives access is on, else of their newest subscription or purchase; empty when none says. */
    fun storeCountry(c: JsonObject): String {
        plan(c)?.takeIf(::access)?.text("country")?.let { return it }
        val rc = c.child("revenuecat")
        val dated = rc?.list("subscriptions").orEmpty().map { it.long("startsAt") to it } + rc?.list("purchases").orEmpty().map { it.long("at") to it }
        return dated.filter { it.second.text("country") != null }.maxByOrNull { it.first }?.second?.text("country").orEmpty()
    }
    /** Their device's language setting ("uk-UA"), from the PostHog events. */
    fun deviceLocale(c: JsonObject) = c.child("posthog")?.text("locale").orEmpty()
    /** "Ukrainian" for uk-UA: the device's language without its region, so en-US and en-GB count as one. */
    fun deviceLanguage(c: JsonObject) = deviceLocale(c).substringBefore('-').let(::languageName)

    private val platforms = mapOf("ios" to "iOS", "ipados" to "iPadOS", "android" to "Android", "macos" to "macOS", "uikitformac" to "Mac", "watchos" to "watchOS", "tvos" to "tvOS", "visionos" to "visionOS")
    val platformLabels = linkedMapOf("ios" to "iOS", "android" to "Android", "mac" to "Mac", "windows" to "Windows", "linux" to "Linux", "web" to "Web", "other" to "Other", "unknown" to "Unknown platform")
    fun normalizePlatform(raw: String?): String {
        val value = raw.orEmpty().trim().lowercase().replace(Regex("[\\s_-]+"), "")
        return when {
            value in setOf("", "unknown", "null", "undefined") -> "unknown"
            value in setOf("ios", "ipados", "iphone", "ipad") -> "ios"
            value == "android" -> "android"
            value in setOf("mac", "macos", "macosx", "osx", "darwin", "uikitformac", "maccatalyst") -> "mac"
            value.startsWith("windows") -> "windows"
            value == "linux" -> "linux"
            value in setOf("web", "browser") -> "web"
            else -> "other"
        }
    }
    fun platform(c: JsonObject): String {
        val ph = c.child("posthog"); val rc = c.child("revenuecat")
        val p = normalizePlatform(ph?.text("os") ?: ph?.child("properties")?.text("\$os")); val r = normalizePlatform(rc?.text("platform"))
        val (first, second) = if ((ph?.long("lastSeen") ?: 0) >= (rc?.long("lastSeen") ?: 0)) p to r else r to p
        return if (first == "unknown") second else first
    }
    /**
     * The app version and system they use now, from whichever of PostHog and RevenueCat saw them last: someone who stopped
     * sending PostHog events (or switched devices) can be on a newer version in RevenueCat.
     */
    fun usesNow(c: JsonObject): Pair<String?, String?> {
        val p = c.child("posthog"); val rc = c.child("revenuecat")
        val os = p?.text("os") ?: p?.child("properties")?.text("\$os")
        val ph = p?.text("appVersion") to os?.let { "$it ${p?.str("osVersion").orEmpty()}".trim() }
        val r = rc?.text("appVersion") to rc?.text("platform")?.let { "${platforms[it.lowercase()] ?: it} ${Regex("\\d+(\\.\\d+)*").find(rc.str("platformVersion"))?.value.orEmpty()}".trim() }
        val (first, second) = if ((rc?.long("lastSeen") ?: 0) > (p?.long("lastSeen") ?: 0)) r to ph else ph to r
        val same = os == null || rc?.text("platform") == null || normalizePlatform(os) == normalizePlatform(rc.str("platform"))
        return (first.first ?: second.first.takeIf { same }) to (first.second ?: second.second)
    }
    /** Who the customer is, when the app told RevenueCat: name, email and phone (null when it didn't). */
    data class Contact(val name: String?, val email: String?, val phone: String?)
    fun contact(c: JsonObject): Contact {
        val a = c.child("revenuecat")?.child("attributes")
        fun pick(vararg keys: String) = keys.firstNotNullOfOrNull { a?.text(it) }
        return Contact(pick("\$displayName", "name", "display_name", "full_name"), pick("\$email", "email"), pick("\$phoneNumber", "phone", "phone_number"))
    }
    /** "Lviv, Lviv, Ukraine" reads "Lviv, Ukraine": a city can share its region's name. */
    fun place(vararg parts: String?) = parts.filterNotNull().filter { it.isNotEmpty() }.fold(listOf<String>()) { l, x -> if (l.lastOrNull() == x) l else l + x }.joinToString(", ")

    /** "Mac with Apple silicon" for a Mac that reports only its chip; phones report their model ("iPhone15,4"). */
    fun deviceName(device: String?, os: String?): String? {
        if (device.isNullOrEmpty()) return null
        if (os.orEmpty().contains("mac", ignoreCase = true) && device in setOf("arm64", "x86_64")) return if (device == "arm64") "Mac with Apple silicon" else "Intel Mac"
        return device
    }

    /**
     * Where they came from: RevenueCat's attribution ($mediaSource, $campaign, ... from Apple Search Ads or an attribution
     * partner), or the app's own Apple Search Ads lookup in PostHog (asa_attributed, asa_campaign_id, ...).
     */
    fun attribution(c: JsonObject): JsonObject? {
        val a = c.child("revenuecat")?.child("attributes"); val p = c.child("posthog")?.child("properties")
        fun at(key: String) = a?.text(key)?.takeIf { it != "null" }
        fun ph(key: String) = p?.text(key)?.takeIf { it != "null" }
        val media = at("\$mediaSource")
        val source = media ?: when (ph("asa_attributed")) { "true" -> "Apple Search Ads"; "false" -> "Organic"; else -> null }
        val install = at("\$conversionType") ?: ph("asa_conversion_type")
        val details = o("campaign" to at("\$campaign"), "adGroup" to at("\$adGroup"), "keyword" to at("\$keyword"), "ad" to at("\$ad"), "creative" to at("\$creative"), "placement" to at("\$supplyPlacement"),
            "campaignId" to if (at("\$campaign") == null) ph("asa_campaign_id") else null, "adGroupId" to if (at("\$campaign") == null) ph("asa_ad_group_id") else null,
            "keywordId" to if (at("\$campaign") == null) ph("asa_keyword_id") else null, "adCountry" to (at("\$appleAdsCountryOrRegion") ?: ph("asa_country")),
            "install" to install?.let { installs[it] ?: it }, "adTapped" to ph("asa_click_date"))
        if (source == null && details.isEmpty()) return null
        return JsonObject(mapOf("source" to JsonPrimitive(source ?: "Unknown"), "ads" to JsonPrimitive(source != null && !source.contains("organic", ignoreCase = true))) + details)
    }

    /** Customers and their spend per label, largest first; past `top` labels the rest count as "Other". */
    fun breakdown(list: List<JsonObject>, top: Int = 6, label: (JsonObject) -> String): List<JsonObject> {
        val groups = list.groupBy { label(it).ifEmpty { "Unknown" } }.map { (k, l) -> Triple(k, l.size, l.sumOf { it.num("spent") }) }
            .sortedWith(compareByDescending<Triple<String, Int, Double>> { it.second }.thenByDescending { it.third })
        val shown = if (groups.size <= top) groups else groups.take(top - 1) + Triple("Other", groups.drop(top - 1).sumOf { it.second }, groups.drop(top - 1).sumOf { it.third })
        return shown.map { (k, n, usd) -> o("label" to k, "customers" to n, "revenueUsd" to money(usd)) }
    }

    /** "teleprompter_recording_completed" → "Teleprompter recording completed"; screens read "Opened Editor". */
    fun eventLabel(event: String, screen: String = ""): String {
        if (event == "\$screen") return if (screen.isNotEmpty()) "Opened $screen" else "Changed screen"
        if (event == "\$exception") return "Exception"
        val text = event.removePrefix("\$").replace(Regex("[_.:-]+"), " ").trim().replace(Regex("(?i)\\b(mcp|api|ui|ai|url|asa|id)\\b")) { it.value.uppercase() }
        return text.replaceFirstChar { it.uppercase() }
    }
    fun notable(event: String) = event !in quiet

    /** One PostHog event: [time, event, session ID, app version, screen, properties, optional OS]. */
    private class Event(val at: Long, val name: String, val session: String, val version: String, val screen: String, val props: JsonObject?, val platform: String)
    private fun events(recent: JsonArray?) = recent.orEmpty().mapNotNull { it as? JsonArray }.filter { it.size >= 5 }.map { e ->
        Event(e[0].jsonPrimitive.longOrNull ?: 0L, e[1].jsonPrimitive.content, e[2].jsonPrimitive.contentOrNull.orEmpty(), e[3].jsonPrimitive.contentOrNull.orEmpty(),
            e[4].jsonPrimitive.contentOrNull.orEmpty(), e.getOrNull(5) as? JsonObject, (e.getOrNull(6) as? JsonPrimitive)?.contentOrNull.orEmpty())
    }
    private fun clock(ms: Long) = Instant.ofEpochMilli(ms).atOffset(ZoneOffset.UTC).toLocalTime().withNano(0).toString()

    /**
     * Their latest PostHog events as sessions, newest first (as the portrait's journey shows them). Events carry their session
     * ID; those without one join the session they fall in, or one of their own after 30 quiet minutes. Repeats of one event in a
     * row become one step ("Tool used ×12"), with up to four of its properties.
     */
    fun sessions(recent: JsonArray?, limit: Int, maxSteps: Int = 60): List<JsonObject> {
        class Session(val start: Long) { var end = start; var version = ""; var platform = ""; val events = mutableListOf<Event>() }
        val byId = linkedMapOf<String, Session>(); val loose = mutableListOf<Session>()
        for (e in events(recent).sortedBy { it.at }) {
            val s = (if (e.session.isNotEmpty()) byId[e.session] else (byId.values + loose).firstOrNull { e.at >= it.start && e.at <= it.end + 30 * 60_000 })
                ?: Session(e.at).also { if (e.session.isNotEmpty()) byId[e.session] = it else loose += it }
            s.events += e; s.end = maxOf(s.end, e.at); if (e.version.isNotEmpty()) s.version = e.version; if (e.platform.isNotEmpty()) s.platform = e.platform
        }
        return (byId.values + loose).sortedByDescending { it.start }.take(limit).map { s ->
            val screens = mutableListOf<String>()
            for (e in s.events) if (e.screen.isNotEmpty() && screens.lastOrNull() != e.screen) screens += e.screen
            val steps = mutableListOf<Triple<Event, Int, String>>()
            for (e in s.events) {
                val last = steps.lastOrNull()
                if (last != null && last.first.name == e.name && last.third == (if (e.name == "\$screen") e.screen else last.third)) steps[steps.size - 1] = Triple(last.first, last.second + 1, last.third)
                else steps += Triple(e, 1, if (e.name == "\$screen") e.screen else "")
            }
            o("start" to iso(s.start), "minutes" to ((s.end - s.start) / 60_000).takeIf { it > 0 }, "version" to s.version.ifEmpty { null }, "platform" to s.platform.takeIf { it.isNotEmpty() }?.let { platformLabels[normalizePlatform(it)] }, "events" to s.events.size,
                "failures" to s.events.count { failure.containsMatchIn(it.name) }.takeIf { it > 0 }, "screens" to screens.take(15),
                "steps" to steps.take(maxSteps).map { (e, n, screen) ->
                    val detail = e.props?.entries?.take(4)?.joinToString(" · ") { (k, v) -> "${k.replace('_', ' ')}: ${(v as? JsonPrimitive)?.contentOrNull ?: v}" }.orEmpty()
                    "${clock(e.at)} ${if (failure.containsMatchIn(e.name)) "FAILED " else ""}${eventLabel(e.name, screen)}${if (n > 1) " ×$n" else ""}${if (detail.isNotEmpty()) " ($detail)" else ""}"
                } + listOfNotNull(if (steps.size > maxSteps) "… ${steps.size - maxSteps} more steps" else null))
        }
    }

    private fun encode(text: String) = URLEncoder.encode(text, Charsets.UTF_8).replace("+", "%20")
    private fun quoted(id: String) = "\"${id.replace(Regex("[\"\\\\]"), "")}\""
    /** The customer's issues in Sentry: their user ID or rc_user_id tag is the RevenueCat ID. */
    fun sentryLink(id: String) = "$SENTRY/issues/?query=${encode("user.id:${quoted(id)} OR rc_user_id:${quoted(id)}")}&statsPeriod=90d"
    fun sentryIssueLink(issue: String, id: String) = if (issue.matches(Regex("[0-9]{1,20}"))) "$SENTRY/issues/$issue/?query=${encode("user.id:${quoted(id)} OR rc_user_id:${quoted(id)}")}" else null
    /** The customer's raw events in PostHog's SQL editor. */
    fun posthogLink(project: Long, persons: List<String>): String? {
        val ids = persons.filter { it.matches(Regex("[0-9a-f-]{36}")) }
        if (project <= 0 || ids.isEmpty()) return null
        val sql = "SELECT timestamp, event, properties.\$screen_name AS screen, properties.\$app_version AS version, properties\nFROM events\n" +
            "WHERE person_id IN (${ids.joinToString { "'$it'" }})\nORDER BY timestamp DESC\nLIMIT 1000"
        return "https://us.posthog.com/project/$project/sql?open_query=${encode(sql)}"
    }
}
