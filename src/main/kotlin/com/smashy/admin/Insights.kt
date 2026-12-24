package com.smashy.admin

import io.ktor.server.application.*
import io.ktor.server.routing.*
import kotlinx.serialization.json.*

/**
 * What the stores say about each app beside its log: App Store and Google Play reviews, and daily App Store rating
 * snapshots per platform and storefront; whether the public URLs of Coolify resources answer, checked from the host
 * every two minutes; and Apple Ads spend per campaign, ad group and keyword, joined with the customers it brought. Like
 * every app log import, the host timer collects them and hands them to the panel through its CLI; no store or ads
 * credentials enter the panel.
 */
class Insights(private val db: Store) {
    companion object {
        private val traffic = listOf("users", "newUsers", "sessions", "engagedSessions", "pageviews", "clicks", "storeClicks", "storeClickUsers")
        /** A website period, day or breakdown row without its probably automated part, as realVisits in web/src/lib/insights.ts; how many visitors that left out stays next to it. */
        private fun people(p: JsonObject): JsonObject {
            val a = p.child("automated") ?: return p
            val sessions = p.long("sessions") - a.long("sessions")
            // Google Analytics estimates its counts, so the parts can leave more engaged sessions than sessions.
            val rest = traffic.filter { it in p }.associateWith { k -> (p.long(k) - a.long(k)).coerceAtLeast(0).let { JsonPrimitive(if (k == "engagedSessions") minOf(it, sessions.coerceAtLeast(0)) else it) } }
            val seconds = p.num("avgDuration") * p.long("sessions") - a.num("avgDuration") * a.long("sessions")
            val duration = if ("avgDuration" in p) obj("avgDuration" to if (sessions > 0) round1((seconds / sessions).coerceAtLeast(0.0)) else 0.0) else JsonObject(emptyMap())
            return JsonObject(p - "automated" + rest + duration + obj("automatedVisitorsLeftOut" to a.long("users")) + if ("sessions" in p) obj("automatedSessionsLeftOut" to a.long("sessions")) else JsonObject(emptyMap()))
        }
        /** A site's analytics without probably automated visits, as withoutAutomated in web/src/lib/insights.ts. */
        fun withoutAutomated(site: JsonObject): JsonObject {
            fun each(key: String, change: (JsonElement) -> JsonElement) = site.child(key)?.let { by -> obj(key to JsonObject(by.mapValues { (_, v) -> change(v) })) } ?: JsonObject(emptyMap())
            // People are counted once per group, so a row can keep sessions when no visitors are left. Clicked links have no sessions.
            fun ranked(key: String, by: String) = each(key) { rows -> JsonArray(rows.jsonArray.map { it.jsonObject }.map { it to people(it) }.filter { (raw, real) -> "automated" !in raw || real.long(if ("sessions" in real) "sessions" else by) > 0 }.map { it.second }.sortedByDescending { it.long(by) }) }
            return JsonObject(site + each("summary") { people(it.jsonObject) } + obj("days" to site.list("days").map(::people)) + ranked("sources", "sessions") + ranked("countries", "users") +
                ranked("pages", "pageviews") + ranked("devices", "users") + ranked("clicks", "clicks"))
        }
        val reviewStores = setOf("app_store", "play")
        /** Platforms with an App Store rating: iPhone and iPad apps (ios) and Mac apps (mac) are rated separately. */
        val ratingPlatforms = setOf("ios", "mac")
        private val reviewId = Regex("[A-Za-z0-9._:-]{1,160}")
        private val day = Regex("\\d{4}-\\d{2}-\\d{2}")
        private val storefront = Regex("[a-z]{2}")
        /** App Store Connect names territories by ISO 3166-1 alpha-3 code (UKR, USA). */
        private val territory = Regex("[A-Z]{3}")
        private val language = Regex("[A-Za-z]{2,3}([_-][A-Za-z0-9]{2,8}){0,2}")
        private val versionName = Regex("[A-Za-z0-9._()+ -]{0,60}")
        private const val DAY = 86_400_000L
        /** How far back reviews are listed, and answered. */
        private const val REVIEW_DAYS = 180L
        private val resourceId = Regex("[a-zA-Z0-9]{1,64}")
        /** Failed checks in a row that open a URL incident, and certificate days left that open a certificate incident. */
        const val DOWN_AFTER = 3
        const val CERT_DAYS = 14
        /** Apple Ads report levels: a campaign's own totals, and its ad groups' and keywords'. */
        val adLevels = setOf("campaign", "adgroup", "keyword")
        private val currency = Regex("[A-Z]{3}")
        private val matchType = Regex("[A-Z_]{0,20}")
        private val adStatus = Regex("[A-Z_]{0,30}")
        private val countryCode = Regex("[A-Z]{2}")
        private val gaPropertyId = Regex("[0-9]{1,20}")
        private val gaSummaryRanges = listOf("7d", "prev7d", "30d", "90d")
        private val gaBreakdownRanges = listOf("30d", "90d")
    }

    init {
        // Reviews never carry the reviewer's name. App Store platform/version come from version-specific lists; Play reviews have no title.
        db.execute("CREATE TABLE IF NOT EXISTS app_reviews(app_id INTEGER NOT NULL REFERENCES apps(id) ON DELETE CASCADE, store TEXT NOT NULL, review_id TEXT NOT NULL, at INTEGER NOT NULL, rating INTEGER NOT NULL, title TEXT NOT NULL DEFAULT '', body TEXT NOT NULL DEFAULT '', territory TEXT NOT NULL DEFAULT '', language TEXT NOT NULL DEFAULT '', version TEXT NOT NULL DEFAULT '', responded INTEGER NOT NULL DEFAULT 0, updated INTEGER NOT NULL, PRIMARY KEY(app_id, store, review_id))")
        if ("platform" !in db.rows("PRAGMA table_info(app_reviews)").map { it.str("name") }) db.execute("ALTER TABLE app_reviews ADD COLUMN platform TEXT NOT NULL DEFAULT ''")
        db.execute("CREATE INDEX IF NOT EXISTS app_reviews_by_time ON app_reviews(at)")
        // Uptime checks of public URLs, kept seven days. Incidents are the monitoring table Features alerts from (same definition).
        db.execute("CREATE TABLE IF NOT EXISTS uptime_checks(uuid TEXT NOT NULL, at INTEGER NOT NULL, url TEXT NOT NULL, ok INTEGER NOT NULL, status INTEGER NOT NULL, ms INTEGER NOT NULL, cert_days INTEGER, error TEXT NOT NULL DEFAULT '', PRIMARY KEY(uuid, at))")
        db.execute("CREATE INDEX IF NOT EXISTS uptime_checks_by_time ON uptime_checks(at)")
        db.execute("CREATE TABLE IF NOT EXISTS incidents(id INTEGER PRIMARY KEY,uuid TEXT NOT NULL,at INTEGER NOT NULL,resolved INTEGER NOT NULL DEFAULT 0,detail TEXT NOT NULL,notified INTEGER NOT NULL DEFAULT 0)")
        // Apple Ads: per app and day, one row per campaign (ad group and keyword 0), ad group (keyword 0) and keyword.
        db.execute("CREATE TABLE IF NOT EXISTS app_ads(app_id INTEGER NOT NULL REFERENCES apps(id) ON DELETE CASCADE, day TEXT NOT NULL, level TEXT NOT NULL, campaign_id INTEGER NOT NULL, campaign TEXT NOT NULL DEFAULT '', ad_group_id INTEGER NOT NULL DEFAULT 0, ad_group TEXT NOT NULL DEFAULT '', keyword_id INTEGER NOT NULL DEFAULT 0, keyword TEXT NOT NULL DEFAULT '', match_type TEXT NOT NULL DEFAULT '', spend REAL NOT NULL, currency TEXT NOT NULL, impressions INTEGER NOT NULL, taps INTEGER NOT NULL, installs INTEGER NOT NULL, total_installs INTEGER NOT NULL, updated INTEGER NOT NULL, PRIMARY KEY(app_id, day, level, campaign_id, ad_group_id, keyword_id))")
        // What each Apple Ads campaign, ad group and keyword is now: status, daily budget (campaign) or bid, countries (campaign), match type (keyword).
        db.execute("CREATE TABLE IF NOT EXISTS app_ad_state(app_id INTEGER NOT NULL REFERENCES apps(id) ON DELETE CASCADE, level TEXT NOT NULL, campaign_id INTEGER NOT NULL, ad_group_id INTEGER NOT NULL DEFAULT 0, keyword_id INTEGER NOT NULL DEFAULT 0, name TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT '', amount REAL NOT NULL DEFAULT 0, currency TEXT NOT NULL DEFAULT '', countries TEXT NOT NULL DEFAULT '', match_type TEXT NOT NULL DEFAULT '', updated INTEGER NOT NULL, PRIMARY KEY(app_id, level, campaign_id, ad_group_id, keyword_id))")
        db.execute("CREATE TABLE IF NOT EXISTS app_ratings(app_id INTEGER NOT NULL REFERENCES apps(id) ON DELETE CASCADE, platform TEXT NOT NULL, country TEXT NOT NULL, day TEXT NOT NULL, rating REAL, count INTEGER NOT NULL, version TEXT NOT NULL DEFAULT '', version_rating REAL, version_count INTEGER NOT NULL DEFAULT 0, updated INTEGER NOT NULL, PRIMARY KEY(app_id, platform, country, day))")
        // Google Analytics 4 landing page traffic per app: period totals, daily series and breakdowns (sources, pages, countries, devices, outbound clicks).
        db.execute("CREATE TABLE IF NOT EXISTS app_website(app_id INTEGER PRIMARY KEY REFERENCES apps(id) ON DELETE CASCADE, property_id TEXT NOT NULL DEFAULT '', updated INTEGER NOT NULL, summary TEXT NOT NULL DEFAULT '{}', days TEXT NOT NULL DEFAULT '[]', sources TEXT NOT NULL DEFAULT '{}', pages TEXT NOT NULL DEFAULT '{}', countries TEXT NOT NULL DEFAULT '{}', devices TEXT NOT NULL DEFAULT '{}', clicks TEXT NOT NULL DEFAULT '{}')")
        // Google Analytics 4 traffic for standalone sites (such as the Table Tennis Bot site tt.smashyapps.com).
        db.execute("CREATE TABLE IF NOT EXISTS site_website(site TEXT PRIMARY KEY, property_id TEXT NOT NULL DEFAULT '', updated INTEGER NOT NULL, summary TEXT NOT NULL DEFAULT '{}', days TEXT NOT NULL DEFAULT '[]', sources TEXT NOT NULL DEFAULT '{}', pages TEXT NOT NULL DEFAULT '{}', countries TEXT NOT NULL DEFAULT '{}', devices TEXT NOT NULL DEFAULT '{}', clicks TEXT NOT NULL DEFAULT '{}')")
    }

    private fun stamp(kind: String) = db.setting("import_${kind}_at", System.currentTimeMillis().toString())
    private fun count(o: JsonObject, key: String) = ((o[key] as? JsonPrimitive)?.longOrNull ?: 0L).also { require(it in 0..1_000_000_000) { "Invalid $key." } }
    private fun stars(o: JsonObject, key: String) = (o[key] as? JsonPrimitive)?.takeIf { !it.isString }?.doubleOrNull?.also { require(it.isFinite() && it in 0.0..5.0) { "Invalid $key." } }

    /**
     * Reviews and App Store rating snapshots of one app. Reviews upsert by store and review ID, so a review that was edited
     * or answered is updated, and reviews the store no longer lists (Play lists only the last week's) stay as stored.
     * Ratings keep one snapshot per platform, storefront and day.
     */
    fun importReviews(value: JsonObject): Int {
        val appId = value.long("app"); db.requireApp(appId)
        val reviews = (value["reviews"] as? JsonArray).orEmpty().map { it.jsonObject }
        val ratings = (value["ratings"] as? JsonArray).orEmpty().map { it.jsonObject }
        require(reviews.size <= 5000 && ratings.size <= 200) { "Too many rows in one import." }
        val now = System.currentTimeMillis()
        stamp("reviews")
        return db.atomic {
            var rows = 0
            for (r in reviews) {
                val store = r.str("store"); val id = r.str("id"); val at = r.long("at"); val rating = r.long("rating")
                val platform = if (store == "play") "android" else r.str("platform")
                val place = r.str("territory").uppercase(); val lang = r.str("language"); val version = r.str("version").trim()
                if (store !in reviewStores || !reviewId.matches(id) || at !in 1..now + DAY || rating !in 1..5) continue
                if (platform !in setOf("", "ios", "mac", "android", "tvos", "visionos") || (store == "app_store" && platform == "android")) continue
                if ((place.isNotEmpty() && !territory.matches(place)) || (lang.isNotEmpty() && !language.matches(lang)) || !versionName.matches(version)) continue
                db.execute("INSERT INTO app_reviews(app_id,store,review_id,at,rating,title,body,territory,language,version,platform,responded,updated) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?) " +
                    "ON CONFLICT(app_id,store,review_id) DO UPDATE SET at=excluded.at, rating=excluded.rating, title=excluded.title, body=excluded.body, " +
                    listOf("territory", "language", "version", "platform").joinToString("") { "$it=CASE WHEN excluded.$it='' THEN app_reviews.$it ELSE excluded.$it END, " } + "responded=excluded.responded, updated=excluded.updated",
                    appId, store, id, at, rating, r.str("title").trim().take(300), r.str("body").trim().take(6000), place, lang, version, platform,
                    if ((r["responded"] as? JsonPrimitive)?.booleanOrNull == true) 1 else 0, now)
                rows++
            }
            for (r in ratings) {
                val date = r.str("day"); require(day.matches(date)) { "Invalid day." }
                val platform = r.str("platform"); val country = r.str("country"); val version = r.str("version").trim()
                if (platform !in ratingPlatforms || !storefront.matches(country) || !versionName.matches(version)) continue
                val total = count(r, "count"); val current = count(r, "versionCount")
                // An average without ratings behind it is the lookup's placeholder 0, not a rating.
                db.execute("INSERT INTO app_ratings(app_id,platform,country,day,rating,count,version,version_rating,version_count,updated) VALUES(?,?,?,?,?,?,?,?,?,?) " +
                    "ON CONFLICT(app_id,platform,country,day) DO UPDATE SET rating=excluded.rating, count=excluded.count, version=excluded.version, version_rating=excluded.version_rating, version_count=excluded.version_count, updated=excluded.updated",
                    appId, platform, country, date, stars(r, "rating")?.takeIf { total > 0 }, total, version, stars(r, "versionRating")?.takeIf { current > 0 }, current, now)
                rows++
            }
            rows
        }
    }

    /** One review by `<store>:<review id>`, as `reviews` lists it (the last 180 days), or null. */
    fun review(app: Long, key: String): JsonObject? {
        val store = key.substringBefore(':'); val id = key.substringAfter(':', "")
        return db.rows("SELECT app_id appId, store, review_id id, at, rating, title, body, territory, language, version, platform, responded FROM app_reviews WHERE app_id=? AND store=? AND review_id=? AND at>=?", app, store, id, System.currentTimeMillis() - REVIEW_DAYS * DAY)
            .firstOrNull()?.let { JsonObject(it + ("responded" to JsonPrimitive(it.long("responded") == 1L))) }
    }

    /**
     * Reviews of the last 180 days, newest first, and App Store rating snapshots of those days per platform and storefront.
     * `totals` counts all stored reviews per app and store, also those before the 180 days, for the growth chart.
     * `summary` combines each app's storefronts on the latest day per platform: counts add up and averages are weighted by them.
     */
    fun reviews(app: Long?): JsonObject {
        val filter = if (app == null) "" else "AND app_id=?"
        fun query(sql: String, since: Any) = if (app == null) db.rows(sql, since) else db.rows(sql, since, app)
        val reviews = query("SELECT app_id appId, store, review_id id, at, rating, title, body, territory, language, version, platform, responded FROM app_reviews WHERE at>=? $filter ORDER BY at DESC LIMIT 2000", System.currentTimeMillis() - REVIEW_DAYS * DAY)
            .map { JsonObject(it + ("responded" to JsonPrimitive(it.long("responded") == 1L))) }
        val ratings = query("SELECT app_id appId, platform, country, day, rating, count, version, version_rating versionRating, version_count versionCount FROM app_ratings WHERE day>=? $filter ORDER BY app_id, platform, day, country LIMIT 20000",
            java.time.LocalDate.now(java.time.ZoneOffset.UTC).minusDays(REVIEW_DAYS).toString())
        val summary = ratings.groupBy { it.long("appId") to it.str("platform") }.map { (key, rows) ->
            val latest = rows.maxOf { it.str("day") }; val today = rows.filter { it.str("day") == latest }
            fun weighted(rating: String, count: String): Double? {
                val total = today.sumOf { it.long(count) }
                return if (total == 0L) null else today.sumOf { ((it[rating] as? JsonPrimitive)?.doubleOrNull ?: 0.0) * it.long(count) } / total
            }
            // Apple repeats the all-time figures as the version's own until the owner resets the ratings, so equal counts say nothing about the version.
            val total = today.sumOf { it.long("count") }; val own = today.sumOf { it.long("versionCount") }.takeIf { it < total } ?: 0L
            obj("appId" to key.first, "platform" to key.second, "day" to latest, "count" to total, "rating" to weighted("rating", "count"),
                "version" to today.maxByOrNull { it.long("versionCount") }?.str("version").orEmpty(), "versionCount" to own, "versionRating" to if (own > 0) weighted("versionRating", "versionCount") else null,
                "countries" to today.map { it.str("country") })
        }
        val all = "SELECT app_id appId, store, COUNT(*) count FROM app_reviews ${if (app == null) "" else "WHERE app_id=?"} GROUP BY app_id, store"
        return obj("reviews" to reviews, "ratings" to ratings, "summary" to summary, "totals" to if (app == null) db.rows(all) else db.rows(all, app))
    }

    /**
     * One round of uptime checks from the host: per resource its first public https URL, whether it answered below HTTP 400,
     * the status, response time, days until its TLS certificate expires and why it failed. Three failed checks in a row open
     * an incident `url:<uuid>`, resolved by the next success; a certificate with fewer than 14 days left opens `cert:<uuid>`
     * once, resolved when it is renewed. The panel's monitoring loop sends the Telegram alerts for both.
     */
    fun importUptime(value: JsonObject): Int {
        val checks = (value["checks"] as? JsonArray).orEmpty().map { it.jsonObject }
        require(checks.size <= 500) { "Too many checks in one import." }
        val now = System.currentTimeMillis()
        stamp("uptime")
        return db.atomic {
            var rows = 0
            for (c in checks.sortedBy { it.long("at") }) {
                val uuid = c.str("uuid"); val url = c.str("url"); val at = c.long("at")
                if (!resourceId.matches(uuid) || safeLink(url)?.startsWith("https://") != true || url.length > 300 || at !in now - DAY..now + 300_000) continue
                val ok = (c["ok"] as? JsonPrimitive)?.booleanOrNull == true; val status = c.long("status"); val ms = c.long("ms")
                val certDays = (c["certDays"] as? JsonPrimitive)?.longOrNull
                require(status in 0..599 && ms in 0..600_000 && (certDays == null || certDays in -3650..3650)) { "Invalid uptime check." }
                val error = c.str("error").trim().take(200)
                db.execute("INSERT OR REPLACE INTO uptime_checks(uuid,at,url,ok,status,ms,cert_days,error) VALUES(?,?,?,?,?,?,?,?)", uuid, at, url, if (ok) 1 else 0, status, ms, certDays, error)
                rows++
                val label = c.str("name").trim().take(100).ifEmpty { url }.let { if (it == url) url else "$it ($url)" }
                fun open(key: String) = db.rows("SELECT id FROM incidents WHERE uuid=? AND resolved=0", key).isNotEmpty()
                val down = "url:$uuid"
                if (ok) db.execute("UPDATE incidents SET resolved=? WHERE uuid=? AND resolved=0", now, down)
                else {
                    val latest = db.rows("SELECT ok FROM uptime_checks WHERE uuid=? ORDER BY at DESC LIMIT $DOWN_AFTER", uuid)
                    if (latest.size == DOWN_AFTER && latest.all { it.long("ok") == 0L } && !open(down))
                        db.execute("INSERT INTO incidents(uuid,at,detail) VALUES(?,?,?)", down, now, "$label is not answering (${error.ifEmpty { "HTTP $status" }}) after $DOWN_AFTER checks in a row")
                }
                val cert = "cert:$uuid"
                if (certDays != null && certDays < CERT_DAYS && !open(cert))
                    db.execute("INSERT INTO incidents(uuid,at,detail) VALUES(?,?,?)", cert, now, "$label TLS certificate ${if (certDays < 0) "expired ${-certDays} days ago" else "expires in $certDays day${if (certDays == 1L) "" else "s"}"}")
                else if (certDays != null && certDays >= CERT_DAYS) db.execute("UPDATE incidents SET resolved=? WHERE uuid=? AND resolved=0", now, cert)
            }
            db.execute("DELETE FROM uptime_checks WHERE at<?", now - 7 * DAY)
            rows
        }
    }

    /**
     * Uptime of every checked URL over the last 24 hours, per resource: its URL, the last check (when, whether it answered,
     * its status, error and certificate days left), the share of checks that succeeded and the median response time of those.
     */
    fun uptime(): List<JsonObject> = db.rows("SELECT uuid, url, at, ok, status, ms, cert_days certDays, error FROM uptime_checks WHERE at>? ORDER BY uuid, at", System.currentTimeMillis() - DAY)
        .groupBy { it.str("uuid") }.map { (uuid, checks) ->
            val last = checks.last(); val fast = checks.filter { it.long("ok") == 1L }.map { it.long("ms") }.sorted()
            val median = if (fast.isEmpty()) null else if (fast.size % 2 == 1) fast[fast.size / 2] else (fast[fast.size / 2 - 1] + fast[fast.size / 2]) / 2
            obj("uuid" to uuid, "url" to last.str("url"), "lastCheck" to last.long("at"), "ok" to (last.long("ok") == 1L), "status" to last.long("status"), "error" to last.str("error"),
                "certDays" to last["certDays"], "checks" to checks.size, "succeeded" to fast.size, "successPct" to fast.size * 100.0 / checks.size, "medianMs" to median)
        }

    /**
     * Apple Ads reports of one app for the days `from` to `to`, which replace what was stored for those days (a keyword that
     * stopped spending disappears from Apple's report rather than reporting zero). Spend is in the campaign's currency;
     * `installs` are tap-through installs and `totalInstalls` include view-through ones. `entities`, when given, replace
     * what each campaign, ad group and keyword of the app is now (status, daily budget or bid, a campaign's countries, a
     * keyword's match type). The import ignores an entity that does not fit, and the spend import continues.
     */
    fun importAds(value: JsonObject): Int {
        val appId = value.long("app"); db.requireApp(appId)
        val from = value.str("from"); val to = value.str("to")
        require(day.matches(from) && day.matches(to) && from <= to && java.time.LocalDate.parse(from).plusDays(92) >= java.time.LocalDate.parse(to)) { "Invalid report window." }
        val rows = (value["rows"] as? JsonArray).orEmpty().map { it.jsonObject }
        require(rows.size <= 50_000) { "Too many rows in one import." }
        fun text(o: JsonObject, key: String) = o.str(key).trim().take(200)
        fun idsFit(level: String, campaign: Long, group: Long, keyword: Long) = level in adLevels && campaign > 0 && (level != "campaign") == (group > 0) && (level == "keyword") == (keyword > 0)
        fun amount(o: JsonObject, key: String) = (o[key] as? JsonPrimitive)?.takeIf { !it.isString }?.doubleOrNull
        val entities = (value["entities"] as? JsonArray)?.mapNotNull { it as? JsonObject }?.take(20_000)
        val now = System.currentTimeMillis()
        stamp("ads")
        return db.atomic {
            if (entities != null) {
                db.execute("DELETE FROM app_ad_state WHERE app_id=?", appId)
                for (e in entities) {
                    val level = e.str("level"); val campaign = e.long("campaignId"); val group = e.long("adGroupId"); val keyword = e.long("keywordId")
                    val status = e.str("status").uppercase(); val amount = amount(e, "amount") ?: 0.0; val code = e.str("currency").uppercase()
                    val countries = (e["countries"] as? JsonArray).orEmpty().map { (it as? JsonPrimitive)?.contentOrNull.orEmpty().uppercase() }
                    if (!idsFit(level, campaign, group, keyword) || !adStatus.matches(status) || !amount.isFinite() || amount !in 0.0..10_000_000.0 || (code.isNotEmpty() && !currency.matches(code)) ||
                        countries.size > 250 || !countries.all { countryCode.matches(it) } || !matchType.matches(e.str("matchType"))) continue
                    db.execute("INSERT OR REPLACE INTO app_ad_state(app_id,level,campaign_id,ad_group_id,keyword_id,name,status,amount,currency,countries,match_type,updated) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
                        appId, level, campaign, group, keyword, text(e, "name"), status, amount, code, countries.joinToString(","), e.str("matchType"), now)
                }
            }
            db.execute("DELETE FROM app_ads WHERE app_id=? AND day>=? AND day<=?", appId, from, to)
            var stored = 0
            for (r in rows) {
                val date = r.str("day"); val level = r.str("level"); val campaign = r.long("campaignId"); val group = r.long("adGroupId"); val keyword = r.long("keywordId")
                require(day.matches(date)) { "Invalid day." }
                if (date !in from..to || !idsFit(level, campaign, group, keyword) || !matchType.matches(r.str("matchType"))) continue
                val spend = amount(r, "spend") ?: -1.0
                require(spend.isFinite() && spend in 0.0..10_000_000.0) { "Invalid spend." }
                val code = r.str("currency").uppercase(); require(currency.matches(code)) { "Invalid currency." }
                db.execute("INSERT OR REPLACE INTO app_ads(app_id,day,level,campaign_id,campaign,ad_group_id,ad_group,keyword_id,keyword,match_type,spend,currency,impressions,taps,installs,total_installs,updated) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                    appId, date, level, campaign, text(r, "campaign"), group, text(r, "adGroup"), keyword, text(r, "keyword"), r.str("matchType"), spend, code,
                    count(r, "impressions"), count(r, "taps"), count(r, "installs"), count(r, "totalInstalls"), now)
                stored++
            }
            stored
        }
    }

    /** What a customer's Apple Ads attribution says: campaign, ad group and keyword as names (RevenueCat) or IDs (PostHog), lowercased. */
    private class Attributed(val campaign: Set<String>, val adGroup: Set<String>, val keyword: Set<String>, val trial: Boolean, val paying: Boolean, val spent: Double)

    /**
     * An app's Apple Ads spend: campaign-level days of the last 180 days, newest first, and per campaign, ad group and keyword
     * its totals over the last `days` days (every imported day when null) with the customers it brought, and what it is now
     * (status, daily budget or bid, a campaign's countries). Every campaign, ad group and keyword the last import listed
     * shows, with zero totals when it delivered nothing in the window. Today is not over, so with `days` a comparison
     * uses full days: `previous.compared` adds up the spend and installs of the `days` days that end yesterday, `previous`
     * those of the same number of days before, and it says whether the import covers all of those days.
     * Customers are matched by RevenueCat's Apple Search Ads attributes (`$campaign`, `$adGroup`, `$keyword`: names) or the
     * PostHog person properties `asa_campaign_id`, `asa_ad_group_id`, `asa_keyword_id` (IDs). Only customers first seen since
     * the window's first day (or the first imported ad day) count, so spend and customers cover the same period.
     * Trials are customers who started one (RevenueCat event or status), paying customers spent money, and revenue adds up
     * their RevenueCat spend in USD; cost per trial and per paying customer divide the spend (in the ads currency) by them.
     */
    fun ads(app: Long, days: Int? = null): JsonObject {
        db.requireApp(app)
        require(days == null || days in 1..3650) { "Invalid days." }
        val customerCounts = obj("attributed" to 0, "sinceFirstAdDay" to 0, "matched" to 0)
        val imported = db.rows("SELECT MIN(day) day, MAX(updated) updated FROM app_ads WHERE app_id=?", app).first()
        val states = db.rows("SELECT level, campaign_id campaignId, ad_group_id adGroupId, keyword_id keywordId, name, status, amount, currency, countries, match_type matchType, updated FROM app_ad_state WHERE app_id=?", app)
        val earliest = imported.str("day").ifEmpty { null }
        if (earliest == null && states.isEmpty()) return obj("since" to null, "rangeDays" to days, "updated" to null, "currency" to null, "revenueCurrency" to "USD",
            "days" to emptyList<String>(), "campaigns" to emptyList<String>(), "adGroups" to emptyList<String>(), "keywords" to emptyList<String>(), "customers" to customerCounts)
        val today = java.time.LocalDate.now(java.time.ZoneOffset.UTC)
        val from = days?.let { today.minusDays(it - 1L).toString() }
        val since = listOfNotNull(earliest, from).maxOrNull()
        val select = "SELECT day, level, campaign_id campaignId, campaign, ad_group_id adGroupId, ad_group adGroup, keyword_id keywordId, keyword, match_type matchType, spend, currency, impressions, taps, installs, total_installs totalInstalls FROM app_ads WHERE app_id=?"
        val rows = db.rows("$select AND day>=? ORDER BY day LIMIT 200000", app, since ?: "")
        val start = since?.let { java.time.LocalDate.parse(it).atStartOfDay(java.time.ZoneOffset.UTC).toInstant().toEpochMilli() } ?: 0L
        val trials = db.rows("SELECT customer, COUNT(*) n FROM app_customer_events WHERE app_id=? AND kind='trial' GROUP BY customer", app).associate { it.str("customer") to it.long("n") }
        fun parse(text: String) = text.takeIf { it.isNotEmpty() }?.let { runCatching { Json.parseToJsonElement(it).jsonObject }.getOrNull() }
        var attributed = 0
        val customers = db.rows("SELECT customer, status, spent, revenuecat, posthog FROM app_customers WHERE app_id=?", app).mapNotNull { c ->
            val rc = parse(c.str("revenuecat")); val ph = parse(c.str("posthog"))
            val none = JsonObject(emptyMap()); val attributes = rc?.get("attributes") as? JsonObject ?: none; val properties = ph?.get("properties") as? JsonObject ?: none
            fun keys(vararg values: String?) = values.mapNotNull { it?.trim()?.lowercase()?.takeIf { v -> v.isNotEmpty() && v != "null" } }.toSet()
            val campaign = keys(attributes.str("\$campaign"), properties.str("asa_campaign_id"))
            if (campaign.isEmpty()) return@mapNotNull null
            attributed++
            val first = seenAt(rc?.long("firstSeen")).takeIf { it > 0 } ?: seenAt(ph?.long("firstSeen"))
            if (first in 1 until start) return@mapNotNull null
            val spent = (c["spent"] as? JsonPrimitive)?.doubleOrNull ?: 0.0
            Attributed(campaign, keys(attributes.str("\$adGroup"), properties.str("asa_ad_group_id")), keys(attributes.str("\$keyword"), properties.str("asa_keyword_id")),
                // A long free offer leads to no payment, so it is no trial, though the store reports it as one. A real trial before it still counts.
                (trials[c.str("customer")] ?: 0L) > rc?.list("subscriptions").orEmpty().count(Portrait::freeOffer) || Portrait.inTrial(obj("status" to c.str("status"), "revenuecat" to rc)), spent > 0, spent)
        }
        fun inCampaign(a: Attributed, r: JsonObject) = r.long("campaignId").toString() in a.campaign || r.str("campaign").lowercase() in a.campaign
        fun inAdGroup(a: Attributed, r: JsonObject) = inCampaign(a, r) && (r.long("adGroupId").toString() in a.adGroup || r.str("adGroup").lowercase() in a.adGroup)
        fun onKeyword(a: Attributed, r: JsonObject) = inCampaign(a, r) && (r.long("keywordId").toString() in a.keyword || (inAdGroup(a, r) && r.str("keyword").lowercase() in a.keyword))
        val matched = mutableSetOf<Attributed>()
        val ids = listOf("campaignId", "adGroupId", "keywordId")
        fun key(r: JsonObject) = ids.map { r.long(it) }
        val stateBy = states.groupBy { it.str("level") }.mapValues { (_, list) -> list.associateBy(::key) }
        fun name(level: String, k: List<Long>) = stateBy[level]?.get(k)?.str("name").orEmpty()
        // Full days only: `days` days that end yesterday, and as many before them; complete only when the import reaches back that far.
        val full = days?.let { today.minusDays(it.toLong()).toString() }
        val before = days?.let { today.minusDays(2L * it).toString() }
        // Each level imports on its own (a campaign's keyword report can start later), so each level is complete on its own.
        val firstDay = if (before == null) emptyMap() else db.rows("SELECT level, MIN(day) day FROM app_ads WHERE app_id=? GROUP BY level", app).associate { it.str("level") to it.str("day") }
        fun complete(level: String) = before != null && firstDay[level]?.let { it <= before } == true
        fun delivery(first: String?, end: String?) = if (first == null || end == null) emptyMap() else db.rows("SELECT level, campaign_id campaignId, ad_group_id adGroupId, keyword_id keywordId, SUM(spend) spend, SUM(installs) installs FROM app_ads WHERE app_id=? AND day>=? AND day<? GROUP BY level, campaign_id, ad_group_id, keyword_id", app, first, end)
            .groupBy { it.str("level") }.mapValues { (_, list) -> list.associateBy(::key) }
        val prior = delivery(before, full); val compared = delivery(full, today.toString())
        fun sums(rows: Collection<JsonObject>) = obj("spend" to money(rows.sumOf { it.num("spend") }), "installs" to rows.sumOf { it.long("installs") })
        fun previousOf(level: String, k: List<Long>) = JsonObject(sums(listOfNotNull(prior[level]?.get(k))) + ("compared" to sums(listOfNotNull(compared[level]?.get(k)))))
        /**
         * Totals per campaign, ad group or keyword: those with rows in the window, and those the last import listed (zero totals).
         * Names come from the newest row, or from the listed state when there is none.
         */
        fun totals(level: String, idKeys: List<String>, names: List<String>, match: (Attributed, JsonObject) -> Boolean): List<JsonObject> {
            val delivered = rows.filter { it.str("level") == level }.groupBy(::key)
            val listed = stateBy[level].orEmpty()
            return (delivered.keys + listed.keys).map { k ->
                val group = delivered[k].orEmpty(); val state = listed[k]
                val latest = group.lastOrNull() ?: obj("campaignId" to k[0], "adGroupId" to k[1], "keywordId" to k[2], "campaign" to name("campaign", listOf(k[0], 0L, 0L)),
                    "adGroup" to name("adgroup", listOf(k[0], k[1], 0L)), "keyword" to state?.str("name").orEmpty(), "matchType" to state?.str("matchType").orEmpty(), "currency" to state?.str("currency").orEmpty())
                val spend = group.sumOf { it["spend"]!!.jsonPrimitive.double }
                val mine = customers.filter { match(it, latest) }; matched += mine
                val trial = mine.count { it.trial }; val paying = mine.count { it.paying }
                val countries = if (level == "campaign") obj("countries" to state?.str("countries").orEmpty().split(",").filter { it.isNotEmpty() }) else emptyMap()
                JsonObject(idKeys.associateWith { latest[it]!! } + names.associateWith { latest[it] ?: JsonPrimitive("") } + countries + obj(
                    "status" to state?.str("status")?.ifEmpty { null }, (if (level == "campaign") "dailyBudget" else "bid") to state?.get("amount"),
                    "amountCurrency" to state?.str("currency")?.ifEmpty { null },
                    "firstDay" to group.firstOrNull()?.str("day"), "lastDay" to group.lastOrNull()?.str("day"), "spend" to money(spend), "currency" to latest.str("currency"),
                    "impressions" to group.sumOf { it.long("impressions") }, "taps" to group.sumOf { it.long("taps") }, "installs" to group.sumOf { it.long("installs") }, "totalInstalls" to group.sumOf { it.long("totalInstalls") },
                    "customers" to mine.size, "trials" to trial, "paying" to paying, "revenue" to money(mine.sumOf { it.spent }),
                    "costPerTrial" to if (trial > 0) money(spend / trial) else null, "costPerPaying" to if (paying > 0) money(spend / paying) else null,
                    "previous" to if (complete(level)) previousOf(level, k) else null))
            }.sortedByDescending { it["spend"]!!.jsonPrimitive.double }
        }
        val campaigns = totals("campaign", ids.take(1), listOf("campaign"), ::inCampaign)
        val groups = totals("adgroup", ids.take(2), listOf("campaign", "adGroup"), ::inAdGroup)
        val keywords = totals("keyword", ids, listOf("campaign", "adGroup", "keyword", "matchType"), ::onKeyword)
        val daily = db.rows("$select AND level='campaign' AND day>=? ORDER BY day DESC", app, today.minusDays(180).toString())
            .map { JsonObject(it.filterKeys { k -> k !in setOf("level", "adGroupId", "adGroup", "keywordId", "keyword", "matchType") }) }
        val previous = if (before == null) null else JsonObject(sums(prior["campaign"].orEmpty().values) + obj("complete" to complete("campaign"), "compared" to sums(compared["campaign"].orEmpty().values)))
        val updated = maxOf(imported.long("updated"), states.maxOfOrNull { it.long("updated") } ?: 0L).takeIf { it > 0 }
        return obj("since" to since, "rangeDays" to days, "updated" to updated, "currency" to (rows.lastOrNull()?.str("currency") ?: states.firstOrNull()?.str("currency")?.ifEmpty { null }),
            "revenueCurrency" to "USD", "previous" to previous, "days" to daily, "campaigns" to campaigns, "adGroups" to groups, "keywords" to keywords,
            "customers" to obj("attributed" to attributed, "sinceFirstAdDay" to customers.size, "matched" to matched.size))
    }

    private fun duration(o: JsonObject, key: String): Double {
        val v = (o[key] as? JsonPrimitive)?.takeIf { !it.isString }?.doubleOrNull ?: 0.0
        require(v.isFinite() && v in 0.0..86_400.0) { "Invalid $key." }
        return Math.round(v * 10.0) / 10.0
    }

    /** The figures of a period or day. The store figures count the people who clicked a link to the app's store pages once each; the clicks per link count someone on two links twice. */
    private fun websitePeriod(o: JsonObject): JsonObject = JsonObject(obj("avgDuration" to 0.0) + traffic(o, "users", "newUsers", "sessions", "engagedSessions", "pageviews",
        *listOf("storeClicks", "storeClickUsers").filter { "storeClicks" in o }.toTypedArray()))

    /** The figures of a row, with the same figures of its probably automated part when the import marked one. */
    private fun traffic(r: JsonObject, vararg keys: String): JsonObject = JsonObject(keys.associateWith { JsonPrimitive(count(r, it)) } +
        (if ("avgDuration" in r) obj("avgDuration" to duration(r, "avgDuration")) else emptyMap()) + (r.child("automated")?.let { obj("automated" to traffic(it, *keys)) } ?: emptyMap()))

    private data class ValidWebsite(val property: String, val summary: JsonObject, val days: List<JsonObject>, val sources: JsonObject, val pages: JsonObject, val countries: JsonObject, val devices: JsonObject, val clicks: JsonObject)

    private fun validateWebsite(value: JsonObject): ValidWebsite {
        val property = value.str("propertyId").trim()
        require(gaPropertyId.matches(property)) { "Invalid Google Analytics property ID." }
        val rawSummary = value["summary"] as? JsonObject ?: JsonObject(emptyMap())
        val summary = buildJsonObject {
            for (k in gaSummaryRanges) (rawSummary[k] as? JsonObject)?.let { put(k, websitePeriod(it)) }
        }
        val rawDays = (value["days"] as? JsonArray).orEmpty().map { it.jsonObject }
        require(rawDays.size <= 120) { "Too many days in one import." }
        val days = rawDays.map { d ->
            val date = d.str("day"); require(day.matches(date)) { "Invalid day." }
            JsonObject(obj("day" to date) + websitePeriod(d))
        }.sortedBy { it.str("day") }
        fun breakdown(key: String, max: Int, shape: (JsonObject) -> JsonObject?): JsonObject {
            val map = value[key] as? JsonObject ?: return JsonObject(emptyMap())
            return buildJsonObject {
                for (range in gaBreakdownRanges) {
                    val items = (map[range] as? JsonArray).orEmpty().map { it.jsonObject }
                    require(items.size <= max * 2) { "Too many $key rows." }
                    put(range, JsonArray(items.mapNotNull(shape).take(max)))
                }
            }
        }
        val sources = breakdown("sources", 50) { r ->
            val channel = r.str("channel").trim().take(80); val sm = r.str("sourceMedium").trim().take(160)
            if (channel.isEmpty() && sm.isEmpty()) null
            else JsonObject(obj("channel" to channel, "sourceMedium" to sm) + traffic(r, "users", "sessions", "engagedSessions"))
        }
        val pages = breakdown("pages", 50) { r ->
            val path = r.str("path").trim().take(240)
            if (path.isEmpty()) null
            else JsonObject(obj("path" to path) + traffic(r, "users", "pageviews", "sessions", "engagedSessions"))
        }
        val countries = breakdown("countries", 30) { r ->
            val code = r.str("country").trim().uppercase().take(12)
            if (code.isEmpty()) null else JsonObject(obj("country" to code) + traffic(r, "users", "sessions"))
        }
        val devices = breakdown("devices", 10) { r ->
            val dev = r.str("device").trim().lowercase().take(40)
            if (dev.isEmpty()) null else JsonObject(obj("device" to dev) + traffic(r, "users", "sessions"))
        }
        val clicks = breakdown("clicks", 30) { r ->
            val link = safeLink(r.str("url").trim())?.take(300) ?: return@breakdown null
            JsonObject(obj("url" to link) + traffic(r, "clicks", "users"))
        }
        return ValidWebsite(property, summary, days, sources, pages, countries, devices, clicks)
    }

    /**
     * Google Analytics 4 landing page snapshot for one app: deduplicated period totals (7d, prev7d, 30d, 90d), daily series
     * over 90 days, and 30d/90d breakdowns of traffic sources, top pages, countries, devices and outbound link clicks.
     */
    fun importWebsite(value: JsonObject): Int {
        val appId = value.long("app"); db.requireApp(appId)
        val w = validateWebsite(value)
        val now = System.currentTimeMillis()
        stamp("website")
        db.atomic {
            db.execute("INSERT INTO app_website(app_id,property_id,updated,summary,days,sources,pages,countries,devices,clicks) VALUES(?,?,?,?,?,?,?,?,?,?) " +
                "ON CONFLICT(app_id) DO UPDATE SET property_id=excluded.property_id, updated=excluded.updated, summary=excluded.summary, days=excluded.days, sources=excluded.sources, pages=excluded.pages, countries=excluded.countries, devices=excluded.devices, clicks=excluded.clicks",
                appId, w.property, now, w.summary.toString(), JsonArray(w.days).toString(), w.sources.toString(), w.pages.toString(), w.countries.toString(), w.devices.toString(), w.clicks.toString())
            // Persist auto-discovered property ID when the app did not have one configured yet.
            db.execute("UPDATE apps SET ga_property_id=? WHERE id=? AND ga_property_id=''", w.property, appId)
        }
        return w.days.size
    }

    /** Google Analytics 4 snapshot for a standalone site (such as `tennis-bot` for tt.smashyapps.com). */
    fun importSiteWebsite(value: JsonObject): Int {
        val site = value.str("site").trim().lowercase()
        require(site.matches(Regex("[a-z0-9-]{1,40}"))) { "Invalid site key." }
        val w = validateWebsite(value)
        val now = System.currentTimeMillis()
        db.execute("INSERT INTO site_website(site,property_id,updated,summary,days,sources,pages,countries,devices,clicks) VALUES(?,?,?,?,?,?,?,?,?,?) " +
            "ON CONFLICT(site) DO UPDATE SET property_id=excluded.property_id, updated=excluded.updated, summary=excluded.summary, days=excluded.days, sources=excluded.sources, pages=excluded.pages, countries=excluded.countries, devices=excluded.devices, clicks=excluded.clicks",
            site, w.property, now, w.summary.toString(), JsonArray(w.days).toString(), w.sources.toString(), w.pages.toString(), w.countries.toString(), w.devices.toString(), w.clicks.toString())
        return w.days.size
    }

    private fun parseJson(text: String, fallback: JsonElement): JsonElement = text.takeIf { it.isNotEmpty() }?.let { runCatching { Json.parseToJsonElement(it) }.getOrNull() } ?: fallback

    private fun shapeWebsiteRow(r: JsonObject, extra: Pair<String, Any?>) = obj(
        extra, "propertyId" to r.str("propertyId"), "updated" to r.long("updated"),
        "summary" to parseJson(r.str("summary"), JsonObject(emptyMap())),
        "days" to parseJson(r.str("days"), JsonArray(emptyList())),
        "sources" to parseJson(r.str("sources"), JsonObject(emptyMap())),
        "pages" to parseJson(r.str("pages"), JsonObject(emptyMap())),
        "countries" to parseJson(r.str("countries"), JsonObject(emptyMap())),
        "devices" to parseJson(r.str("devices"), JsonObject(emptyMap())),
        "clicks" to parseJson(r.str("clicks"), JsonObject(emptyMap())))

    private fun emptyWebsite(extra: Pair<String, Any?>) = obj(
        extra, "propertyId" to "", "updated" to 0, "summary" to JsonObject(emptyMap()), "days" to JsonArray(emptyList()),
        "sources" to JsonObject(emptyMap()), "pages" to JsonObject(emptyMap()), "countries" to JsonObject(emptyMap()), "devices" to JsonObject(emptyMap()), "clicks" to JsonObject(emptyMap()))

    /** Website traffic overview for all apps with GA4 data: period summaries, daily trend and outbound clicks. */
    fun websiteOverview(): JsonObject = obj("apps" to db.rows("SELECT app_id appId, property_id propertyId, updated, summary, days, clicks FROM app_website ORDER BY app_id").map { r ->
        obj("appId" to r.long("appId"), "propertyId" to r.str("propertyId"), "updated" to r.long("updated"),
            "summary" to parseJson(r.str("summary"), JsonObject(emptyMap())),
            "days" to parseJson(r.str("days"), JsonArray(emptyList())),
            "clicks" to parseJson(r.str("clicks"), JsonObject(emptyMap())))
    })

    /** Full GA4 landing page analytics for one app (empty shape when nothing has been imported yet). */
    fun website(app: Long): JsonObject {
        db.requireApp(app)
        val r = db.rows("SELECT app_id appId, property_id propertyId, updated, summary, days, sources, pages, countries, devices, clicks FROM app_website WHERE app_id=?", app).firstOrNull()
            ?: return emptyWebsite("appId" to app)
        return shapeWebsiteRow(r, "appId" to r.long("appId"))
    }

    /** Full GA4 analytics for a standalone site (such as `tennis-bot`). */
    fun siteWebsite(site: String): JsonObject {
        val r = db.rows("SELECT site, property_id propertyId, updated, summary, days, sources, pages, countries, devices, clicks FROM site_website WHERE site=?", site).firstOrNull()
            ?: return emptyWebsite("site" to site)
        return shapeWebsiteRow(r, "site" to r.str("site"))
    }
}

fun Route.insightRoutes(insights: Insights) {
    fun ApplicationCall.app(): Long? = request.queryParameters["app"]?.let { it.toLongOrNull() ?: throw IllegalArgumentException("Invalid app.") }
    // Part of the app log: members may read them.
    get("/api/reviews") { call.json(insights.reviews(call.app())) }
    get("/api/website") { val app = call.app(); call.json(if (app == null) insights.websiteOverview() else insights.website(app)) }
    // Owner and admins: members are not allowed this route.
    get("/api/ads") {
        val days = call.request.queryParameters["days"]?.let { it.toIntOrNull() ?: throw IllegalArgumentException("Invalid days.") }
        call.json(insights.ads(call.app() ?: throw IllegalArgumentException("Choose an app."), days))
    }
}
