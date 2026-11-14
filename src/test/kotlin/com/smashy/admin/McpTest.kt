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
        override suspend fun projects(force: Boolean) = obj("updatedAt" to System.currentTimeMillis(), "groups" to emptyList<String>(), "resources" to listOf(
            obj("uuid" to "web1", "name" to "website", "type" to "service", "status" to "running:healthy", "url" to "https://site.test", "project" to "Sites", "environment" to "production",
                "canControl" to true, "containers" to listOf(obj("uuid" to "c1", "name" to "web", "status" to "running")), "meta" to obj("display_name" to "Studio site", "note" to "Marketing", "favorite" to 0)),
            obj("uuid" to "db1", "name" to "postgres", "type" to "database", "status" to "exited", "url" to null, "project" to "Sites", "environment" to "production", "canControl" to true, "containers" to emptyList<String>(), "meta" to obj()),
        ))
        override suspend fun action(uuid: String, action: String) = error("Tools never act on projects")
        override suspend fun logs(uuid: String, container: String) = "10:00 started\n10:01 ERROR upstream failed, sent Authorization: Bearer abc.def-ghi\n10:02 ok\n"
    }
    private class Bot : BotControl {
        override suspend fun overview() = obj("users" to 5)
        override suspend fun decide(id: Long, decision: String) = obj(); override suspend fun backup() = byteArrayOf(); override suspend fun operatorAlert(text: String) {}
    }

    private fun owner(db: Store) { val t = randomToken(); db.prepareSetup(t); check(db.setup(t, "owner", password)) }
    private fun ApplicationTestBuilder.start(db: Store): HttpClient {
        application { adminModule(db, Projects(), Bot(), origin) }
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
            parameter("code_challenge_method", "S256"); parameter("state", state); parameter("scope", "apps customers infra"); parameter("resource", "$origin/mcp")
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
            val log = AppLog(db); val today = LocalDate.now(ZoneOffset.UTC)
            log.import(obj("repo" to "TarasOsiris/caption-bro", "commits" to listOf(obj("sha" to "a".repeat(40), "message" to "Fix export on Android\n\nHow to test:\nExpect: it works\n\nCo-Authored-By: Claude <noreply@anthropic.com>",
                "date" to "${today}T09:00:00Z", "author" to "Taras"))))
            val captions = log.apps().first { it.str("slug") == "captions-bro" }.long("id")
            log.importPurchases(obj("app" to captions, "currency" to "USD", "days" to listOf(
                obj("day" to today.toString(), "revenue" to 10.5, "transactions" to 2, "subscriptions" to 1, "trials" to 3),
                obj("day" to today.minusDays(8).toString(), "revenue" to 4, "transactions" to 1))))
            val session = http.signIn("owner", password)
            val tokens = http.connect(session)
            val access = tokens.str("access_token"); assertTrue(access.startsWith("sca_")); assertTrue(tokens.str("refresh_token").startsWith("scr_"))
            assertEquals("apps customers infra", tokens.str("scope")); assertEquals(3600, tokens.long("expires_in"))

            val init = http.rpc(access, "initialize", obj("protocolVersion" to "2025-06-18", "capabilities" to obj(), "clientInfo" to obj("name" to "test", "version" to "1"))).json()["result"]!!.jsonObject
            assertEquals("2025-06-18", init.str("protocolVersion")); assertEquals("smashy-control", init["serverInfo"]!!.jsonObject.str("name"))
            assertEquals(HttpStatusCode.Accepted, http.rpc(access, "notifications/initialized", id = null).status)
            val tools = http.rpc(access, "tools/list").json()["result"]!!.jsonObject["tools"]!!.jsonArray.map { it.jsonObject.str("name") }
            assertTrue(listOf("list_apps", "get_changes", "list_customers", "list_projects", "get_project_logs").all { it in tools }, tools.toString())

            assertTrue(http.toolJson(access, "list_apps")["apps"]!!.jsonArray.any { it.jsonObject.str("slug") == "captions-bro" })
            val changes = http.toolJson(access, "get_changes", obj("app" to "captions", "include_details" to true))["changes"]!!.jsonArray.map { it.jsonObject }
            val fix = changes.single(); assertEquals("fix", fix.str("type")); assertEquals("Taras", fix.str("author")); assertEquals(listOf("Claude"), fix["aiCoauthors"]!!.jsonArray.map { it.jsonPrimitive.content })
            assertContains(fix.str("details"), "How to test:")
            val revenue = http.toolJson(access, "get_revenue", obj("app" to "captions-bro", "days" to 7))
            assertEquals(10.5, revenue["total"]!!.jsonObject.num("revenue")); assertEquals(4.0, revenue["previousPeriod"]!!.jsonObject.num("revenue"))
            assertEquals(1, revenue["series"]!!.jsonArray.size)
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

    @Test fun `release health and unusual days follow the app log's rules`() = runBlocking {
        Store(":memory:").use { db ->
            val log = AppLog(db); val app = log.apps().first { it.str("slug") == "captions-bro" }.long("id")
            val now = System.currentTimeMillis(); val today = LocalDate.now(ZoneOffset.UTC)
            fun version(v: String, users: Int, week: Int, events: Map<String, List<Int>>) =
                obj("platform" to "ios", "version" to v, "firstSeen" to now - 20 * 86_400_000L, "lastSeen" to now, "users" to users, "weekUsers" to week, "events" to JsonObject(events.mapValues { JsonArray(it.value.map(::JsonPrimitive)) }))
            val days = (13 downTo 1).flatMap { d -> listOf(obj("day" to today.minusDays(d.toLong()).toString(), "platform" to "ios", "version" to "1.2", "event" to "export_failed", "count" to 1, "users" to 1),
                obj("day" to today.minusDays(d.toLong()).toString(), "platform" to "ios", "version" to "", "event" to "\$active", "count" to 100, "users" to 100)) } +
                listOf(obj("day" to today.toString(), "platform" to "ios", "version" to "1.2", "event" to "export_failed", "count" to 20, "users" to 12), obj("day" to today.toString(), "platform" to "ios", "version" to "", "event" to "\$active", "count" to 100, "users" to 100))
            log.importAnalytics(obj("app" to app, "project" to 1, "days" to days, "versions" to listOf(
                version("", 600, 400, emptyMap()),
                version("1.1", 200, 50, mapOf("export_failed" to listOf(10, 6), "export_started" to listOf(500, 150), "\$exception" to listOf(40, 30))),
                version("1.2", 300, 280, mapOf("export_failed" to listOf(60, 40), "export_started" to listOf(600, 160), "\$exception" to listOf(50, 35))))))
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
            val usage = call("get_usage", obj("app" to "captions-bro", "days" to 7))
            val spike = usage["unusualDays"]!!.jsonArray.single().jsonObject
            assertEquals(today.toString(), spike.str("day")); assertEquals(12, spike.long("people")); assertEquals(1, spike.long("usualPeople"))
            assertEquals(7, usage["days"]!!.jsonArray.size)
        }
    }

    private fun JsonObject.num(key: String) = (this[key] as JsonPrimitive).double
}
