package com.smashy.admin

import io.ktor.client.HttpClient
import io.ktor.client.request.*
import io.ktor.client.request.forms.FormDataContent
import io.ktor.client.statement.HttpResponse
import io.ktor.client.statement.bodyAsText
import io.ktor.http.*
import io.ktor.server.testing.ApplicationTestBuilder
import io.ktor.server.testing.testApplication
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.*
import org.junit.jupiter.api.Test
import java.time.LocalDate
import java.time.ZoneOffset
import kotlin.test.*

class McpTest {
    private val origin = "https://admin.test"
    private val password = "owner password for test only"
    private val claude = "https://claude.ai/api/mcp/auth_callback"

    private class Projects : ProjectControl {
        val actions = mutableListOf<String>()
        override suspend fun projects(force: Boolean) = obj("updatedAt" to System.currentTimeMillis(), "groups" to emptyList<String>(), "resources" to listOf(
            obj("uuid" to "web1", "name" to "website", "type" to "service", "status" to "running:healthy", "url" to "https://site.test", "project" to "Sites", "environment" to "production",
                "canControl" to true, "containers" to listOf(obj("uuid" to "c1", "name" to "web", "status" to "running")), "meta" to obj("display_name" to "Studio site", "note" to "Marketing", "favorite" to 0)),
            obj("uuid" to "db1", "name" to "postgres", "type" to "database", "status" to "exited", "url" to null, "project" to "Sites", "environment" to "production", "canControl" to true, "containers" to emptyList<String>(), "meta" to obj()),
        ))
        override suspend fun action(uuid: String, action: String) { actions += "$uuid:$action" }
        override suspend fun logs(uuid: String, container: String) = "10:00 started\n10:01 ERROR upstream failed, sent Authorization: Bearer abc.def-ghi\n10:02 ok\n"
    }
    private class Bot : BotControl {
        val replies = mutableListOf<String>()
        override suspend fun reply(id: Long, text: String) { replies += "$id:$text" }
        override suspend fun overview() = obj("users" to 5)
        override suspend fun decide(id: Long, decision: String) = obj(); override suspend fun backup() = byteArrayOf()
    }

    private fun owner(db: Store) { val t = randomToken(); db.prepareSetup(t); check(db.setup(t, "owner", password)) }
    private fun ApplicationTestBuilder.start(db: Store, projects: Projects = Projects(), bot: Bot = Bot()): HttpClient {
        application { adminModule(db, projects, bot, origin) }
        return createClient { followRedirects = false }
    }
    private fun HttpRequestBuilder.page(cookie: String? = null, csrf: String? = null) {
        header("Origin", origin); header("X-Admin-Request", "1"); contentType(ContentType.Application.Json)
        if (cookie != null) header(HttpHeaders.Cookie, "admin_session=$cookie"); if (csrf != null) header("X-CSRF-Token", csrf)
    }
    /** Signs in through the panel and returns the session token (the CSRF token is its digest). */
    private suspend fun HttpClient.signIn(username: String, secret: String): String {
        val login = post("/api/login") { page(); setBody(obj("username" to username, "password" to secret).toString()) }
        assertEquals(HttpStatusCode.OK, login.status, login.bodyAsText())
        return Regex("admin_session=([^;]+)").find(login.headers.getAll(HttpHeaders.SetCookie)!!.joinToString())!!.groupValues[1]
    }
    private suspend fun HttpResponse.json() = Json.parseToJsonElement(bodyAsText()).jsonObject

    private suspend fun HttpClient.register(redirect: String = claude, method: String = "none") =
        post("/oauth/register") { contentType(ContentType.Application.Json); setBody(obj("client_name" to "Claude", "redirect_uris" to listOf(redirect), "token_endpoint_auth_method" to method).toString()) }

    private class Pkce { val verifier = randomToken() + "-pkce"; val challenge = OAuth.challenge(verifier) }

    /** Runs the authorization request and returns the consent request ID from the panel redirect. */
    private suspend fun HttpClient.authorize(client: String, pkce: Pkce, redirect: String = claude, state: String = "st-1"): String {
        val r = get("/oauth/authorize") {
            parameter("response_type", "code"); parameter("client_id", client); parameter("redirect_uri", redirect); parameter("code_challenge", pkce.challenge)
            parameter("code_challenge_method", "S256"); parameter("state", state); parameter("scope", OAuth.scopes.keys.joinToString(" ") + " offline_access"); parameter("resource", "$origin/mcp")
        }
        assertEquals(HttpStatusCode.Found, r.status, r.bodyAsText())
        return r.headers[HttpHeaders.Location]!!.substringAfter("#authorize=")
    }
    private suspend fun HttpClient.approve(request: String, session: String, scopes: List<String> = OAuth.scopes.keys.toList()): String {
        val r = post("/api/oauth/approve") { page(session, digest("csrf:$session")); setBody(obj("id" to request, "scopes" to scopes).toString()) }
        assertEquals(HttpStatusCode.OK, r.status, r.bodyAsText())
        return r.json().str("redirect")
    }
    private suspend fun HttpClient.token(vararg params: Pair<String, String>) = post("/oauth/token") { setBody(FormDataContent(Parameters.build { params.forEach { (k, v) -> append(k, v) } })) }
    private fun code(redirect: String) = Url(redirect).parameters["code"]!!

    /** A whole connection as Claude makes it: register, authorize, approve as the signed-in account, exchange the code. */
    private suspend fun HttpClient.connect(session: String, scopes: List<String> = OAuth.scopes.keys.toList()): JsonObject {
        val client = register().json().str("client_id"); val pkce = Pkce()
        val redirect = approve(authorize(client, pkce), session, scopes)
        val r = token("grant_type" to "authorization_code", "code" to code(redirect), "client_id" to client, "redirect_uri" to claude, "code_verifier" to pkce.verifier, "resource" to "$origin/mcp")
        assertEquals(HttpStatusCode.OK, r.status, r.bodyAsText())
        return JsonObject(r.json() + ("client_id" to JsonPrimitive(client)))
    }

    private suspend fun HttpClient.rpc(token: String, method: String, params: JsonObject = obj(), id: Int? = 1) = post("/mcp") {
        header(HttpHeaders.Authorization, "Bearer $token"); header("MCP-Protocol-Version", "2025-06-18"); contentType(ContentType.Application.Json)
        setBody(JsonObject(mapOf("jsonrpc" to JsonPrimitive("2.0"), "method" to JsonPrimitive(method), "params" to params) + (if (id == null) emptyMap() else mapOf("id" to JsonPrimitive(id)))).toString())
    }
    private suspend fun HttpClient.tool(token: String, name: String, args: JsonObject = obj()): Pair<Boolean, String> {
        val result = rpc(token, "tools/call", obj("name" to name, "arguments" to args)).json()["result"]!!.jsonObject
        return (result["isError"] == JsonPrimitive(true)) to result["content"]!!.jsonArray[0].jsonObject.str("text")
    }
    private suspend fun HttpClient.toolJson(token: String, name: String, args: JsonObject = obj()): JsonObject {
        val (error, text) = tool(token, name, args); assertFalse(error, text); return Json.parseToJsonElement(text).jsonObject
    }

    @Test fun `discovery sends Claude to the authorization server`() = testApplication {
        Store(":memory:").use { db ->
            owner(db); val http = start(db)
            val challenge = http.post("/mcp") { contentType(ContentType.Application.Json); setBody("{}") }
            assertEquals(HttpStatusCode.Unauthorized, challenge.status)
            assertContains(challenge.headers[HttpHeaders.WWWAuthenticate]!!, "resource_metadata=\"$origin/.well-known/oauth-protected-resource/mcp\"")
            val resource = http.get("/.well-known/oauth-protected-resource/mcp").json()
            assertEquals("$origin/mcp", resource.str("resource")); assertEquals(listOf(origin), resource["authorization_servers"]!!.jsonArray.map { it.jsonPrimitive.content })
            val server = http.get("/.well-known/oauth-authorization-server").json()
            assertEquals("$origin/oauth/register", server.str("registration_endpoint"))
            assertEquals(listOf("S256"), server["code_challenge_methods_supported"]!!.jsonArray.map { it.jsonPrimitive.content })
            assertTrue("none" in server["token_endpoint_auth_methods_supported"]!!.jsonArray.map { it.jsonPrimitive.content })
            // Codes may only go to Claude or this computer.
            val evil = http.register("https://evil.example/callback")
            assertEquals(HttpStatusCode.BadRequest, evil.status); assertEquals("invalid_redirect_uri", evil.json().str("error"))
            val bad = http.get("/mcp") { header(HttpHeaders.Authorization, "Bearer sca_${"x".repeat(43)}") }
            assertEquals(HttpStatusCode.Unauthorized, bad.status); assertContains(bad.headers[HttpHeaders.WWWAuthenticate]!!, "error=\"invalid_token\"")
            // Public clients get no secret at all (not a null one).
            assertFalse("client_secret" in http.register().json())
            assertTrue(http.register(method = "client_secret_post").json().str("client_secret").startsWith("mcs_"))
        }
    }

    @Test fun `the owner connects Claude and reads the panel through tools`() = testApplication {
        Store(":memory:").use { db ->
            owner(db); val http = start(db)
            val log = AppLog(db, seedApps = true); val today = LocalDate.now(ZoneOffset.UTC)
            log.import(obj("repo" to "TarasOsiris/caption-bro", "commits" to listOf(obj("sha" to "a".repeat(40), "message" to "Fix export on Android\n\nHow to test:\nExpect: it works\n\nCo-Authored-By: Claude <noreply@anthropic.com>",
                "date" to "${today}T09:00:00Z", "author" to "Taras"))))
            val captions = log.apps().first { it.str("slug") == "captions-bro" }.long("id")
            log.importPurchases(obj("app" to captions, "currency" to "USD", "days" to listOf(
                obj("day" to today.toString(), "revenue" to 10.5, "transactions" to 2, "subscriptions" to 1, "trials" to 3),
                obj("day" to today.minusDays(8).toString(), "revenue" to 4, "transactions" to 1), obj("day" to today.minusDays(14).toString()))))
            val session = http.signIn("owner", password)
            val tokens = http.connect(session, scopes = listOf("apps", "customers", "infra"))
            val access = tokens.str("access_token"); assertTrue(access.startsWith("sca_")); assertTrue(tokens.str("refresh_token").startsWith("scr_"))
            assertEquals("apps customers infra", tokens.str("scope")); assertEquals(3600, tokens.long("expires_in"))

            val init = http.rpc(access, "initialize", obj("protocolVersion" to "2025-06-18", "capabilities" to obj(), "clientInfo" to obj("name" to "test", "version" to "1"))).json()["result"]!!.jsonObject
            assertEquals("2025-06-18", init.str("protocolVersion")); assertEquals("smashy-control", init["serverInfo"]!!.jsonObject.str("name"))
            assertEquals(HttpStatusCode.Accepted, http.rpc(access, "notifications/initialized", id = null).status)
            val tools = http.rpc(access, "tools/list").json()["result"]!!.jsonObject["tools"]!!.jsonArray.map { it.jsonObject.str("name") }
            assertTrue(listOf("list_apps", "get_changes", "list_customers", "list_projects", "get_project_logs").all { it in tools }, tools.toString())
            // Acting needs its own permission.
            assertTrue(tools.none { it in setOf("project_action", "reply_to_bot_feedback", "decide_bot_claim") }, tools.toString())

            assertTrue(http.toolJson(access, "list_apps")["apps"]!!.jsonArray.any { it.jsonObject.str("slug") == "captions-bro" })
            val changes = http.toolJson(access, "get_changes", obj("app" to "captions", "include_details" to true))["changes"]!!.jsonArray.map { it.jsonObject }
            val fix = changes.single(); assertEquals("fix", fix.str("type")); assertEquals("Taras", fix.str("author")); assertEquals(listOf("Claude"), fix["aiCoauthors"]!!.jsonArray.map { it.jsonPrimitive.content })
            assertContains(fix.str("details"), "How to test:")
            log.importPurchases(obj("app" to captions, "currency" to "USD", "days" to listOf(
                obj("day" to today.minusDays(1).toString(), "revenue" to 0, "mrr" to 120.5, "actives" to 40, "activeTrials" to 3, "trialConversions" to 2, "completedTrials" to 4, "newCustomers" to 30),
                obj("day" to today.minusDays(2).toString(), "revenue" to 0, "mrr" to 118, "actives" to 39, "activeTrials" to 5, "trialConversions" to 1, "completedTrials" to 4, "newCustomers" to 20))))
            Insights(db).importReviews(obj("app" to captions, "reviews" to listOf(
                obj("store" to "app_store", "id" to "r1", "at" to System.currentTimeMillis() - 3_600_000, "rating" to 1, "title" to "Broken", "body" to "Export fails", "territory" to "USA"),
                obj("store" to "play", "id" to "r2", "at" to System.currentTimeMillis() - 7_200_000, "rating" to 5, "body" to "Great", "language" to "de", "version" to "0.1.18"))))
            val unhappy = http.toolJson(access, "get_reviews", obj("app" to "captions", "max_rating" to 2))
            assertEquals(1, unhappy.long("count")); assertEquals("Export fails", unhappy["reviews"]!!.jsonArray[0].jsonObject.str("text"))
            assertEquals("United States", unhappy["reviews"]!!.jsonArray[0].jsonObject.str("country"))
            // App Store territories are three letters: UKR is Ukraine, never the United Kingdom.
            assertEquals("Ukraine", countryName("UKR")); assertEquals("United Kingdom", countryName("gb")); assertEquals("🇺🇦 Ukraine", countryLabel("ua")); assertEquals("Ukrainian", languageName("uk"))
            val revenue = http.toolJson(access, "get_revenue", obj("app" to "captions-bro", "days" to 7))
            assertEquals(10.5, revenue["total"]!!.jsonObject.num("revenue")); assertEquals(4.0, revenue["previousPeriod"]!!.jsonObject.num("revenue"))
            // Today is not over: the comparison is between the seven full days to yesterday and the seven before them.
            assertEquals(0.0, revenue["fullDays"]!!.jsonObject.num("revenue"))
            assertEquals(listOf(today.minusDays(7), today.minusDays(1), today.minusDays(14), today.minusDays(8)).map { it.toString() }, listOf("fullDays", "previousPeriod").flatMap { k -> listOf("from", "to").map { revenue[k]!!.jsonObject.str(it) } })
            // The import does not reach back 30 days: no comparison, and the first day it has.
            val month = http.toolJson(access, "get_revenue", obj("app" to "captions-bro", "days" to 30))
            assertFalse("previousPeriod" in month); assertEquals(today.minusDays(14).toString(), month.str("dataFrom")); assertFalse("newCustomers" in month["total"]!!.jsonObject, "the first days lack it")
            val total = revenue["total"]!!.jsonObject
            assertEquals(120.5, total.num("mrr")); assertEquals(40, total.long("activeSubscriptions")); assertEquals(3, total.long("activeTrials"))
            assertEquals(37.5, total.num("trialConversionPct")); assertEquals(50, total.long("newCustomers"))
            assertEquals(3, revenue["series"]!!.jsonArray.size)
            val marked = http.toolJson(access, "mark_change", obj("change_id" to fix.long("id")))
            assertEquals(true, marked["marked"]?.jsonPrimitive?.boolean)

            val projects = http.toolJson(access, "list_projects", obj("status" to "problems"))["resources"]!!.jsonArray.map { it.jsonObject.str("name") }
            assertEquals(listOf("postgres"), projects)
            val logs = http.toolJson(access, "get_project_logs", obj("project" to "studio site", "filter" to "error"))
            assertEquals(1, logs.long("matchingLines")); assertContains(logs.str("logs"), "Bearer [redacted]"); assertFalse(logs.str("logs").contains("abc.def"))
            assertTrue(db.audits().any { it.str("target") == "web1" && it.str("action") == "logs" && it.str("actor") == "owner via Claude" })

            val (error, message) = http.tool(access, "get_changes", obj("app" to "nope"))
            assertTrue(error); assertContains(message, "captions-bro")
            assertEquals(-32602, http.rpc(access, "tools/call", obj("name" to "restart_everything")).json()["error"]!!.jsonObject.long("code"))
            assertEquals(-32601, http.rpc(access, "resources/list").json()["error"]!!.jsonObject.long("code"))
            assertEquals(HttpStatusCode.BadRequest, http.post("/mcp") { header(HttpHeaders.Authorization, "Bearer $access"); header("MCP-Protocol-Version", "1999-01-01"); setBody("{}") }.status)

            // Refresh tokens rotate; a used one coming back ends the connection.
            val refreshed = http.token("grant_type" to "refresh_token", "refresh_token" to tokens.str("refresh_token"), "client_id" to tokens.str("client_id")).json()
            assertNotEquals(access, refreshed.str("access_token"))
            assertEquals(HttpStatusCode.OK, http.rpc(refreshed.str("access_token"), "ping").status)
            val reuse = http.token("grant_type" to "refresh_token", "refresh_token" to tokens.str("refresh_token"), "client_id" to tokens.str("client_id"))
            assertEquals(HttpStatusCode.BadRequest, reuse.status); assertEquals("invalid_grant", reuse.json().str("error"))
            assertEquals(HttpStatusCode.Unauthorized, http.rpc(refreshed.str("access_token"), "ping").status)
        }
    }

    @Test fun `customer analysis tools share the panel result and require the approved scopes`() = testApplication {
        Store(":memory:").use { db ->
            owner(db)
            val log = AppLog(db, seedApps = true)
            val app = log.apps().first { it.str("slug") == "captions-bro" }.long("id")
            val customer = "\$RCAnonymousID:test-customer"
            log.importPortraits(obj("app" to app, "project" to "proj1234567", "all" to listOf(customer),
                "customers" to listOf(obj("id" to customer, "status" to "active", "spent" to 0))))
            val http = start(db)
            val session = http.signIn("owner", password)
            val reader = http.connect(session, listOf("customers")).str("access_token")
            val writer = http.connect(session, listOf("customers", "actions")).str("access_token")
            val actionsOnly = http.connect(session, listOf("apps", "actions")).str("access_token")
            val args = obj("app" to "captions-bro", "customer" to customer)

            assertEquals("none", http.toolJson(reader, "get_customer_analysis", args).str("status"))
            val readerTools = http.rpc(reader, "tools/list").json()["result"]!!.jsonObject["tools"]!!.jsonArray.map { it.jsonObject.str("name") }
            assertTrue("list_customer_analyses" in readerTools && "request_customer_analysis" !in readerTools, readerTools.toString())
            val empty = http.toolJson(reader, "list_customer_analyses")
            assertEquals(0, empty["summary"]!!.jsonObject.long("customers")); assertEquals(0, empty.long("matching")); assertNull(empty["analyses"]); assertNull(empty["nextBefore"])
            val notListed = http.rpc(actionsOnly, "tools/call", obj("name" to "list_customer_analyses", "arguments" to obj())).json()
            assertEquals(-32602, notListed["error"]!!.jsonObject.long("code"))
            for (token in listOf(reader, actionsOnly)) {
                val response = http.rpc(token, "tools/call", obj("name" to "request_customer_analysis", "arguments" to args)).json()
                assertEquals(-32602, response["error"]!!.jsonObject.long("code"))
            }
            val hidden = http.rpc(actionsOnly, "tools/call", obj("name" to "get_customer_analysis", "arguments" to args)).json()
            assertEquals(-32602, hidden["error"]!!.jsonObject.long("code"))

            val queued = http.toolJson(writer, "request_customer_analysis", args)
            assertEquals("queued", queued.str("status"))
            assertEquals(queued, http.toolJson(writer, "request_customer_analysis", args))
            assertEquals(queued, http.toolJson(reader, "get_customer_analysis", args))
            val hostToken = db.setting("host_token")!!
            val job = http.get("/internal/ai/next") { header("X-Host-Token", hostToken) }.json()
            assertEquals(queued["job"]!!.jsonObject.long("id"), job.long("id"))
            val answer = obj("headline" to "The customer tried an export.", "summary" to "Check the export flow.",
                "outlook" to obj("verdict" to "too early to tell"), "sections" to emptyList<String>())
            val finished = http.post("/internal/ai/finish") {
                header("X-Host-Token", hostToken)
                contentType(ContentType.Application.Json)
                setBody(obj("id" to job.long("id"), "result" to answer, "model" to "gpt-test").toString())
            }
            assertEquals(HttpStatusCode.OK, finished.status)
            val saved = http.toolJson(reader, "get_customer_analysis", args)
            assertEquals(answer, saved["analysis"]!!.jsonObject["result"])
            val panel = http.get("/api/customer/analysis") {
                page(session)
                parameter("app", app)
                parameter("id", customer)
            }.json()
            assertEquals(panel, saved)
            val listed = http.toolJson(reader, "list_customer_analyses", obj("app" to "captions"))
            val row = listed["analyses"]!!.jsonArray.single().jsonObject
            assertEquals(listOf(customer, "done", "owner via Claude", "captions-bro"), listOf("customer", "status", "requestedBy", "app").map { row.str(it) })
            assertEquals(obj("jobId" to job.long("id"), "generatedAt" to row.str("finishedAt"), "model" to "gpt-test", "headline" to "The customer tried an export.", "verdict" to "too early to tell"), row["analysis"])
            assertEquals(1, listed["summary"]!!.jsonObject.long("withSavedAnalysis"))
            assertTrue(db.audits().any { it.str("action") == "ai-analysis" && it.str("actor") == "owner via Claude" })
        }
    }

    @Test fun `new and migrated connections can refresh after months of inactivity`() = testApplication {
        Store(":memory:").use { db ->
            owner(db)
            val http = start(db)
            val session = http.signIn("owner", password)
            val current = http.connect(session)
            val legacy = http.connect(session)
            val expired = http.connect(session)
            val now = System.currentTimeMillis()
            val month = 30L * 86_400_000
            db.execute("UPDATE oauth_tokens SET expires=? WHERE hash=?", now + month, digest(legacy.str("refresh_token")))
            db.execute("UPDATE oauth_tokens SET expires=? WHERE hash=?", now - 1, digest(expired.str("refresh_token")))

            val oauth = OAuth(db, origin)
            val later = now + 4 * month
            assertEquals(2, oauth.grants(later).size)
            assertTrue(oauth.grants(later).all { it["expires"] == JsonNull })
            fun refreshRequest(tokens: JsonObject) = Parameters.build {
                append("grant_type", "refresh_token")
                append("refresh_token", tokens.str("refresh_token"))
                append("client_id", tokens.str("client_id"))
            }

            assertEquals("invalid_grant", assertFailsWith<OAuthError> { oauth.token(refreshRequest(expired), null, now) }.error)
            for (tokens in listOf(current, legacy)) {
                assertNull(oauth.bearer(tokens.str("access_token"), later))
                val request = refreshRequest(tokens)
                val renewed = oauth.token(request, null, later)
                assertNotNull(oauth.bearer(renewed.str("access_token"), later))
                assertNotEquals(tokens.str("refresh_token"), renewed.str("refresh_token"))
                assertEquals("invalid_grant", assertFailsWith<OAuthError> { oauth.token(request, null, later) }.error)
                assertNull(oauth.bearer(renewed.str("access_token"), later))
            }
        }
    }

    @Test fun `codes need their PKCE verifier, are single use and only reach registered redirects`() = testApplication {
        Store(":memory:").use { db ->
            owner(db); val http = start(db); val session = http.signIn("owner", password)
            val client = http.register().json().str("client_id"); val pkce = Pkce()
            val redirect = http.approve(http.authorize(client, pkce, state = "abc"), session)
            assertTrue(redirect.startsWith("$claude?code=")); assertEquals("abc", Url(redirect).parameters["state"]); assertEquals(origin, Url(redirect).parameters["iss"])
            val wrong = http.token("grant_type" to "authorization_code", "code" to code(redirect), "client_id" to client, "code_verifier" to Pkce().verifier)
            assertEquals("invalid_grant", wrong.json().str("error"))
            val other = http.register().json().str("client_id")
            assertEquals("invalid_grant", http.token("grant_type" to "authorization_code", "code" to code(redirect), "client_id" to other, "code_verifier" to pkce.verifier).json().str("error"))
            val ok = http.token("grant_type" to "authorization_code", "code" to code(redirect), "client_id" to client, "code_verifier" to pkce.verifier).json()
            assertEquals(HttpStatusCode.OK, http.rpc(ok.str("access_token"), "ping").status)
            // Replaying the code ends the connection it created.
            assertEquals("invalid_grant", http.token("grant_type" to "authorization_code", "code" to code(redirect), "client_id" to client, "code_verifier" to pkce.verifier).json().str("error"))
            assertEquals(HttpStatusCode.Unauthorized, http.rpc(ok.str("access_token"), "ping").status)

            // An unregistered redirect is answered here, never followed.
            val stray = http.get("/oauth/authorize") { parameter("response_type", "code"); parameter("client_id", client); parameter("redirect_uri", "https://claude.ai/elsewhere"); parameter("code_challenge", pkce.challenge); parameter("code_challenge_method", "S256") }
            assertEquals(HttpStatusCode.BadRequest, stray.status); assertNull(stray.headers[HttpHeaders.Location])
            val noPkce = http.get("/oauth/authorize") { parameter("response_type", "code"); parameter("client_id", client); parameter("redirect_uri", claude); parameter("state", "s") }
            assertEquals(HttpStatusCode.Found, noPkce.status); assertEquals("invalid_request", Url(noPkce.headers[HttpHeaders.Location]!!).parameters["error"])
            // Claude Code's loopback redirect matches on any port.
            val local = http.register("http://localhost:33418/callback").json().str("client_id")
            val consent = http.authorize(local, pkce, redirect = "http://localhost:40123/callback")
            val pending = http.get("/api/oauth/request?id=$consent") { header(HttpHeaders.Cookie, "admin_session=$session") }.json()
            assertEquals(true, pending["loopback"]?.jsonPrimitive?.boolean); assertEquals("localhost", pending.str("host"))
            val denied = http.post("/api/oauth/deny") { page(session, digest("csrf:$session")); setBody(obj("id" to consent).toString()) }.json().str("redirect")
            assertEquals("access_denied", Url(denied).parameters["error"]); assertTrue(denied.startsWith("http://localhost:40123/callback?"))
            // Consent needs a signed-in account and the panel's CSRF token.
            assertEquals(HttpStatusCode.Unauthorized, http.get("/api/oauth/request?id=$consent").status)
            val again = http.authorize(client, pkce)
            assertEquals(HttpStatusCode.Forbidden, http.post("/api/oauth/approve") { page(session); setBody(obj("id" to again, "scopes" to listOf("apps")).toString()) }.status)
        }
    }

    @Test fun `members only reach the app log, and owner events end connections`() = testApplication {
        Store(":memory:").use { db ->
            owner(db); val http = start(db)
            val invite = db.inviteMember("partner@example.com", "apps"); db.acceptInvite(invite, "partner password for tests")
            val member = http.signIn("partner@example.com", "partner password for tests")
            val tokens = http.connect(member)
            assertEquals("apps", tokens.str("scope"))
            val tools = http.rpc(tokens.str("access_token"), "tools/list").json()["result"]!!.jsonObject["tools"]!!.jsonArray.map { it.jsonObject.str("name") }
            assertTrue("get_changes" in tools && "mark_change" in tools); assertTrue(tools.none { it in setOf("list_customers", "get_customer", "list_projects", "get_project_logs", "get_bot_overview") }, tools.toString())
            assertEquals(-32602, http.rpc(tokens.str("access_token"), "tools/call", obj("name" to "list_customers", "arguments" to obj("app" to "captions-bro"))).json()["error"]!!.jsonObject.long("code"))
            assertEquals(HttpStatusCode.Forbidden, http.get("/api/oauth/grants") { header(HttpHeaders.Cookie, "admin_session=$member") }.status)

            val session = http.signIn("owner", password)
            val mine = http.connect(session, scopes = listOf("apps", "customers"))
            assertEquals("apps customers", mine.str("scope"))
            val grants = http.get("/api/oauth/grants") { header(HttpHeaders.Cookie, "admin_session=$session") }.json()
            assertEquals("$origin/mcp", grants.str("mcp"))
            val list = grants["connections"]!!.jsonArray.map { it.jsonObject }
            assertEquals(2, list.size); val partner = list.single { it.str("member") == "partner@example.com" }
            assertEquals(HttpStatusCode.OK, http.post("/api/oauth/grants/${partner.long("id")}/revoke") { page(session, digest("csrf:$session")) }.status)
            assertEquals(HttpStatusCode.Unauthorized, http.rpc(tokens.str("access_token"), "ping").status)
            assertEquals(HttpStatusCode.OK, http.rpc(mine.str("access_token"), "ping").status)
            // A password change signs out every session, Claude connections included.
            check(db.changePassword(password, "another owner password here"))
            assertEquals(HttpStatusCode.Unauthorized, http.rpc(mine.str("access_token"), "ping").status)
        }
    }

    @Test fun `admin members can grant Claude everything, and act under their own name`() = testApplication {
        Store(":memory:").use { db ->
            owner(db); val projects = Projects(); val http = start(db, projects)
            db.acceptInvite(db.inviteMember("partner@example.com", "admin"), "partner password for tests")
            val member = http.signIn("partner@example.com", "partner password for tests")
            val tokens = http.connect(member)
            assertEquals("apps customers infra actions", tokens.str("scope"))
            val tools = http.rpc(tokens.str("access_token"), "tools/list").json()["result"]!!.jsonObject["tools"]!!.jsonArray.map { it.jsonObject.str("name") }
            assertTrue(listOf("list_customers", "get_customer", "list_projects", "project_action").all { it in tools }, tools.toString())
            http.toolJson(tokens.str("access_token"), "project_action", obj("project" to "studio site", "action" to "restart"))
            assertEquals(listOf("web1:restart"), projects.actions)
            assertTrue(db.rows("SELECT actor FROM audit").any { it.str("actor") == "member:partner@example.com via Claude" })
            assertEquals(HttpStatusCode.OK, http.get("/api/oauth/grants") { header(HttpHeaders.Cookie, "admin_session=$member") }.status)
            // Back to the app log: the connection keeps only what that role may read.
            db.setMemberRole("partner@example.com", "apps")
            assertEquals(-32602, http.rpc(tokens.str("access_token"), "tools/call", obj("name" to "list_customers", "arguments" to obj("app" to "captions-bro"))).json()["error"]!!.jsonObject.long("code"))
        }
    }

    @Test fun `with the actions permission Claude can restart projects and answer the bot, audited`() = testApplication {
        Store(":memory:").use { db ->
            owner(db); val projects = Projects(); val bot = Bot(); val http = start(db, projects, bot)
            val session = http.signIn("owner", password)
            val tokens = http.connect(session)
            assertEquals("apps customers infra actions", tokens.str("scope"))
            val access = tokens.str("access_token")
            val list = http.rpc(access, "tools/list").json()["result"]!!.jsonObject["tools"]!!.jsonArray.map { it.jsonObject }
            val restart = list.single { it.str("name") == "project_action" }
            assertEquals(true, restart["annotations"]!!.jsonObject["destructiveHint"]?.jsonPrimitive?.boolean)
            assertEquals("Accepted by Coolify. The outcome reconciles in a minute or two: check get_operations.", http.toolJson(access, "project_action", obj("project" to "studio site", "action" to "restart")).str("result"))
            assertEquals(listOf("web1:restart"), projects.actions)
            val (refused, why) = http.tool(access, "project_action", obj("project" to "studio site", "action" to "redeploy"))
            assertTrue(refused); assertContains(why, "Redeploy is available for applications")
            http.toolJson(access, "reply_to_bot_feedback", obj("feedback_id" to 7, "text" to "Thanks, fixed in the next update."))
            assertEquals(listOf("7:Thanks, fixed in the next update."), bot.replies)
            assertEquals("approve", http.toolJson(access, "decide_bot_claim", obj("claim_id" to 3, "decision" to "approve")).str("decision"))
            val audit = db.audits().filter { it.str("actor") == "owner via Claude" }.map { "${it.str("target")} ${it.str("action")} ${it.str("outcome")}" }
            assertTrue(listOf("web1 restart accepted", "feedback:7 reply accepted", "claim:3 approve accepted").all { it in audit }, audit.toString())
            // Members never get it, even when Claude asks.
            val invite = db.inviteMember("partner@example.com", "apps"); db.acceptInvite(invite, "partner password for tests")
            assertEquals("apps", http.connect(http.signIn("partner@example.com", "partner password for tests")).str("scope"))
        }
    }

    @Test fun `testing queue, versions and customers at risk read like the panel`() = runBlocking {
        Store(":memory:").use { db ->
            val log = AppLog(db, seedApps = true); val app = log.apps().first { it.str("slug") == "captions-bro" }.long("id"); val now = System.currentTimeMillis(); val hour = 3_600_000L
            fun at(ms: Long) = java.time.Instant.ofEpochMilli(ms).toString()
            val guide = "Fixes the export.\n\nHow to test:\nWhere: iOS › Editor\n1. Export a video.\nExpect: It finishes."
            log.import(obj("repo" to "TarasOsiris/caption-bro", "commits" to listOf(
                obj("sha" to "b".repeat(40), "message" to "Speed up export on iPhone\n\n$guide", "date" to at(now - 50 * hour), "author" to "Taras"),
                obj("sha" to "c".repeat(40), "message" to "Fix the iPhone timeline\n\n$guide", "date" to at(now - 3 * hour), "author" to "Taras"),
                obj("sha" to "d".repeat(40), "message" to "Update docs\n\nHow to test: nothing to test — docs only", "date" to at(now - 3 * hour), "author" to "Taras"))))
            log.importReleases(obj("app" to app, "releases" to listOf(
                obj("key" to "asc:1.11", "platform" to "ios", "store" to "app_store", "status" to "READY_FOR_SALE", "version" to "1.11", "at" to now - 100 * hour),
                obj("key" to "tf:171", "platform" to "ios", "store" to "testflight", "status" to "VALID", "version" to "1.12", "build" to "171", "at" to now - 48 * hour),
                obj("key" to "tf:172", "platform" to "ios", "store" to "testflight", "status" to "VALID", "version" to "1.12", "build" to "172", "at" to now - hour))))
            log.importPortraits(obj("app" to app, "project" to "proj1234567", "customers" to listOf(
                obj("id" to "leaving", "status" to "active", "spent" to 39.98, "revenuecat" to obj("subscriptions" to listOf(obj("product" to "Yearly", "period" to "year", "status" to "active", "autoRenew" to "will_not_renew", "periodEndsAt" to now + 72 * hour, "access" to true, "usd" to 39.98)))),
                obj("id" to "staying", "status" to "active", "spent" to 4.99, "revenuecat" to obj("country" to "UA", "attributes" to obj("\$displayName" to "Olena K", "\$email" to "olena@example.com"), "subscriptions" to listOf(obj("product" to "Monthly", "period" to "month", "status" to "active", "autoRenew" to "will_renew", "access" to true, "usd" to 4.99))),
                    "posthog" to obj("persons" to listOf("9c8817f3-e912-5613-bc9f-424afd9980a9"), "firstSeen" to now - 20 * 24 * hour, "lastSeen" to now - hour, "events" to 6, "days" to 2, "sessions" to 2,
                        "properties" to obj("\$geoip_city_name" to "Lviv", "\$geoip_subdivision_1_name" to "Lviv", "\$geoip_country_name" to "Ukraine", "\$geoip_country_code" to "UA", "captions_style" to "bold"),
                        "top" to listOf(listOf("export_started", 3, now - hour), listOf("\$identify", 9, now - hour)),
                        "recent" to listOf(listOf(now - 26 * hour, "\$screen", "s1", "1.11", "Projects", obj()), listOf(now - 26 * hour + 60_000, "project_opened", "s1", "1.11", "Projects", obj()),
                            listOf(now - 2 * hour, "\$screen", "s2", "1.11", "Editor", obj()), listOf(now - 2 * hour + 1000, "export_started", "s2", "1.11", "Editor", obj("format" to "mp4")),
                            listOf(now - 2 * hour + 2000, "export_started", "s2", "1.11", "Editor", obj("format" to "mp4")), listOf(now - 2 * hour + 300_000, "export_failed", "s2", "1.11", "Editor", obj("reason" to "disk full")))),
                    "sentry" to obj("issues" to listOf(obj("id" to "7574346377", "shortId" to "CAPTIONS-BRO-3", "title" to "Export crashed", "level" to "fatal", "unhandled" to true, "platform" to "ios", "events" to 3, "firstSeen" to now - 2 * hour, "lastSeen" to now - hour, "versions" to listOf("1.11"))),
                        "days" to listOf(listOf(java.time.LocalDate.now(ZoneOffset.UTC).toString(), "7574346377", 3)))),
                // A lifetime grant from the RevenueCat dashboard, with RevenueCat's placeholder first-seen date (Aug 1, 2013).
                obj("id" to "gifted", "status" to "active", "spent" to 0, "posthog" to obj("firstSeen" to now - 40 * 24 * hour),
                    "revenuecat" to obj("firstSeen" to 1_375_340_400_000L, "subscriptions" to listOf(obj("store" to "promotional", "status" to "active", "autoRenew" to "will_not_renew", "periodEndsAt" to now + 200L * 365 * 24 * hour, "access" to true, "usd" to 0))))),
                "all" to listOf("leaving", "staying", "gifted"), "links" to obj("posthog" to 77, "posthogMatched" to 1, "sentry" to 1, "sentryMatched" to 1)))
            val mcp = Mcp(log, db, Projects(), Bot(), null, emptyList())
            suspend fun call(name: String, args: JsonObject): JsonObject {
                val result = mcp.handle(obj("jsonrpc" to "2.0", "id" to 1, "method" to "tools/call", "params" to obj("name" to name, "arguments" to args)), Grant(1, null, OAuth.scopes.keys, "test"))["result"]!!.jsonObject
                assertNotEquals(JsonPrimitive(true), result["isError"], result.toString())
                return Json.parseToJsonElement(result["content"]!!.jsonArray[0].jsonObject.str("text")).jsonObject
            }
            val testing = call("get_testing_queue", obj("app" to "captions-bro", "platform" to "ios"))
            assertEquals("1.11", testing["productionSince"]!!.jsonArray[0].jsonObject.str("version")); assertEquals(0, testing.long("checked"))
            val queue = testing["list"]!!.jsonArray.map { it.jsonObject }
            assertEquals(listOf("Fix the iPhone timeline", "Speed up export on iPhone"), queue.map { it.str("title") })
            assertEquals("TestFlight 1.12 (172)", queue[0]["firstBuild"]!!.jsonObject.str("name")); assertEquals("TestFlight 1.12 (171)", queue[1]["firstBuild"]!!.jsonObject.str("name"))
            assertContains(queue[0].str("howToTest"), "Export a video.")
            val version = call("get_version", obj("app" to "captions-bro", "platform" to "ios"))
            assertEquals("1.12", version.str("version")); assertEquals("1.11", version.str("previousVersion"))
            assertEquals(listOf("Speed up export on iPhone"), version["changes"]!!.jsonArray.map { it.jsonObject.str("title") })
            assertEquals(2, version["stores"]!!.jsonArray.size)
            val risky = call("list_customers", obj("app" to "captions-bro", "filter" to "at_risk"))
            assertEquals(listOf("leaving"), risky["customers"]!!.jsonArray.map { it.jsonObject.str("id") })
            assertEquals("turned off renewal", risky["customers"]!!.jsonArray[0].jsonObject["atRisk"]!!.jsonObject.str("reason"))
            assertEquals(3.33, risky["summary"]!!.jsonObject["atRiskMonthlyUsd"]!!.jsonPrimitive.double)
            assertEquals(listOf("leaving", "staying"), call("list_customers", obj("app" to "captions-bro", "filter" to "subscribers"))["customers"]!!.jsonArray.map { it.jsonObject.str("id") }.sorted())
            val gifted = call("get_customer", obj("app" to "captions-bro", "customer" to "gifted"))
            assertEquals("free access granted in RevenueCat, for life", gifted.str("state"))
            assertNull(gifted["revenuecat"]!!.jsonObject["firstSeen"])
            assertEquals(iso(now - 40 * 24 * hour), call("list_customers", obj("app" to "captions-bro", "search" to "gifted"))["customers"]!!.jsonArray[0].jsonObject.str("firstSeen"))

            // The list's summary and filters match the Customers tab.
            val summary = call("list_customers", obj("app" to "captions-bro"))["summary"]!!.jsonObject
            assertEquals(listOf(1L, 1L, 1L, 1L), listOf("subscribedNow", "cancelledStillRunning", "freeAccess", "hadACrash").map { summary.long(it) })
            assertEquals("Unknown", summary["bySource"]!!.jsonArray[0].jsonObject.str("label"))
            suspend fun only(filter: String) = call("list_customers", obj("app" to "captions-bro", "filter" to filter))["customers"]!!.jsonArray.map { it.jsonObject.str("id") }
            assertEquals(listOf("gifted"), only("free_access")); assertEquals(listOf("staying"), only("with_errors"))
            log.importPortraits(obj("app" to app, "project" to "proj1234567", "customers" to listOf(
                obj("id" to "free-user", "status" to "free", "spent" to 0, "revenuecat" to obj("subscriptions" to emptyList<String>(), "purchases" to emptyList<String>())),
                obj("id" to "lapsed-user", "status" to "expired", "spent" to 10)), "links" to obj("discovered" to 6, "pending" to 1, "posthog" to 77, "posthogMatched" to 1, "sentry" to 1, "sentryMatched" to 1)))
            assertEquals(listOf("free-user", "gifted", "lapsed-user"), only("non_paying").sorted())
            val nonPaying = call("list_customers", obj("app" to "captions-bro", "filter" to "non_paying"))
            assertEquals(3, nonPaying["summary"]!!.jsonObject.long("nonPaying"))
            assertEquals(1, nonPaying["summary"]!!.jsonObject.long("pending"))
            assertEquals("free user, no trial or purchase", call("get_customer", obj("app" to "captions-bro", "customer" to "free-user")).str("state"))

            // The portrait: overview, sessions step by step, errors per day and links.
            val staying = call("get_customer", obj("app" to "captions-bro", "customer" to "staying"))
            assertEquals("Lviv, Ukraine", staying["overview"]!!.jsonObject.str("location")); assertEquals("subscriber", staying.str("state"))
            assertEquals(mapOf("name" to "Olena K", "email" to "olena@example.com"), staying["contact"]!!.jsonObject.mapValues { it.value.jsonPrimitive.content })
            val found = call("list_customers", obj("app" to "captions-bro", "search" to "olena"))["customers"]!!.jsonArray.map { it.jsonObject }
            assertEquals(listOf("staying" to "Olena K"), found.map { it.str("id") to it.str("name") })
            assertEquals(mapOf("captions_style" to "bold"), staying["posthog"]!!.jsonObject["appSettings"]!!.jsonObject.mapValues { it.value.jsonPrimitive.content })
            assertEquals(listOf("export_started"), staying["posthog"]!!.jsonObject["topEvents"]!!.jsonArray.map { it.jsonObject.str("event") })
            val sessions = staying["sessions"]!!.jsonArray.map { it.jsonObject }
            assertEquals(2, sessions.size); assertEquals(listOf("Editor"), sessions[0]["screens"]!!.jsonArray.map { it.jsonPrimitive.content }); assertEquals(1L, sessions[0].long("failures"))
            val steps = sessions[0]["steps"]!!.jsonArray.map { it.jsonPrimitive.content }
            assertTrue(steps[1].endsWith("Export started ×2 (format: mp4)"), steps.toString()); assertTrue(steps[2].endsWith("FAILED Export failed (reason: disk full)"), steps.toString())
            val issue = staying["sentryIssues"]!!.jsonArray[0].jsonObject
            assertEquals(3L, issue["byDay"]!!.jsonObject.values.single().jsonPrimitive.long); assertContains(issue.str("url"), "/issues/7574346377/?query=")
            val links = staying["links"]!!.jsonObject
            assertTrue(links.str("posthogEvents").startsWith("https://us.posthog.com/project/77/sql?open_query=")); assertContains(links.str("sentry"), "rc_user_id")

            // Where versions stand against production.
            val next = call("get_version", obj("app" to "captions-bro", "platform" to "ios"))
            assertEquals("next", next.str("stage")); assertEquals("1.11", next["live"]!!.jsonObject.str("liveVersion"))
            assertEquals(listOf("1.12" to "next", "1.11" to "live"), next["versions"]!!.jsonArray.map { it.jsonObject.str("version") to it.jsonObject.str("stage") })
            assertEquals("app_store", call("get_version", obj("app" to "captions-bro", "platform" to "ios", "version" to "1.11"))["live"]!!.jsonObject.str("store"))

            val overview = call("get_app_overview", obj("app" to "captions-bro"))
            val ios = overview["platforms"]!!.jsonArray.map { it.jsonObject }.first { it.str("platform") == "ios" }
            assertEquals("1.11", ios["live"]!!.jsonObject.str("version")); assertEquals("1.12", ios["next"]!!.jsonObject.str("version"))
            assertEquals(2L, overview["testing"]!!.jsonObject.long("toCheck")); assertEquals(1L, overview["customers"]!!.jsonObject.long("atRisk"))
            // The apps overview's customers in brief: the same counts per app.
            val brief = log.customerSummary().first { it.long("appId") == app }
            assertEquals(listOf(1L, 1L), listOf(brief.long("atRisk"), brief.long("subscribedNow"))); assertEquals(3.33, brief["atRiskMonthly"]!!.jsonPrimitive.double)
            assertEquals(listOf("turned off renewal" to 1L), brief["riskReasons"]!!.jsonArray.map { it.jsonObject.str("reason") to it.jsonObject.long("customers") })
            assertEquals(3.33, overview["customers"]!!.jsonObject["riskReasons"]!!.jsonArray.single().jsonObject["monthlyUsd"]!!.jsonPrimitive.double)
            // What Codex reads for 1.12's release notes and for ranking the testing queue.
            val appJson = log.apps().first { it.long("id") == app }
            val notes = mcp.notesContext(appJson, "ios:1.12")
            assertEquals(listOf("Fix the iPhone timeline", "Speed up export on iPhone"), notes["changes"]!!.jsonArray.map { it.jsonObject.str("title") })
            // Only on TestFlight so far, it is still on its way to the App Store.
            assertEquals("App Store", notes.str("store"))
            assertEquals(listOf("Fix the iPhone timeline", "Speed up export on iPhone"), mcp.triageContext(appJson)["changes"]!!.jsonArray.map { it.jsonObject.str("title") })
            // A stray higher version from long before the live one (a build number once used as the version) is older, not next.
            log.importReleases(obj("app" to app, "releases" to listOf(obj("key" to "asc:39", "platform" to "ios", "store" to "app_store", "status" to "READY_FOR_DISTRIBUTION", "version" to "39", "at" to now - 230 * 24 * hour))))
            // Release notes stay when an import didn't read them, and clear when the store has none any more.
            fun notes() = log.releases(app).first { it.str("version") == "1.12" && it.str("store") == "app_store" }.str("notes")
            fun next(vararg extra: Pair<String, Any?>) = log.importReleases(obj("app" to app, "releases" to listOf(obj("key" to "asc:1.12", "platform" to "ios", "store" to "app_store", "status" to "PREPARE_FOR_SUBMISSION", "version" to "1.12", "at" to now - hour, *extra))))
            next("notes" to "Faster export"); next(); assertEquals("Faster export", notes())
            next("notes" to ""); assertEquals("", notes())
            // A dropped TestFlight build expiring long after isn't activity: it stays left behind.
            fun dropped(status: String) = log.importReleases(obj("app" to app, "releases" to listOf(obj("key" to "tf:50", "platform" to "ios", "store" to "testflight", "status" to status, "version" to "50", "build" to "1", "at" to now - 200 * 24 * hour))))
            dropped("VALID"); dropped("EXPIRED")
            val newest = call("get_version", obj("app" to "captions-bro", "platform" to "ios"))
            assertEquals("1.12", newest.str("version"))
            assertEquals(listOf("1.12" to "next", "1.11" to "live", "50" to "older", "39" to "older"), newest["versions"]!!.jsonArray.map { it.jsonObject.str("version") to it.jsonObject.str("stage") })
            assertEquals("1.12", call("get_app_overview", obj("app" to "captions-bro"))["platforms"]!!.jsonArray.map { it.jsonObject }.first { it.str("platform") == "ios" }["next"]!!.jsonObject.str("version"))
            log.importPortraits(obj("app" to app, "project" to "proj1234567", "customers" to listOf(
                obj("id" to "android", "status" to "free", "spent" to 0, "revenuecat" to obj("platform" to "iOS", "lastSeen" to now - hour, "appVersion" to "1.0"),
                    "posthog" to obj("os" to "Android", "lastSeen" to now, "recent" to listOf(listOf(now, "opened", "s1", "2.0", "Home", obj(), "Android")))),
                obj("id" to "mac", "status" to "free", "spent" to 0, "revenuecat" to obj("platform" to "uikitformac", "lastSeen" to now)),
                obj("id" to "ipad", "status" to "free", "spent" to 0, "revenuecat" to obj("platform" to "iPadOS", "lastSeen" to now)))))
            val android = call("list_customers", obj("app" to "captions-bro", "platform" to "android"))
            assertEquals(listOf("android"), android["customers"]!!.jsonArray.map { it.jsonObject.str("id") })
            assertEquals(1, android["summary"]!!.jsonObject.long("customers")); assertEquals(0, android["summary"]!!.jsonObject.long("paying"))
            assertEquals("Android", android["customers"]!!.jsonArray[0].jsonObject.str("platform"))
            // Google Play lists version codes: production "28,29" ships 29, first seen on internal 3 days ago, whatever 28 is.
            fun play(key: String, track: String, version: String, build: String, days: Long) = obj("key" to key, "platform" to "android", "store" to "play", "track" to track, "status" to "completed", "version" to version, "build" to build, "at" to now - days * 24 * hour)
            log.importReleases(obj("app" to app, "releases" to listOf(play("play:internal:29", "internal", "0.1.20", "29", 3), play("play:production:28-29", "production", "0.1.20", "28,29", 1))))
            val since = call("get_testing_queue", obj("app" to "captions-bro", "platform" to "android"))["productionSince"]!!.jsonArray.single().jsonObject
            assertEquals(iso(log.releases(app).first { it.str("track") == "internal" && it.str("build") == "29" }.long("created")), since.str("builtAt"))
            assertEquals("Android", android["summary"]!!.jsonObject["byPlatform"]!!.jsonArray[0].jsonObject.str("label"))
            assertEquals("mac", call("list_customers", obj("app" to "captions-bro", "platform" to "mac"))["customers"]!!.jsonArray[0].jsonObject.str("id"))
            assertEquals("ipad", call("list_customers", obj("app" to "captions-bro", "platform" to "ios"))["customers"]!!.jsonArray[0].jsonObject.str("id"))
            val androidPortrait = call("get_customer", obj("app" to "captions-bro", "customer" to "android"))
            assertEquals("Android", androidPortrait.str("platform"))
            assertEquals("Android", androidPortrait["sessions"]!!.jsonArray[0].jsonObject.str("platform"))
            assertEquals("Android", androidPortrait["latestEvents"]!!.jsonArray[0].jsonObject.str("platform"))
            assertEquals("unknown", Portrait.normalizePlatform("")); assertEquals("mac", Portrait.normalizePlatform("Mac OS X"))
        }
    }

    @Test fun `release health and unusual days follow the app log's rules`() = runBlocking {
        Store(":memory:").use { db ->
            val log = AppLog(db, seedApps = true); val app = log.apps().first { it.str("slug") == "captions-bro" }.long("id")
            val now = System.currentTimeMillis(); val today = LocalDate.now(ZoneOffset.UTC)
            fun version(v: String, users: Int, week: Int, events: Map<String, List<Int>>) =
                obj("platform" to "ios", "version" to v, "firstSeen" to now - 20 * 86_400_000L, "lastSeen" to now, "users" to users, "weekUsers" to week, "events" to JsonObject(events.mapValues { JsonArray(it.value.map(::JsonPrimitive)) }))
            val days = (13 downTo 1).flatMap { d -> listOf(obj("day" to today.minusDays(d.toLong()).toString(), "platform" to "ios", "version" to "1.2", "event" to "export_failed", "count" to 1, "users" to 1),
                obj("day" to today.minusDays(d.toLong()).toString(), "platform" to "ios", "version" to "", "event" to "\$active", "count" to 100, "users" to 100)) } +
                listOf(obj("day" to today.toString(), "platform" to "ios", "version" to "1.2", "event" to "export_failed", "count" to 20, "users" to 12), obj("day" to today.toString(), "platform" to "ios", "version" to "", "event" to "\$active", "count" to 100, "users" to 100))
            log.importAnalytics(obj("app" to app, "project" to 1, "days" to days, "versions" to listOf(
                version("", 600, 400, emptyMap()),
                version("1.1", 200, 50, mapOf("export_failed" to listOf(10, 6), "export_started" to listOf(500, 150), "\$exception" to listOf(40, 30), "\$paywall" to listOf(150, 120), "\$purchase" to listOf(4, 3))),
                version("1.2", 300, 280, mapOf("export_failed" to listOf(60, 40), "export_started" to listOf(600, 160), "\$exception" to listOf(50, 35), "\$paywall" to listOf(200, 150), "\$purchase" to listOf(20, 18))))))
            val mcp = Mcp(log, db, Projects(), Bot(), null, emptyList())
            val grant = Grant(1, null, OAuth.scopes.keys, "test")
            suspend fun call(name: String, args: JsonObject): JsonObject {
                val result = mcp.handle(obj("jsonrpc" to "2.0", "id" to 1, "method" to "tools/call", "params" to obj("name" to name, "arguments" to args)), grant)["result"]!!.jsonObject
                return Json.parseToJsonElement(result["content"]!!.jsonArray[0].jsonObject.str("text")).jsonObject
            }
            val release = call("get_release_health", obj("app" to "captions-bro", "version" to "1.2"))["releases"]!!.jsonArray.single().jsonObject
            assertEquals("1.1", release.str("previousVersion")); assertEquals(70.0, release.num("shareOfPlatformThisWeekPct"))
            val failures = release["failures"]!!.jsonArray.map { it.jsonObject }.associateBy { it.str("event") }
            assertEquals(25.0, failures["export_failed"]!!.num("ratePct")); assertEquals("worse", failures["export_failed"]!!.str("verdict"))
            // Exceptions have no attempt event: they count against everyone on the version, never 100% of themselves.
            assertEquals(11.67, failures["\$exception"]!!.num("ratePct")); assertEquals("people on the version", failures["\$exception"]!!.str("outOf"))
            // Paywall to purchase: 18 of 150 against 3 of 120 before; higher is better.
            val sold = release["paywallToPurchase"]!!.jsonObject
            assertEquals(12.0, sold.num("ratePct")); assertEquals(2.5, sold["previous"]!!.jsonObject.num("ratePct")); assertEquals("better", sold.str("verdict"))
            assertTrue(failures.keys.none { it.startsWith("\$p") })
            val usage = call("get_usage", obj("app" to "captions-bro", "days" to 7))
            val spike = usage["unusualDays"]!!.jsonArray.single().jsonObject
            assertEquals(today.toString(), spike.str("day")); assertEquals(12, spike.long("people")); assertEquals(1, spike.long("usualPeople"))
            assertEquals(7, usage["days"]!!.jsonArray.size)
            Insights(db).importWebsite(obj("app" to app, "propertyId" to "456789012",
                "summary" to obj("7d" to obj("users" to 150, "newUsers" to 120, "sessions" to 200, "engagedSessions" to 130, "pageviews" to 320, "avgDuration" to 75.0,
                        "automated" to obj("users" to 40, "newUsers" to 40, "sessions" to 40, "engagedSessions" to 0, "pageviews" to 40, "avgDuration" to 0.0)),
                    "prev7d" to obj("users" to 100, "newUsers" to 90, "sessions" to 140, "engagedSessions" to 90, "pageviews" to 220, "avgDuration" to 68.0),
                    "30d" to obj("users" to 520, "newUsers" to 450, "sessions" to 690, "engagedSessions" to 440, "pageviews" to 1100, "avgDuration" to 71.0)),
                "days" to listOf(obj("day" to today.toString(), "users" to 25, "newUsers" to 20, "sessions" to 35, "engagedSessions" to 22, "pageviews" to 55, "avgDuration" to 70.0)),
                "countries" to obj("30d" to listOf(obj("country" to "UA", "users" to 180, "sessions" to 240)))))
            val web = call("get_website_analytics", obj("app" to "captions-bro"))
            assertEquals("456789012", web.str("propertyId"))
            assertEquals("Ukraine", web["countries"]!!.jsonArray.single().jsonObject.str("country"))
            assertEquals(110L, web["summary"]!!.jsonObject["7d"]!!.jsonObject.long("users"))
            val figures = call("get_app_overview", obj("app" to "captions-bro"))["figures"]!!.jsonObject
            assertEquals(listOf(110L, 100L, 40L), listOf("websiteVisitors7d", "websiteVisitorsPrevious7d", "websiteAutomatedVisitors7dLeftOut").map { figures.long(it) })
        }
    }

    @Test fun `customer analyses list across customers with filters, paging and a summary`() = runBlocking {
        Store(":memory:").use { db ->
            val log = AppLog(db, seedApps = true); val now = System.currentTimeMillis(); val minute = 60_000L
            val captions = log.apps().first { it.str("slug") == "captions-bro" }.long("id"); val screenshot = log.apps().first { it.str("slug") == "screenshot-bro" }.long("id")
            val mcp = Mcp(log, db, Projects(), Bot(), null, emptyList()); mcp.analyses
            fun job(app: Long, customer: String, status: String, requested: Long, finished: Long = 0, result: String? = null, model: String = "", started: Long = 0, by: String = "") =
                db.execute("INSERT INTO customer_analyses(app_id, customer, kind, status, result, model, requested, started, finished, requested_by) VALUES(?,?,'customer',?,?,?,?,?,?,?)",
                    app, customer, status, result, model, requested, started, finished, by)
            fun answer(headline: String, verdict: String) = obj("headline" to headline, "summary" to "The whole story.", "outlook" to obj("verdict" to verdict, "why" to "Because.")).toString()
            val old = "\$RCAnonymousID:aaa111"
            job(captions, old, "done", now - 40 * DAY, now - 40 * DAY + minute, answer("Paid once, then left.", "at risk"), "gpt-a")    // 1
            job(captions, old, "failed", now - 2 * DAY, now - 2 * DAY + minute, by = "automatic")                                        // 2
            job(captions, "bbb222", "done", now - DAY, now - DAY + minute, answer("Loves exports.", "likely to stay"), "gpt-b", by = "member:Olena via Claude") // 3
            job(screenshot, "ccc333", "queued", now - 60 * minute)                                                                       // 4
            job(screenshot, "ddd444", "running", now - 30 * minute, started = now - 5 * minute)                                          // 5
            job(captions, "eee555", "running", now - 30 * minute, started = now - 20 * minute)                                           // 6: lost its runner
            job(captions, "fff666", "done", now - 100 * DAY, now - 100 * DAY + minute, "{\"headline\":\"cut", "gpt-c")                // 7: a cut-off result
            // 8: valid JSON, but a verdict that is not text.
            job(screenshot, "ggg777", "done", now - 200 * DAY, now - 200 * DAY + minute, obj("headline" to "Odd verdict.", "outlook" to obj("verdict" to obj("long" to "x".repeat(5000)))).toString(), "gpt-d")

            suspend fun raw(args: JsonObject, tool: String = "list_customer_analyses") = mcp.handle(obj("jsonrpc" to "2.0", "id" to 1, "method" to "tools/call", "params" to obj("name" to tool, "arguments" to args)), Grant(1, null, setOf("customers"), "test"))["result"]!!.jsonObject
            suspend fun call(vararg args: Pair<String, Any?>, tool: String = "list_customer_analyses"): JsonObject {
                val result = raw(obj(*args), tool); assertNotEquals(JsonPrimitive(true), result["isError"], result.toString())
                return Json.parseToJsonElement(result["content"]!!.jsonArray[0].jsonObject.str("text")).jsonObject
            }
            fun JsonObject.customers() = this["analyses"]?.jsonArray.orEmpty().map { it.jsonObject.str("customer") }
            fun JsonObject.rows() = this["analyses"]!!.jsonArray.map { it.jsonObject }.associateBy { it.str("customer") }

            val all = call()
            assertEquals(listOf("ggg777", "fff666", "eee555", "ddd444", "ccc333", "bbb222", old), all.customers())
            val summary = all["summary"]!!.jsonObject
            assertEquals(listOf(7L, 4L, 8L), listOf("customers", "withSavedAnalysis", "jobs").map { summary.long(it) })
            assertEquals(obj("queued" to 1, "running" to 1, "done" to 3, "failed" to 2), summary["latestStatus"])
            assertEquals(listOf(listOf("captions-bro", 4L, 3L), listOf("screenshot-bro", 3L, 1L)),
                summary["byApp"]!!.jsonArray.map { it.jsonObject }.map { listOf(it.str("app"), it.long("customers"), it.long("withSavedAnalysis")) })
            val rows = all.rows()
            // The newest job failed, but the earlier analysis is still saved.
            val leaving = rows.getValue(old)
            assertEquals(listOf("failed", "automatic", "2"), listOf(leaving.str("status"), leaving.str("requestedBy"), leaving.long("jobId").toString()))
            assertEquals(obj("jobId" to 1, "generatedAt" to iso(now - 40 * DAY + minute), "model" to "gpt-a", "headline" to "Paid once, then left.", "verdict" to "at risk"), leaving["analysis"])
            assertEquals("member:Olena via Claude", rows.getValue("bbb222").str("requestedBy"))
            assertEquals("failed", rows.getValue("eee555").str("status")); assertContains(rows.getValue("eee555").str("error"), "did not answer")
            assertNull(rows.getValue("ccc333")["analysis"]); assertNull(rows.getValue("ccc333")["finishedAt"])
            assertNull(rows.getValue("fff666")["analysis"]!!.jsonObject["headline"]); assertEquals("gpt-c", rows.getValue("fff666").str("model"))
            assertEquals("Odd verdict.", rows.getValue("ggg777")["analysis"]!!.jsonObject.str("headline")); assertNull(rows.getValue("ggg777")["analysis"]!!.jsonObject["verdict"])
            assertNull(rows.getValue("ccc333")["requestedBy"])
            assertFalse(all.toString().contains("The whole story."))

            // Filters.
            assertEquals(listOf("ggg777", "fff666", "bbb222"), call("status" to "done").customers())
            val recent = call("days" to 3)
            assertEquals(listOf("eee555", "ddd444", "ccc333", "bbb222", old), recent.customers()); assertEquals(5, recent["summary"]!!.jsonObject.long("customers"))
            assertEquals(listOf("eee555", old), call("days" to 30, "status" to "failed").customers())
            val shots = call("app" to "screenshot")
            assertEquals(listOf("ggg777", "ddd444", "ccc333"), shots.customers()); assertEquals(1, shots["summary"]!!.jsonObject["byApp"]!!.jsonArray.size)
            assertEquals(listOf(old), call("search" to "AAA1").customers())
            assertEquals(listOf(7L, 6L, 3L, 2L, 1L), call("app" to "captions-bro", "every_job" to true)["analyses"]!!.jsonArray.map { it.jsonObject.long("jobId") })
            val jobs = call("app" to "captions-bro", "every_job" to true, "days" to 3)["analyses"]!!.jsonArray.map { it.jsonObject }
            assertEquals(listOf(6L, 3L, 2L), jobs.map { it.long("jobId") }); assertNull(jobs.last()["analysis"])

            // Paging.
            val first = call("limit" to 2)
            assertEquals(listOf("ggg777", "fff666"), first.customers()); assertEquals(7, first.long("matching")); assertEquals(7, first.long("nextBefore"))
            val second = call("limit" to 2, "before" to first.long("nextBefore"))
            assertEquals(listOf("eee555", "ddd444"), second.customers()); assertEquals(5, second.long("nextBefore"))
            val last = call("limit" to 3, "before" to 5)
            assertEquals(listOf("ccc333", "bbb222", old), last.customers()); assertNull(last["nextBefore"])
            assertEquals(emptyList<String>(), call("before" to 1).customers())
            assertEquals(3, call("app" to "captions-bro", "every_job" to true, "limit" to 2)["nextBefore"]!!.jsonPrimitive.long.let { call("app" to "captions-bro", "every_job" to true, "before" to it)["analyses"]!!.jsonArray.size })
            for (bad in listOf(obj("status" to "lost"), obj("days" to "month"), obj("days" to 0), obj("before" to "abc")))
                assertEquals(JsonPrimitive(true), raw(bad)["isError"], bad.toString())

            // list_customers rows say whether a customer has an analysis.
            log.importPortraits(obj("app" to captions, "project" to "proj1234567", "all" to listOf("bbb222", "zzz999"),
                "customers" to listOf(obj("id" to "bbb222", "status" to "active", "spent" to 0), obj("id" to "zzz999", "status" to "active", "spent" to 0))))
            val customers = call("app" to "captions-bro", tool = "list_customers")
            assertEquals(1, customers["summary"]!!.jsonObject.long("withAiAnalysis"))
            val byId = customers["customers"]!!.jsonArray.map { it.jsonObject }.associateBy { it.str("id") }
            assertEquals(obj("status" to "done", "finishedAt" to iso(now - DAY + minute), "savedAt" to iso(now - DAY + minute)), byId.getValue("bbb222")["aiAnalysis"])
            assertNull(byId.getValue("zzz999")["aiAnalysis"])
        }
    }
}
