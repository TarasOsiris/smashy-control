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
    private class Bot : BotControl {
        var alerts = mutableListOf<String>()
        override suspend fun overview() = obj(); override suspend fun decide(id: Long, decision: String) = obj()
        override suspend fun backup() = byteArrayOf(); override suspend fun operatorAlert(text: String) { alerts += text }
    }
    private fun captions(log: AppLog) = log.apps().first { it.str("name") == "Captions Bro" }.long("id")
    private val today get() = java.time.LocalDate.now(java.time.ZoneOffset.UTC).toString()
    private fun review(store: String, id: String, at: Long, rating: Int, vararg extra: Pair<String, Any?>) = obj("store" to store, "id" to id, "at" to at, "rating" to rating, *extra)

    @Test fun `reviews upsert by store and id and ratings keep a daily snapshot per storefront`() {
        Store(":memory:").use { db ->
            val log = AppLog(db); val insights = Insights(db); val app = captions(log); val now = System.currentTimeMillis()
            db.setting("import_reviews_at", "1")
            val first = insights.importReviews(obj("app" to app, "reviews" to listOf(
                review("app_store", "00000193-9512-c803", now - 86_400_000, 5, "title" to " Great ", "body" to "Love the captions", "territory" to "ukr", "responded" to false),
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
            assertEquals(1, db.rows("SELECT * FROM app_reviews WHERE review_id='old'").size)
            val ratings = data["ratings"]!!.jsonArray.map { it.jsonObject }
            assertEquals(3, ratings.size)
            assertEquals(JsonNull, ratings.first { it.str("platform") == "mac" }["rating"])
            val ios = data["summary"]!!.jsonArray.map { it.jsonObject }.first { it.str("platform") == "ios" }
            assertEquals(41L, ios.long("count")); assertEquals((4.6 * 11 + 5 * 30) / 41, ios["rating"]!!.jsonPrimitive.double, 1e-9)
            assertEquals(7L, ios.long("versionCount")); assertEquals("1.11", ios.str("version")); assertEquals(today, ios.str("day"))
            assertEquals(JsonNull, data["summary"]!!.jsonArray.map { it.jsonObject }.first { it.str("platform") == "mac" }["rating"])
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
            val bot = Bot(); val features = Features(db, Projects(), bot, Backups(db, Vault(ByteArray(32) { 2 }), dir)); val insights = features.insights
            var at = System.currentTimeMillis() - 60 * 60_000L
            fun check(ok: Boolean, status: Int = if (ok) 200 else 502, ms: Int = 120, certDays: Int? = 60, error: String = if (ok) "" else "HTTP 502", uuid: String = "y8xo61qmapsr0i8q0cc755z3") =
                obj("uuid" to uuid, "name" to "captions-bro-site", "url" to "https://captionsbro.app", "at" to (at++), "ok" to ok, "status" to status, "ms" to ms, "certDays" to certDays, "error" to error)
            fun open() = db.rows("SELECT uuid, detail FROM incidents WHERE resolved=0").associate { it.str("uuid") to it.str("detail") }
            db.setting("import_uptime_at", "1")
            assertEquals(1, insights.importUptime(obj("checks" to listOf(check(true, ms = 100)))))
            assertTrue(AppLog(db).importTimes().long("uptime") > System.currentTimeMillis() - 60_000)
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

    /** Signs in a member and returns their cookie, with an owner session for comparison. */
    private suspend fun io.ktor.server.testing.ApplicationTestBuilder.member(db: Store): Pair<String, String> {
        val invite = db.inviteMember("partner@example.com", "apps")
        fun HttpRequestBuilder.write() { header("Origin", "https://admin.test"); header("X-Admin-Request", "1"); contentType(ContentType.Application.Json) }
        client.post("/api/invite") { write(); setBody(obj("token" to invite, "password" to memberPassword).toString()) }
        val login = client.post("/api/login") { write(); setBody(obj("username" to "partner@example.com", "password" to memberPassword).toString()) }
        val token = Regex("admin_session=([^;]+)").find(login.headers.getAll(HttpHeaders.SetCookie)!!.joinToString())!!.groupValues[1]
        return "admin_session=$token" to "admin_session=${db.newSession()}"
    }

    @Test fun `members read reviews as part of the app log`() = testApplication {
        Store(":memory:").use { db ->
            val t = randomToken(); db.prepareSetup(t); check(db.setup(t, "owner", ownerPassword))
            application { adminModule(db, Projects(), Bot(), "https://admin.test") }
            val (member, owner) = member(db)
            val app = captions(AppLog(db))
            Insights(db).importReviews(obj("app" to app, "reviews" to listOf(review("app_store", "r1", System.currentTimeMillis(), 4, "body" to "Nice"))))
            for (cookie in listOf(member, owner)) {
                val response = client.get("/api/reviews?app=$app") { header(HttpHeaders.Cookie, cookie) }
                assertEquals(HttpStatusCode.OK, response.status, response.bodyAsText())
                assertEquals("Nice", Json.parseToJsonElement(response.bodyAsText()).jsonObject["reviews"]!!.jsonArray.single().jsonObject.str("body"))
            }
            assertEquals(HttpStatusCode.BadRequest, client.get("/api/reviews?app=x") { header(HttpHeaders.Cookie, owner) }.status)
        }
    }
}
