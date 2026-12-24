package com.smashy.admin

import io.ktor.client.request.*
import io.ktor.client.statement.bodyAsText
import io.ktor.http.*
import io.ktor.server.testing.testApplication
import kotlinx.serialization.json.*
import org.junit.jupiter.api.Test
import kotlin.test.*

class InsightsTest {
    private val ownerPassword = "owner password for test only"
    private val memberPassword = "partner password for tests"
    private class Projects : ProjectControl {
        override suspend fun projects(force: Boolean) = obj("resources" to emptyList<String>(), "groups" to emptyList<String>())
        override suspend fun action(uuid: String, action: String) {}
        override suspend fun logs(uuid: String, container: String) = ""
    }
    private class Bot : BotControl, Notifier {
        var alerts = mutableListOf<String>()
        override suspend fun overview() = obj(); override suspend fun decide(id: Long, decision: String) = obj()
        override suspend fun backup() = byteArrayOf(); override suspend fun send(text: String) { alerts += text }
    }
    private fun captions(log: AppLog) = log.apps().first { it.str("name") == "Captions Bro" }.long("id")
    private val today get() = java.time.LocalDate.now(java.time.ZoneOffset.UTC).toString()
    private fun review(store: String, id: String, at: Long, rating: Int, vararg extra: Pair<String, Any?>) = obj("store" to store, "id" to id, "at" to at, "rating" to rating, *extra)

    @Test fun `reviews upsert by store and id and ratings keep a daily snapshot per storefront`() {
        Store(":memory:").use { db ->
            val log = AppLog(db, seedApps = true); val insights = Insights(db); val app = captions(log); val now = System.currentTimeMillis()
            db.setting("import_reviews_at", "1")
            val first = insights.importReviews(obj("app" to app, "reviews" to listOf(
                review("app_store", "00000193-9512-c803", now - 86_400_000, 5, "title" to " Great ", "body" to "Love the captions", "territory" to "ukr", "platform" to "mac", "version" to "1.11", "responded" to false),
                review("play", "gp:AOqpTOE", now - 3_600_000, 2, "body" to "Export crashes", "language" to "uk", "version" to "0.1.18", "responded" to true),
                // Rejected rows: unknown store, no stars, a date far in the future, an ID with spaces, an old review outside the read window.
                review("amazon", "x1", now, 5), review("play", "x2", now, 0), review("play", "x3", now + 3 * 86_400_000, 4), review("play", "bad id", now, 4),
                review("play", "old", now - 200L * 86_400_000, 3, "body" to "Long ago"),
            ), "ratings" to listOf(
                obj("platform" to "ios", "country" to "us", "day" to today, "rating" to 4.5, "count" to 10, "version" to "1.11", "versionRating" to 4.0, "versionCount" to 2),
                obj("platform" to "ios", "country" to "ua", "day" to today, "rating" to 5, "count" to 30, "version" to "1.11", "versionRating" to 5, "versionCount" to 6),
                obj("platform" to "mac", "country" to "us", "day" to today, "rating" to 0, "count" to 0, "version" to "1.11", "versionRating" to 0, "versionCount" to 0),
                obj("platform" to "android", "country" to "us", "day" to today, "rating" to 4, "count" to 1),
            )))
            assertEquals(6, first)
            assertTrue(log.importTimes().long("reviews") > now - 60_000)
            // An edited review and a new developer response update in place; the version survives an import that lacks it.
            insights.importReviews(obj("app" to app, "reviews" to listOf(review("play", "gp:AOqpTOE", now - 1_000, 3, "body" to "Export works now", "responded" to true)),
                "ratings" to listOf(obj("platform" to "ios", "country" to "us", "day" to today, "rating" to 4.6, "count" to 11, "version" to "1.12", "versionRating" to 5, "versionCount" to 1))))
            val data = insights.reviews(app)
            val reviews = data["reviews"]!!.jsonArray.map { it.jsonObject }
            assertEquals(listOf("gp:AOqpTOE", "00000193-9512-c803"), reviews.map { it.str("id") })
            val play = reviews.first()
            assertEquals(listOf(3L, "Export works now", "0.1.18", "uk", JsonPrimitive(true)), listOf(play.long("rating"), play.str("body"), play.str("version"), play.str("language"), play["responded"]))
            val apple = reviews.last()
            assertEquals(listOf("Great", "UKR", "app_store", JsonPrimitive(false)), listOf(apple.str("title"), apple.str("territory"), apple.str("store"), apple["responded"]))
            assertEquals("android", play.str("platform"))
            assertEquals("mac", apple.str("platform"))
            assertEquals("1.11", apple.str("version"))
            // A legacy import without details must not erase the version match.
            insights.importReviews(obj("app" to app, "reviews" to listOf(review("app_store", apple.str("id"), now, 5))))
            assertEquals("mac", insights.review(app, "app_store:${apple.str("id")}")!!.str("platform"))
            assertEquals(1, db.rows("SELECT * FROM app_reviews WHERE review_id='old'").size)
            // The totals also count the reviews before the 180 days.
            assertEquals(mapOf("app_store" to 1L, "play" to 2L), data.list("totals").associate { it.str("store") to it.long("count") })
            assertEquals(0, insights.reviews(app + 1000).list("totals").size); assertEquals(2, insights.reviews(null).list("totals").size)
            val ratings = data["ratings"]!!.jsonArray.map { it.jsonObject }
            assertEquals(3, ratings.size)
            assertEquals(JsonNull, ratings.first { it.str("platform") == "mac" }["rating"])
            val ios = data["summary"]!!.jsonArray.map { it.jsonObject }.first { it.str("platform") == "ios" }
            assertEquals(41L, ios.long("count")); assertEquals((4.6 * 11 + 5 * 30) / 41, ios["rating"]!!.jsonPrimitive.double, 1e-9)
            assertEquals(7L, ios.long("versionCount")); assertEquals("1.11", ios.str("version")); assertEquals(today, ios.str("day"))
            assertEquals(JsonNull, data["summary"]!!.jsonArray.map { it.jsonObject }.first { it.str("platform") == "mac" }["rating"])
            // Without a reset, Apple gives the all-time figures as the version's own: they say nothing about the version.
            insights.importReviews(obj("app" to app, "ratings" to listOf("us", "ua").map { obj("platform" to "ios", "country" to it, "day" to today, "rating" to 4.5, "count" to 10, "version" to "1.12", "versionRating" to 4.5, "versionCount" to 10) }))
            val same = insights.reviews(app).list("summary").first { it.str("platform") == "ios" }
            assertEquals(20L, same.long("count")); assertEquals(0L, same.long("versionCount")); assertEquals(JsonNull, same["versionRating"])
            assertEquals(0, insights.reviews(app + 1000)["reviews"]!!.jsonArray.size)
            assertFailsWith<NoSuchElementException> { insights.importReviews(obj("app" to 9999, "reviews" to emptyList<String>())) }
            assertFailsWith<IllegalArgumentException> { insights.importReviews(obj("app" to app, "ratings" to listOf(obj("platform" to "ios", "country" to "us", "day" to "today")))) }
            assertFailsWith<IllegalArgumentException> { insights.importReviews(obj("app" to app, "ratings" to listOf(obj("platform" to "ios", "country" to "us", "day" to today, "rating" to 7, "count" to 1)))) }
            // Deleting an app removes its reviews and ratings.
            log.delete(app); assertTrue(db.rows("SELECT * FROM app_reviews").isEmpty()); assertTrue(db.rows("SELECT * FROM app_ratings").isEmpty())
        }
    }

    @Test fun `uptime checks open an incident after three failures, resolve it on success and warn once about certificates`() = kotlinx.coroutines.runBlocking {
        val dir = java.nio.file.Files.createTempDirectory("uptime-test")
        try { Store(":memory:").use { db ->
            val bot = Bot(); val features = Features(db, Projects(), bot, Backups(db, Vault(ByteArray(32) { 2 }), dir), notifier = bot); val insights = features.insights
            var at = System.currentTimeMillis() - 60 * 60_000L
            fun check(ok: Boolean, status: Int = if (ok) 200 else 502, ms: Int = 120, certDays: Int? = 60, error: String = if (ok) "" else "HTTP 502", uuid: String = "y8xo61qmapsr0i8q0cc755z3") =
                obj("uuid" to uuid, "name" to "captions-bro-site", "url" to "https://captionsbro.app", "at" to (at++), "ok" to ok, "status" to status, "ms" to ms, "certDays" to certDays, "error" to error)
            fun open() = db.rows("SELECT uuid, detail FROM incidents WHERE resolved=0").associate { it.str("uuid") to it.str("detail") }
            db.setting("import_uptime_at", "1")
            assertEquals(1, insights.importUptime(obj("checks" to listOf(check(true, ms = 100)))))
            assertTrue(AppLog(db, seedApps = true).importTimes().long("uptime") > System.currentTimeMillis() - 60_000)
            insights.importUptime(obj("checks" to listOf(check(false)))); insights.importUptime(obj("checks" to listOf(check(false, status = 0, error = "No answer within 10 s"))))
            assertTrue(open().isEmpty())
            insights.importUptime(obj("checks" to listOf(check(false))))
            assertEquals(mapOf("url:y8xo61qmapsr0i8q0cc755z3" to "captions-bro-site (https://captionsbro.app) is not answering (HTTP 502) after 3 checks in a row"), open())
            // Still down: no second incident. The monitoring loop alerts once.
            insights.importUptime(obj("checks" to listOf(check(false))))
            features.sample(); features.sample()
            assertEquals(1, db.rows("SELECT * FROM incidents").size); assertEquals(1, bot.alerts.size); assertContains(bot.alerts.single(), "(https://captionsbro.app) is not answering")
            insights.importUptime(obj("checks" to listOf(check(true, ms = 300))))
            assertTrue(open().isEmpty())
            // A certificate with less than 14 days left opens one incident until it is renewed; the site being up does not resolve it.
            insights.importUptime(obj("checks" to listOf(check(true, certDays = 9)))); insights.importUptime(obj("checks" to listOf(check(true, certDays = 8))))
            assertEquals(mapOf("cert:y8xo61qmapsr0i8q0cc755z3" to "captions-bro-site (https://captionsbro.app) TLS certificate expires in 9 days"), open())
            insights.importUptime(obj("checks" to listOf(check(true, certDays = 89))))
            assertTrue(open().isEmpty())
            // Rows that are not a resource's https URL, or from long ago, are skipped; impossible figures are refused.
            assertEquals(0, insights.importUptime(obj("checks" to listOf(check(true, uuid = "../x"), JsonObject(check(true) + ("url" to JsonPrimitive("http://captionsbro.app"))), JsonObject(check(true) + ("at" to JsonPrimitive(1L)))))))
            assertFailsWith<IllegalArgumentException> { insights.importUptime(obj("checks" to listOf(check(true, status = 1000)))) }
            assertFailsWith<IllegalArgumentException> { insights.importUptime(obj("checks" to listOf(check(true, ms = -1)))) }
            // Checks older than seven days are pruned.
            db.execute("INSERT INTO uptime_checks(uuid,at,url,ok,status,ms) VALUES('old',1,'https://old.example',1,200,1)"); insights.importUptime(obj("checks" to listOf(check(true))))
            assertTrue(db.rows("SELECT * FROM uptime_checks WHERE uuid='old'").isEmpty())
            val uptime = features.monitoring()["uptime"]!!.jsonArray.single().jsonObject
            assertEquals("https://captionsbro.app", uptime.str("url")); assertEquals(JsonPrimitive(true), uptime["ok"]); assertEquals(200L, uptime.long("status")); assertEquals(60L, uptime.long("certDays"))
            assertEquals(10L, uptime.long("checks")); assertEquals(6L, uptime.long("succeeded")); assertEquals(60.0, uptime["successPct"]!!.jsonPrimitive.double, 1e-9)
            assertEquals(120L, uptime.long("medianMs")); assertTrue(uptime.long("lastCheck") > 0)
        } } finally { dir.toFile().deleteRecursively() }
    }

    private fun ad(day: String, level: String, spend: Double, campaign: Long = 111, adGroup: Long = 0, keyword: Long = 0) = obj(
        "day" to day, "level" to level, "campaignId" to campaign, "campaign" to if (campaign == 111L) "Captions Bro Ukraine" else "Other", "adGroupId" to adGroup, "adGroup" to if (adGroup == 222L) "Video editors" else "",
        "keywordId" to keyword, "keyword" to mapOf(333L to "captions", 334L to "subtitles")[keyword].orEmpty(), "matchType" to if (keyword > 0) "EXACT" else "", "spend" to spend, "currency" to "USD",
        "impressions" to 1000, "taps" to 50, "installs" to 10, "totalInstalls" to 12)

    @Test fun `apple ads replace their report window and are joined with the customers they brought`() {
        Store(":memory:").use { db ->
            val log = AppLog(db, seedApps = true); val insights = Insights(db); val app = captions(log); val now = System.currentTimeMillis()
            val day1 = java.time.LocalDate.now(java.time.ZoneOffset.UTC).minusDays(3).toString(); val day2 = java.time.LocalDate.now(java.time.ZoneOffset.UTC).minusDays(2).toString()
            db.setting("import_ads_at", "1")
            assertEquals(8, insights.importAds(obj("app" to app, "from" to day1, "to" to day2, "rows" to listOf(
                ad(day1, "campaign", 10.0), ad(day2, "campaign", 20.0), ad(day2, "campaign", 7.0, campaign = 999),
                ad(day1, "adgroup", 8.0, adGroup = 222), ad(day2, "adgroup", 15.0, adGroup = 222),
                ad(day1, "keyword", 5.0, adGroup = 222, keyword = 333), ad(day2, "keyword", 10.0, adGroup = 222, keyword = 333), ad(day2, "keyword", 2.0, adGroup = 222, keyword = 334),
                // Skipped: a keyword row without its keyword, a day outside the window, an unknown level.
                ad(day2, "keyword", 1.0, adGroup = 222), ad("2020-01-01", "campaign", 1.0), ad(day2, "ad", 1.0),
            ))))
            assertTrue(log.importTimes().long("ads") > now - 60_000)
            // Customers: two from the campaign (one by RevenueCat names, one by PostHog IDs), one first seen before the first ad day,
            // one from another campaign, one without attribution.
            fun portrait(id: String, status: String, spent: Double, firstSeen: Long, attributes: Map<String, String> = emptyMap(), properties: Map<String, String> = emptyMap()) =
                obj("id" to id, "status" to status, "spent" to spent, "revenuecat" to obj("firstSeen" to firstSeen, "attributes" to JsonObject(attributes.mapValues { JsonPrimitive(it.value) })),
                    "posthog" to if (properties.isEmpty()) null else obj("firstSeen" to firstSeen, "properties" to JsonObject(properties.mapValues { JsonPrimitive(it.value) })))
            log.importPortraits(obj("app" to app, "project" to "projf6cc2c24", "customers" to listOf(
                portrait("a", "trialing", 0.0, now, mapOf("\$mediaSource" to "Apple Search Ads", "\$campaign" to "Captions Bro Ukraine", "\$adGroup" to "Video editors", "\$keyword" to "Captions")),
                portrait("b", "active", 19.99, now, properties = mapOf("asa_campaign_id" to "111", "asa_ad_group_id" to "222", "asa_keyword_id" to "333")),
                portrait("c", "active", 9.99, now - 400L * 86_400_000, properties = mapOf("asa_campaign_id" to "111", "asa_ad_group_id" to "222", "asa_keyword_id" to "334")),
                portrait("e", "active", 4.99, now, mapOf("\$campaign" to "Other")),
                portrait("d", "active", 50.0, now))))
            log.importCustomers(obj("app" to app, "project" to "projf6cc2c24", "events" to listOf(obj("key" to "txn:sub1:t1", "kind" to "trial", "at" to now - 1000, "customer" to "b"))))
            val ads = insights.ads(app)
            assertEquals(day1, ads.str("since")); assertEquals("USD", ads.str("currency")); assertEquals("USD", ads.str("revenueCurrency"))
            assertEquals(obj("attributed" to 4, "sinceFirstAdDay" to 3, "matched" to 3), ads["customers"])
            val days = ads["days"]!!.jsonArray.map { it.jsonObject }
            assertEquals(listOf(day2, day2, day1), days.map { it.str("day") }); assertFalse(days.first().containsKey("keyword"))
            val campaigns = ads["campaigns"]!!.jsonArray.map { it.jsonObject }
            assertEquals(listOf(111L, 999L), campaigns.map { it.long("campaignId") })
            val ukraine = campaigns.first()
            assertEquals(listOf(30.0, 2000L, 100L, 20L, 24L), listOf(ukraine["spend"]!!.jsonPrimitive.double, ukraine.long("impressions"), ukraine.long("taps"), ukraine.long("installs"), ukraine.long("totalInstalls")))
            assertEquals(listOf(2L, 2L, 1L), listOf(ukraine.long("customers"), ukraine.long("trials"), ukraine.long("paying")))
            assertEquals(19.99, ukraine["revenue"]!!.jsonPrimitive.double); assertEquals(15.0, ukraine["costPerTrial"]!!.jsonPrimitive.double); assertEquals(30.0, ukraine["costPerPaying"]!!.jsonPrimitive.double)
            assertEquals(listOf(day1, day2), listOf(ukraine.str("firstDay"), ukraine.str("lastDay")))
            val other = campaigns.last()
            assertEquals(JsonNull, other["costPerTrial"]); assertEquals(7.0, other["costPerPaying"]!!.jsonPrimitive.double); assertEquals(4.99, other["revenue"]!!.jsonPrimitive.double)
            val group = ads["adGroups"]!!.jsonArray.single().jsonObject
            assertEquals(listOf("Video editors", "Captions Bro Ukraine"), listOf(group.str("adGroup"), group.str("campaign"))); assertEquals(23.0, group["spend"]!!.jsonPrimitive.double); assertEquals(2L, group.long("customers"))
            val keywords = ads["keywords"]!!.jsonArray.map { it.jsonObject }.associateBy { it.str("keyword") }
            assertEquals(2L, keywords.getValue("captions").long("customers")); assertEquals(7.5, keywords.getValue("captions")["costPerTrial"]!!.jsonPrimitive.double)
            assertEquals(0L, keywords.getValue("subtitles").long("customers")); assertEquals("EXACT", keywords.getValue("subtitles").str("matchType"))
            // A free offer for a year that will not renew looks like a trial to the store, but leads to no payment.
            val day = 86_400_000L
            fun offer(days: Long) = JsonObject(portrait("free", "trialing", 0.0, now, mapOf("\$campaign" to "Other")).let { p -> p + ("revenuecat" to JsonObject(p["revenuecat"]!!.jsonObject + obj("subscriptions" to
                listOf(obj("status" to "trialing", "autoRenew" to "will_not_renew", "access" to true, "usd" to 0.0, "periodStartsAt" to now - day, "periodEndsAt" to now + days * day))))) })
            fun other(days: Long): JsonObject { log.importPortraits(obj("app" to app, "project" to "projf6cc2c24", "customers" to listOf(offer(days))))
                log.importCustomers(obj("app" to app, "project" to "projf6cc2c24", "events" to listOf(obj("key" to "txn:free:t1", "kind" to "trial", "at" to now - 1000, "customer" to "free"))))
                return insights.ads(app)["campaigns"]!!.jsonArray.map { it.jsonObject }.last() }
            assertEquals(listOf(2L, 0L), other(365).let { listOf(it.long("customers"), it.long("trials")) })
            assertEquals(listOf(2L, 1L), other(7).let { listOf(it.long("customers"), it.long("trials")) })
            // A real trial before the free offer still counts.
            log.importCustomers(obj("app" to app, "project" to "projf6cc2c24", "events" to listOf(obj("key" to "txn:free:t0", "kind" to "trial", "at" to now - 40 * day, "customer" to "free"))))
            assertEquals(listOf(2L, 1L), other(365).let { listOf(it.long("customers"), it.long("trials")) })
            // A later report replaces its window: the other campaign stopped and the keywords had no spend that day.
            insights.importAds(obj("app" to app, "from" to day2, "to" to day2, "rows" to listOf(ad(day2, "campaign", 25.0))))
            val again = insights.ads(app)
            assertEquals(listOf(35.0), again["campaigns"]!!.jsonArray.map { it.jsonObject["spend"]!!.jsonPrimitive.double })
            assertEquals(listOf(5.0), again["keywords"]!!.jsonArray.map { it.jsonObject["spend"]!!.jsonPrimitive.double })
            for (bad in listOf(obj("from" to day2, "to" to day1), obj("from" to "2026-01-01", "to" to "2026-06-01"), obj("from" to "yesterday", "to" to day2)))
                assertFailsWith<IllegalArgumentException> { insights.importAds(JsonObject(obj("app" to app, "rows" to emptyList<String>()) + bad)) }
            assertFailsWith<IllegalArgumentException> { insights.importAds(obj("app" to app, "from" to day1, "to" to day2, "rows" to listOf(ad(day1, "campaign", -1.0)))) }
            assertFailsWith<IllegalArgumentException> { insights.importAds(obj("app" to app, "from" to day1, "to" to day2, "rows" to listOf(JsonObject(ad(day1, "campaign", 1.0) + ("currency" to JsonPrimitive("dollars")))))) }
            assertEquals(35.0, insights.ads(app)["campaigns"]!!.jsonArray.single().jsonObject["spend"]!!.jsonPrimitive.double)
            assertFailsWith<NoSuchElementException> { insights.ads(9999) }
            assertEquals(obj("since" to null, "rangeDays" to null, "updated" to null, "currency" to null, "revenueCurrency" to "USD", "days" to emptyList<String>(), "campaigns" to emptyList<String>(), "adGroups" to emptyList<String>(), "keywords" to emptyList<String>(),
                "customers" to obj("attributed" to 0, "sinceFirstAdDay" to 0, "matched" to 0)), insights.ads(log.apps().first { it.str("name") == "Tennis Tracker" }.long("id")))
        }
    }

    @Test fun `apple ads show what each campaign is now and narrow to a window`() {
        Store(":memory:").use { db ->
            val log = AppLog(db, seedApps = true); val insights = Insights(db); val app = captions(log); val now = System.currentTimeMillis()
            fun day(ago: Long) = java.time.LocalDate.now(java.time.ZoneOffset.UTC).minusDays(ago).toString()
            fun state(level: String, campaign: Long, name: String, status: String, amount: Double, group: Long = 0, keyword: Long = 0, countries: List<String> = emptyList()) = obj(
                "level" to level, "campaignId" to campaign, "adGroupId" to group, "keywordId" to keyword, "name" to name, "status" to status, "amount" to amount, "currency" to "USD", "countries" to countries, "matchType" to if (level == "keyword") "EXACT" else "")
            insights.importAds(obj("app" to app, "from" to day(30), "to" to day(0), "rows" to listOf(ad(day(20), "campaign", 10.0), ad(day(2), "campaign", 4.0), ad(day(2), "keyword", 4.0, adGroup = 222, keyword = 333)),
                "entities" to listOf(state("campaign", 111, "Captions Bro Ukraine", "RUNNING", 7.0, countries = listOf("UA")), state("campaign", 555, "Captions Bro Canada", "PAUSED", 5.0, countries = listOf("CA")),
                    state("keyword", 111, "captions", "PAUSED", 1.2, group = 222, keyword = 333), state("adgroup", 111, "Video editors", "RUNNING", 0.8, group = 222),
                    // Listed, but no delivery in the window.
                    state("keyword", 111, "subtitles", "PAUSED", 0.9, group = 222, keyword = 335),
                    // Skipped: a keyword without its ad group.
                    state("keyword", 111, "subtitles", "RUNNING", 1.0, keyword = 334))))
            log.importPortraits(obj("app" to app, "project" to "projf6cc2c24", "customers" to listOf(
                obj("id" to "old", "status" to "active", "spent" to 9.99, "revenuecat" to obj("firstSeen" to now - 15L * 86_400_000, "attributes" to obj("\$campaign" to "Captions Bro Ukraine"))),
                obj("id" to "new", "status" to "active", "spent" to 4.99, "revenuecat" to obj("firstSeen" to now, "attributes" to obj("\$campaign" to "Captions Bro Ukraine"))))))
            val all = insights.ads(app)
            assertEquals(day(20), all.str("since")); assertEquals(JsonNull, all["previous"]); assertTrue(all.long("updated") >= now)
            val campaigns = all["campaigns"]!!.jsonArray.map { it.jsonObject }.associateBy { it.long("campaignId") }
            val ukraine = campaigns.getValue(111)
            assertEquals(listOf("RUNNING", "UA"), listOf(ukraine.str("status"), ukraine["countries"]!!.jsonArray.single().jsonPrimitive.content)); assertEquals(7.0, ukraine["dailyBudget"]!!.jsonPrimitive.double)
            assertEquals(listOf(14.0, 2L, 14.98), listOf(ukraine["spend"]!!.jsonPrimitive.double, ukraine.long("paying"), ukraine["revenue"]!!.jsonPrimitive.double))
            // The paused campaign delivered nothing, but it still shows with its budget and no customers.
            val canada = campaigns.getValue(555)
            assertEquals(listOf("Captions Bro Canada", "PAUSED"), listOf(canada.str("campaign"), canada.str("status"))); assertEquals(0.0, canada["spend"]!!.jsonPrimitive.double)
            assertEquals(JsonNull, canada["firstDay"]); assertEquals(0L, canada.long("customers"))
            val keywords = all["keywords"]!!.jsonArray.map { it.jsonObject }
            assertEquals(listOf("captions", "subtitles"), keywords.map { it.str("keyword") })
            assertEquals("PAUSED", keywords[0].str("status")); assertEquals(1.2, keywords[0]["bid"]!!.jsonPrimitive.double); assertFalse(keywords[0].containsKey("countries"))
            assertEquals(listOf("Captions Bro Ukraine", "Video editors", "EXACT", "USD"), listOf("campaign", "adGroup", "matchType", "currency").map { keywords[1].str(it) })
            assertEquals(listOf(0.0, 0.9), listOf(keywords[1]["spend"]!!.jsonPrimitive.double, keywords[1]["bid"]!!.jsonPrimitive.double)); assertEquals(JsonNull, keywords[1]["firstDay"])
            // The last 7 days: only the recent spend, and only the customer first seen in that window.
            val week = insights.ads(app, 7)
            assertEquals(day(6), week.str("since")); assertEquals(7L, week.long("rangeDays"))
            // Nothing spent in the 7 days before, and the import reaches back that far.
            assertEquals(obj("spend" to 0.0, "installs" to 0, "complete" to true, "compared" to obj("spend" to 4.0, "installs" to 10)), week["previous"])
            // Day 20 is one of the 20 full days that end yesterday, so nothing is left for the days before.
            assertEquals(obj("spend" to 0.0, "installs" to 0, "complete" to false, "compared" to obj("spend" to 14.0, "installs" to 20)), insights.ads(app, 20)["previous"])
            val recent = week["campaigns"]!!.jsonArray.map { it.jsonObject }.first { it.long("campaignId") == 111L }
            assertEquals(listOf(4.0, 1L, 4.99), listOf(recent["spend"]!!.jsonPrimitive.double, recent.long("paying"), recent["revenue"]!!.jsonPrimitive.double))
            assertEquals(2, week["days"]!!.jsonArray.size, "the daily series is not cut to the window")
            // Each campaign, ad group and keyword against the same number of days before, once the import covers those days.
            assertEquals(obj("spend" to 0.0, "installs" to 0, "compared" to obj("spend" to 4.0, "installs" to 10)), recent["previous"])
            insights.importAds(obj("app" to app, "from" to day(12), "to" to day(12), "rows" to listOf(ad(day(12), "campaign", 3.0))))
            // Today is not over: it is in the totals, but not in the comparison.
            insights.importAds(obj("app" to app, "from" to day(0), "to" to day(0), "rows" to listOf(ad(day(0), "campaign", 1.5))))
            val ten = insights.ads(app, 10); val compared = "compared" to obj("spend" to 4.0, "installs" to 10)
            assertEquals(5.5, ten["campaigns"]!!.jsonArray.first().jsonObject["spend"]!!.jsonPrimitive.double)
            // The ten full days before are days 11 to 20.
            assertEquals(obj("spend" to 13.0, "installs" to 20, "complete" to true, compared), ten["previous"])
            fun previousOf(data: JsonObject, list: String, id: String, value: Long) = data[list]!!.jsonArray.map { it.jsonObject }.first { it.long(id) == value }["previous"]
            assertEquals(obj("spend" to 13.0, "installs" to 20, compared), previousOf(ten, "campaigns", "campaignId", 111))
            // The keyword report starts later than the days before, so a keyword has no comparison (not a false "new").
            assertEquals(JsonNull, previousOf(ten, "keywords", "keywordId", 333))
            assertEquals(JsonNull, previousOf(insights.ads(app, 20), "campaigns", "campaignId", 111))
            // Entities are replaced with each import that has them, and kept by one that does not.
            insights.importAds(obj("app" to app, "from" to day(1), "to" to day(0), "rows" to emptyList<String>()))
            assertEquals(2, insights.ads(app)["campaigns"]!!.jsonArray.size)
            insights.importAds(obj("app" to app, "from" to day(1), "to" to day(0), "rows" to emptyList<String>(), "entities" to listOf(state("campaign", 111, "Captions Bro Ukraine", "PAUSED", 7.0))))
            assertEquals(listOf("PAUSED"), insights.ads(app)["campaigns"]!!.jsonArray.map { it.jsonObject.str("status") })
            // An entity that does not fit is left out, and the spend still imports.
            for (bad in listOf(obj("status" to "running!"), obj("amount" to -1.0), obj("countries" to listOf("Ukraine")), obj("matchType" to "exact match"))) {
                assertEquals(1, insights.importAds(obj("app" to app, "from" to day(1), "to" to day(0), "rows" to listOf(ad(day(1), "campaign", 1.0)), "entities" to listOf(JsonObject(state("campaign", 111, "x", "RUNNING", 1.0) + bad)))))
                assertEquals(JsonNull, insights.ads(app)["campaigns"]!!.jsonArray.single().jsonObject["status"])
            }
            assertFailsWith<IllegalArgumentException> { insights.ads(app, 0) }
        }
    }

    /** Signs in a member and returns their cookie, with an owner session for comparison. */
    private suspend fun io.ktor.server.testing.ApplicationTestBuilder.member(db: Store): Pair<String, String> {
        val invite = db.inviteMember("partner@example.com", "apps")
        fun HttpRequestBuilder.write() { header("Origin", "https://admin.test"); header("X-Admin-Request", "1"); contentType(ContentType.Application.Json) }
        client.post("/api/invite") { write(); setBody(obj("token" to invite, "password" to memberPassword).toString()) }
        val login = client.post("/api/login") { write(); setBody(obj("username" to "partner@example.com", "password" to memberPassword).toString()) }
        val token = Regex("admin_session=([^;]+)").find(login.headers.getAll(HttpHeaders.SetCookie)!!.joinToString())!!.groupValues[1]
        return "admin_session=$token" to "admin_session=${db.newSession()}"
    }

    @Test fun `members read reviews as part of the app log but not ads`() = testApplication {
        Store(":memory:").use { db ->
            val app = captions(AppLog(db, seedApps = true))
            val t = randomToken(); db.prepareSetup(t); check(db.setup(t, "owner", ownerPassword))
            application { adminModule(db, Projects(), Bot(), "https://admin.test") }
            val (member, owner) = member(db)
            Insights(db).importReviews(obj("app" to app, "reviews" to listOf(review("app_store", "r1", System.currentTimeMillis(), 4, "body" to "Nice"))))
            for (cookie in listOf(member, owner)) {
                val response = client.get("/api/reviews?app=$app") { header(HttpHeaders.Cookie, cookie) }
                assertEquals(HttpStatusCode.OK, response.status, response.bodyAsText())
                assertEquals("Nice", Json.parseToJsonElement(response.bodyAsText()).jsonObject["reviews"]!!.jsonArray.single().jsonObject.str("body"))
            }
            assertEquals(HttpStatusCode.BadRequest, client.get("/api/reviews?app=x") { header(HttpHeaders.Cookie, owner) }.status)
            assertEquals(HttpStatusCode.Forbidden, client.get("/api/ads?app=$app") { header(HttpHeaders.Cookie, member) }.status)
            assertEquals(HttpStatusCode.Forbidden, client.get("/api/audience?app=$app") { header(HttpHeaders.Cookie, member) }.status)
            assertEquals(HttpStatusCode.OK, client.get("/api/audience?app=$app") { header(HttpHeaders.Cookie, owner) }.status)
            val ads = client.get("/api/ads?app=$app") { header(HttpHeaders.Cookie, owner) }
            assertEquals(HttpStatusCode.OK, ads.status, ads.bodyAsText()); assertTrue(Json.parseToJsonElement(ads.bodyAsText()).jsonObject["campaigns"] is JsonArray)
            assertEquals(HttpStatusCode.BadRequest, client.get("/api/ads") { header(HttpHeaders.Cookie, owner) }.status)
            assertEquals(HttpStatusCode.OK, client.get("/api/ads?app=$app&days=30") { header(HttpHeaders.Cookie, owner) }.status)
            assertEquals(HttpStatusCode.BadRequest, client.get("/api/ads?app=$app&days=week") { header(HttpHeaders.Cookie, owner) }.status)
        }
    }

    private fun asoRun(run: Long, date: String, verdict: String, reviews: Int, rank: Int?) = obj("runId" to run, "dataDate" to date, "verdict" to verdict,
        "metrics" to listOf(obj("key" to "metric.reviews", "label" to "Ratings", "value" to reviews, "of" to null, "note" to null)),
        "ranks" to obj("auto captions" to obj("us" to rank)))
    private fun asoMarket(market: Long, platform: String, store: String, run: Long) = obj("market" to market, "platform" to platform, "storeId" to store, "country" to "us",
        "name" to "Captions Bro", "runId" to run, "dataDate" to "2026-12-01", "finishedAt" to 1796091585, "schemaVersion" to 10,
        "report" to obj("summary" to obj("verdict" to "fix_first", "headline" to "Ratings hold it back", "bullets" to listOf("Only 1 rating")),
            "metrics" to listOf(obj("key" to "metric.reviews", "label" to "Ratings", "value" to 4)),
            "keywords" to listOf(obj("keyword" to "auto captions", "ranks" to obj("us" to 37), "verdict" to "target", "reason" to "Fell from #29")),
            "recommendations" to listOf(obj("priority" to 1, "action" to "Ask for ratings after export", "effort" to "S")),
            "secret_extra" to "not kept"),
        "history" to listOf(asoRun(run, "2026-12-01", "fix_first", 4, 37), asoRun(run - 100, "2026-11-24", "fix_first", 1, 29)))

    @Test fun `pumf reports replace an app's markets, keep known report parts and stay readable to members`() = testApplication {
        Store(":memory:").use { db ->
            val log = AppLog(db, seedApps = true); val aso = Aso(db); val app = captions(log)
            val t = randomToken(); db.prepareSetup(t); check(db.setup(t, "owner", ownerPassword))
            application { adminModule(db, Projects(), Bot(), "https://admin.test") }
            val (member, owner) = member(db)
            val empty = client.get("/api/aso?app=$app") { header(HttpHeaders.Cookie, owner) }
            assertEquals(0, Json.parseToJsonElement(empty.bodyAsText()).jsonObject["markets"]!!.jsonArray.size)
            assertEquals(2, aso.importAso(obj("app" to app, "markets" to listOf(asoMarket(12, "mac", "6770987720", 482), asoMarket(9, "ios", "6770987720", 479)))))
            assertTrue(log.importTimes().long("aso") > System.currentTimeMillis() - 60_000)
            for (cookie in listOf(member, owner)) {
                val detail = client.get("/api/aso?app=$app") { header(HttpHeaders.Cookie, cookie) }
                assertEquals(HttpStatusCode.OK, detail.status, detail.bodyAsText())
                val markets = Json.parseToJsonElement(detail.bodyAsText()).jsonObject["markets"]!!.jsonArray.map { it.jsonObject }
                // iPhone before Mac; unknown report parts are dropped; history keeps its order and ranks.
                assertEquals(listOf("ios", "mac"), markets.map { it.str("platform") })
                val report = markets[0]["report"]!!.jsonObject
                assertNull(report["secret_extra"]); assertEquals("fix_first", report["summary"]!!.jsonObject.str("verdict"))
                assertEquals(1796091585000L, markets[0].long("finishedAt"))
                val history = markets[0]["history"]!!.jsonArray.map { it.jsonObject }
                assertEquals(listOf("2026-12-01", "2026-11-24"), history.map { it.str("dataDate") })
                assertEquals(29L, history[1]["ranks"]!!.jsonObject["auto captions"]!!.jsonObject.long("us"))
                val overview = client.get("/api/aso") { header(HttpHeaders.Cookie, cookie) }
                val brief = Json.parseToJsonElement(overview.bodyAsText()).jsonObject["apps"]!!.jsonArray.single().jsonObject
                assertEquals(app, brief.long("appId")); assertEquals(1L, brief["markets"]!!.jsonArray[0].jsonObject.long("recommendations"))
            }
            // A later import replaces the app's markets: the Mac market was removed in Pumf.
            assertEquals(1, aso.importAso(obj("app" to app, "markets" to listOf(asoMarket(9, "ios", "6770987720", 480)))))
            assertEquals(listOf(9L), aso.aso(app)["markets"]!!.jsonArray.map { it.jsonObject.long("market") })
            assertEquals("9:480", aso.runs()["apps"]!!.jsonObject.str(app.toString()))
            // Long keyword lists are cut to the panel's limits rather than refused.
            val long = JsonObject(asoRun(1, "2026-12-01", "x", 1, 1) + ("ranks" to JsonObject((1..350).associate { "k".repeat(250) + it to obj("us" to it, "USA" to 1) })))
            aso.importAso(obj("app" to app, "markets" to listOf(JsonObject(asoMarket(9, "ios", "6770987720", 480) + ("history" to JsonArray(listOf(long)))))))
            val ranks = aso.aso(app)["markets"]!!.jsonArray[0].jsonObject["history"]!!.jsonArray[0].jsonObject["ranks"]!!.jsonObject
            assertTrue(ranks.size <= 300 && ranks.keys.all { it.length <= 200 } && ranks.values.all { it.jsonObject.keys == setOf("us") })
            // A missing market list is a broken import, never a removal.
            assertFailsWith<IllegalArgumentException> { aso.importAso(obj("app" to app)) }
            aso.importAso(obj("app" to app, "markets" to listOf(asoMarket(9, "ios", "6770987720", 480))))
            // Rejected: bad store IDs, dates, numbers in history, unknown apps, and oversized reports.
            assertFailsWith<IllegalArgumentException> { aso.importAso(obj("app" to app, "markets" to listOf(JsonObject(asoMarket(9, "ios", "id 1", 480))))) }
            assertFailsWith<IllegalArgumentException> { aso.importAso(obj("app" to app, "markets" to listOf(JsonObject(asoMarket(9, "ios", "1", 480) + ("dataDate" to JsonPrimitive("yesterday")))))) }
            assertFailsWith<IllegalArgumentException> { aso.importAso(obj("app" to app, "markets" to listOf(JsonObject(asoMarket(9, "ios", "1", 480) + ("report" to obj("keywords" to "x".repeat(500_000))))))) }
            // Numbers given as text count, anything else becomes null; oversized optional parts are dropped, not refused.
            val loose = JsonObject(asoRun(1, "2026-12-01", "x", 1, 1) + ("metrics" to JsonArray(listOf(obj("key" to "a", "value" to "4.5"), obj("key" to "b", "value" to "many")))))
            aso.importAso(obj("app" to app, "markets" to listOf(JsonObject(asoMarket(9, "ios", "1", 480) + mapOf("history" to JsonArray(listOf(loose)),
                "report" to obj("summary" to obj("verdict" to "grow"), "metrics" to listOf(obj("key" to "r", "value" to "5")), "strategies" to obj("x" to "s".repeat(500_000))))))))
            val stored = aso.aso(app)["markets"]!!.jsonArray[0].jsonObject
            assertEquals(listOf(4.5, null), stored["history"]!!.jsonArray[0].jsonObject["metrics"]!!.jsonArray.map { it.jsonObject["value"]!!.jsonPrimitive.doubleOrNull })
            assertEquals(5.0, stored["report"]!!.jsonObject["metrics"]!!.jsonArray[0].jsonObject["value"]!!.jsonPrimitive.double)
            assertNull(stored["report"]!!.jsonObject["strategies"]); assertNotNull(stored["report"]!!.jsonObject["summary"])
            aso.importAso(obj("app" to app, "markets" to listOf(asoMarket(9, "ios", "6770987720", 480))))
            assertFailsWith<NoSuchElementException> { aso.importAso(obj("app" to 9999, "markets" to emptyList<String>())) }
            assertEquals(1, aso.aso(app)["markets"]!!.jsonArray.size)
            val mcp = Mcp(log, db, Projects(), Bot(), null, emptyList())
            val result = mcp.handle(obj("jsonrpc" to "2.0", "id" to 1, "method" to "tools/call", "params" to obj("name" to "get_aso_report", "arguments" to obj("app" to "captions-bro"))), Grant(1, null, OAuth.scopes.keys, "test"))["result"]!!.jsonObject
            val market = Json.parseToJsonElement(result["content"]!!.jsonArray[0].jsonObject.str("text")).jsonObject["markets"]!!.jsonArray.single().jsonObject
            assertEquals("2026-11-24", market.str("previousReport"))
            assertEquals(1L, market["metrics"]!!.jsonArray.single().jsonObject.long("previous"))
            assertEquals(29L, market["keywords"]!!.jsonArray.single().jsonObject["previousRanks"]!!.jsonObject.long("us"))
            assertNull(market["niche"])
        }
    }

    @Test fun `probably automated visits stay apart from the figures and can be taken out`() {
        val period = obj("users" to 100, "newUsers" to 90, "sessions" to 110, "engagedSessions" to 40, "pageviews" to 150, "avgDuration" to 20.0)
        val bots = obj("users" to 60, "newUsers" to 60, "sessions" to 60, "engagedSessions" to 1, "pageviews" to 60, "avgDuration" to 0.0)
        Store(":memory:").use { db ->
            val app = captions(AppLog(db, seedApps = true)); val insights = Insights(db)
            fun marked(part: JsonObject) = obj("app" to app, "propertyId" to "456789012", "summary" to obj("7d" to JsonObject(period + ("automated" to part)), "prev7d" to period),
                "countries" to obj("30d" to listOf(obj("country" to "SG", "users" to 60, "sessions" to 60, "automated" to obj("users" to 60, "sessions" to 60)))),
                "pages" to obj("30d" to listOf(obj("path" to "/", "users" to 50, "pageviews" to 70, "sessions" to 60, "engagedSessions" to 9, "avgDuration" to 10.0, "automated" to obj("users" to 20, "pageviews" to 20, "sessions" to 20, "engagedSessions" to 0, "avgDuration" to 1.0)))),
                "clicks" to obj("30d" to listOf(obj("url" to "https://apps.apple.com/app/id1", "clicks" to 9, "users" to 8, "automated" to obj("clicks" to 3, "users" to 2)))))
            insights.importWebsite(marked(bots))
            val site = insights.website(app); val week = site["summary"]!!.jsonObject["7d"]!!.jsonObject
            assertEquals(100L, week.long("users")); assertEquals(bots, week["automated"])
            assertEquals(obj("users" to 60, "sessions" to 60), site["countries"]!!.jsonObject["30d"]!!.jsonArray.single().jsonObject["automated"])
            val net = Insights.withoutAutomated(site); val real = net["summary"]!!.jsonObject["7d"]!!.jsonObject
            fun row(key: String) = net[key]!!.jsonObject["30d"]!!.jsonArray.single().jsonObject
            assertEquals(listOf(30L, 50L, 40L, 20L), listOf("users", "pageviews", "sessions", "automatedVisitorsLeftOut").map { row("pages").long(it) }); assertEquals(14.5, row("pages")["avgDuration"]!!.jsonPrimitive.double)
            assertEquals(obj("url" to "https://apps.apple.com/app/id1", "clicks" to 6, "users" to 6, "automatedVisitorsLeftOut" to 2), row("clicks"))
            assertEquals(0, net["countries"]!!.jsonObject["30d"]!!.jsonArray.size)
            // The parts can count more visitors than the total, but the sessions that are left are still people.
            val left = Insights.withoutAutomated(obj("countries" to obj("30d" to listOf(obj("country" to "SG", "users" to 60, "sessions" to 70, "automated" to obj("users" to 60, "sessions" to 60))))))
            assertEquals(10L, left["countries"]!!.jsonObject["30d"]!!.jsonArray.single().jsonObject.long("sessions"))
            assertEquals(listOf(40L, 30L, 50L, 39L, 90L, 60L), listOf("users", "newUsers", "sessions", "engagedSessions", "pageviews", "automatedVisitorsLeftOut").map { real.long(it) })
            assertEquals(44.0, real["avgDuration"]!!.jsonPrimitive.double); assertEquals(period, net["summary"]!!.jsonObject["prev7d"])
            assertFailsWith<IllegalArgumentException> { insights.importWebsite(marked(JsonObject(bots + ("users" to JsonPrimitive(-1))))) }
        }
    }

    @Test fun `website analytics upsert per app, save discovered property id and stay readable to members`() = testApplication {
        Store(":memory:").use { db ->
            val log = AppLog(db, seedApps = true); val insights = Insights(db); val app = captions(log)
            val t = randomToken(); db.prepareSetup(t); check(db.setup(t, "owner", ownerPassword))
            application { adminModule(db, Projects(), Bot(), "https://admin.test") }
            val (member, owner) = member(db)
            val payload = obj(
                "app" to app, "propertyId" to "456789012",
                "summary" to obj(
                    "7d" to obj("users" to 240, "newUsers" to 210, "sessions" to 310, "engagedSessions" to 200, "pageviews" to 490, "avgDuration" to 84.56),
                    "prev7d" to obj("users" to 180, "newUsers" to 155, "sessions" to 230, "engagedSessions" to 140, "pageviews" to 360, "avgDuration" to 72.1),
                    "30d" to obj("users" to 920, "newUsers" to 810, "sessions" to 1200, "engagedSessions" to 780, "pageviews" to 1900, "avgDuration" to 81.0),
                    "90d" to obj("users" to 2500, "newUsers" to 2200, "sessions" to 3400, "engagedSessions" to 2100, "pageviews" to 5200, "avgDuration" to 79.5),
                ),
                "days" to listOf(
                    obj("day" to today, "users" to 42, "newUsers" to 38, "sessions" to 55, "engagedSessions" to 37, "pageviews" to 90, "avgDuration" to 91.2),
                ),
                "sources" to obj("30d" to listOf(obj("channel" to "Organic Search", "sourceMedium" to "google / organic", "users" to 500, "sessions" to 650, "engagedSessions" to 450)), "90d" to emptyList<String>()),
                "pages" to obj("30d" to listOf(obj("path" to "/", "users" to 900, "pageviews" to 1400, "sessions" to 1100, "engagedSessions" to 720, "avgDuration" to 80.0)), "90d" to emptyList<String>()),
                "countries" to obj("30d" to listOf(obj("country" to "us", "users" to 400, "sessions" to 520)), "90d" to emptyList<String>()),
                "devices" to obj("30d" to listOf(obj("device" to "Mobile", "users" to 600, "sessions" to 750)), "90d" to emptyList<String>()),
                "clicks" to obj("30d" to listOf(obj("url" to "https://apps.apple.com/us/app/captions-bro/id6770987720", "clicks" to 88, "users" to 75), obj("url" to "javascript:alert(1)", "clicks" to 5, "users" to 5)), "90d" to emptyList<String>()),
            )
            assertEquals(1, insights.importWebsite(payload))
            assertEquals("456789012", log.app(app).str("gaPropertyId"))
            assertTrue(log.importTimes().long("website") > System.currentTimeMillis() - 60_000)
            for (cookie in listOf(member, owner)) {
                val overview = client.get("/api/website") { header(HttpHeaders.Cookie, cookie) }
                assertEquals(HttpStatusCode.OK, overview.status, overview.bodyAsText())
                val apps = Json.parseToJsonElement(overview.bodyAsText()).jsonObject["apps"]!!.jsonArray
                assertEquals(1, apps.size); assertEquals(240L, apps[0].jsonObject["summary"]!!.jsonObject["7d"]!!.jsonObject.long("users"))
                val detail = client.get("/api/website?app=$app") { header(HttpHeaders.Cookie, cookie) }
                assertEquals(HttpStatusCode.OK, detail.status, detail.bodyAsText())
                val body = Json.parseToJsonElement(detail.bodyAsText()).jsonObject
                assertEquals("456789012", body.str("propertyId"))
                assertEquals("US", body["countries"]!!.jsonObject["30d"]!!.jsonArray.single().jsonObject.str("country"))
                assertEquals("mobile", body["devices"]!!.jsonObject["30d"]!!.jsonArray.single().jsonObject.str("device"))
                // Non-http(s) outbound links are dropped on import.
                assertEquals(1, body["clicks"]!!.jsonObject["30d"]!!.jsonArray.size)
            }
            assertFailsWith<IllegalArgumentException> { insights.importWebsite(JsonObject(payload + ("propertyId" to JsonPrimitive("G-12345")))) }
            assertFailsWith<NoSuchElementException> { insights.website(9999) }
            // Standalone site analytics (Table Tennis Bot site) are owner/admin-only.
            assertEquals(1, insights.importSiteWebsite(JsonObject(payload - "app" + ("site" to JsonPrimitive("tennis-bot")))))
            assertEquals(HttpStatusCode.Forbidden, client.get("/api/bot/website") { header(HttpHeaders.Cookie, member) }.status)
            val botWeb = client.get("/api/bot/website") { header(HttpHeaders.Cookie, owner) }
            assertEquals(HttpStatusCode.OK, botWeb.status, botWeb.bodyAsText())
            assertEquals("456789012", Json.parseToJsonElement(botWeb.bodyAsText()).jsonObject.str("propertyId"))
            assertEquals(HttpStatusCode.Forbidden, client.get("/api/bot/logs") { header(HttpHeaders.Cookie, member) }.status)
            assertEquals(HttpStatusCode.OK, client.get("/api/bot/logs") { header(HttpHeaders.Cookie, owner) }.status)
            log.delete(app); assertTrue(db.rows("SELECT * FROM app_website").isEmpty())
        }
    }
}
