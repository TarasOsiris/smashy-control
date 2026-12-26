package com.smashy.admin

import io.ktor.client.request.*
import io.ktor.client.statement.bodyAsText
import io.ktor.http.*
import io.ktor.server.testing.testApplication
import kotlinx.serialization.json.*
import org.junit.jupiter.api.Test
import kotlin.test.*

class MembersTest {
    private val ownerPassword = "owner password for test only"
    private val memberPassword = "partner password for tests"

    private class Projects : ProjectControl {
        var calls = 0
        override suspend fun projects(force: Boolean) = obj("resources" to emptyList<String>(), "groups" to emptyList<String>())
        override suspend fun action(uuid: String, action: String) { calls++ }
        override suspend fun logs(uuid: String, container: String) = ""
    }
    private class Bot : BotControl {
        override suspend fun overview() = obj(); override suspend fun decide(id: Long, decision: String) = obj()
        override suspend fun backup() = byteArrayOf()
    }

    @Test fun `invites are single use, expire, and reset on re-invite`() {
        Store(":memory:").use { db ->
            val t = randomToken(); db.prepareSetup(t); check(db.setup(t, "owner", ownerPassword))
            assertFailsWith<IllegalArgumentException> { db.inviteMember("owner", "apps") }
            assertFailsWith<IllegalArgumentException> { db.inviteMember("not valid name!", "apps") }
            val expired = db.inviteMember("partner@example.com", "apps", now = 0)
            assertNull(db.acceptInvite(expired, memberPassword))
            val invite = db.inviteMember("partner@example.com", "apps")
            assertFailsWith<IllegalArgumentException> { db.acceptInvite(invite, "short") }
            val id = assertNotNull(db.acceptInvite(invite, memberPassword))
            assertNull(db.acceptInvite(invite, memberPassword))
            assertEquals(id, db.memberLogin("partner@example.com", memberPassword)); assertNull(db.memberLogin("partner@example.com", ownerPassword))
            assertFalse(db.passwordMatches("partner@example.com", memberPassword))
            val session = db.newSession(member = id); assertTrue(db.session(session))
            db.inviteMember("partner@example.com", "apps")
            assertFalse(db.session(session)); assertNull(db.memberLogin("partner@example.com", memberPassword))
            assertTrue(db.removeMember("partner@example.com")); assertTrue(db.members().isEmpty())
        }
    }

    @Test fun `password managers find the password form at the well-known change-password address`() = testApplication {
        Store(":memory:").use { db ->
            application { adminModule(db, Projects(), Bot(), "https://admin.test") }
            val response = createClient { followRedirects = false }.get("/.well-known/change-password")
            assertEquals(HttpStatusCode.Found, response.status)
            assertEquals("/#settings?section=password", response.headers[HttpHeaders.Location])
        }
    }

    @Test fun `members only reach the app log and can only mark changes`() = testApplication {
        Store(":memory:").use { db ->
            val log = AppLog(db, seedApps = true)
            val t = randomToken(); db.prepareSetup(t); check(db.setup(t, "owner", ownerPassword))
            val p = Projects()
            application { adminModule(db, p, Bot(), "https://admin.test") }
            val invite = db.inviteMember("partner@example.com", "apps")
            fun HttpRequestBuilder.write(cookie: String? = null, csrf: String? = null) {
                header("Origin", "https://admin.test"); header("X-Admin-Request", "1"); contentType(ContentType.Application.Json)
                if (cookie != null) header(HttpHeaders.Cookie, cookie); if (csrf != null) header("X-CSRF-Token", csrf)
            }
            // The invite page shows the invited email as the username password managers save, only for a valid invite.
            assertEquals(HttpStatusCode.Forbidden, client.post("/api/invite/check") { write(); setBody(obj("token" to "wrong").toString()) }.status)
            assertEquals(HttpStatusCode.Forbidden, client.post("/api/invite/check") { header("X-Admin-Request", "1"); contentType(ContentType.Application.Json); setBody(obj("token" to invite).toString()) }.status)
            val check = client.post("/api/invite/check") { write(); setBody(obj("token" to invite).toString()) }
            assertEquals(HttpStatusCode.OK, check.status); assertEquals("partner@example.com", Json.parseToJsonElement(check.bodyAsText()).jsonObject.str("email"))
            assertEquals(HttpStatusCode.Forbidden, client.post("/api/invite") { write(); setBody(obj("token" to "wrong", "password" to memberPassword).toString()) }.status)
            assertEquals(HttpStatusCode.OK, client.post("/api/invite") { write(); setBody(obj("token" to invite, "password" to memberPassword).toString()) }.status)
            assertEquals(HttpStatusCode.Forbidden, client.post("/api/invite/check") { write(); setBody(obj("token" to invite).toString()) }.status)
            val login = client.post("/api/login") { write(); setBody(obj("username" to "partner@example.com", "password" to memberPassword).toString()) }
            assertEquals(HttpStatusCode.OK, login.status, login.bodyAsText())
            val token = Regex("admin_session=([^;]+)").find(login.headers.getAll(HttpHeaders.SetCookie)!!.joinToString())!!.groupValues[1]
            val cookie = "admin_session=$token"; val csrf = digest("csrf:$token")
            val session = Json.parseToJsonElement(client.get("/api/session") { header(HttpHeaders.Cookie, cookie) }.bodyAsText()).jsonObject
            assertEquals("apps", session.str("role")); assertEquals("partner@example.com", session.str("owner"))

            for (path in listOf("/api/apps", "/api/changes", "/api/releases", "/api/purchases", "/api/analytics")) assertEquals(HttpStatusCode.OK, client.get(path) { header(HttpHeaders.Cookie, cookie) }.status, path)
            // Customer usage and sources come from the portraits, which only the owner and admins see.
            val billing = Json.parseToJsonElement(client.get("/api/purchases") { header(HttpHeaders.Cookie, cookie) }.bodyAsText()).jsonObject
            assertFalse("usage" in billing); assertFalse("sources" in billing)
            for (path in listOf("/api/projects", "/api/bot", "/api/security", "/api/backups", "/api/monitoring", "/api/operations", "/api/projects/x/logs", "/api/customers?app=1", "/api/customer?app=1&id=x"))
                assertEquals(HttpStatusCode.Forbidden, client.get(path) { header(HttpHeaders.Cookie, cookie) }.status, path)
            for (path in listOf("/api/apps", "/api/apps/1", "/api/apps/1/delete", "/api/password", "/api/projects/x/actions/stop", "/api/backups", "/api/security/key", "/api/bot/backup"))
                assertEquals(HttpStatusCode.Forbidden, client.post(path) { write(cookie, csrf); setBody("{}") }.status, path)
            assertEquals(0, p.calls)

            log.import(obj("repo" to "TarasOsiris/caption-bro", "commits" to listOf(obj("sha" to "a".repeat(40), "message" to "Widget refresh", "date" to "2026-11-13T09:30:00Z", "parents" to 1))))
            val id = log.changes(1, 10).single().long("id"); log.edit(id, obj("platforms" to listOf("mac")))
            val marked = client.post("/api/changes/$id") { write(cookie, csrf); setBody(obj("marked" to true, "platforms" to emptyList<String>()).toString()) }
            assertEquals(HttpStatusCode.OK, marked.status, marked.bodyAsText())
            val change = log.change(id); assertEquals(JsonPrimitive(true), change["marked"]); assertEquals("mac", change.str("platforms"))

            assertEquals(HttpStatusCode.OK, client.post("/api/logout") { write(cookie, csrf) }.status)
            assertEquals(HttpStatusCode.Unauthorized, client.get("/api/apps") { header(HttpHeaders.Cookie, cookie) }.status)
        }
    }

    @Test fun `admin members can do everything except change the owner account, and are audited by name`() = testApplication {
        Store(":memory:").use { db ->
            val t = randomToken(); db.prepareSetup(t); check(db.setup(t, "owner", ownerPassword))
            val p = Projects()
            application { adminModule(db, p, Bot(), "https://admin.test") }
            val id = assertNotNull(db.acceptInvite(db.inviteMember("partner@example.com", "apps"), memberPassword))
            assertFailsWith<IllegalArgumentException> { db.setMemberRole("partner@example.com", "owner") }
            assertFalse(db.setMemberRole("nobody@example.com", "admin"))
            val token = db.newSession(member = id); val cookie = "admin_session=$token"; val csrf = digest("csrf:$token")
            assertEquals(HttpStatusCode.Forbidden, client.get("/api/customers?app=1") { header(HttpHeaders.Cookie, cookie) }.status)
            // Promoting an existing member applies to the session they already have.
            assertTrue(db.setMemberRole("partner@example.com", "admin"))
            fun HttpRequestBuilder.write() {
                header("Origin", "https://admin.test"); header("X-Admin-Request", "1"); contentType(ContentType.Application.Json)
                header(HttpHeaders.Cookie, cookie); header("X-CSRF-Token", csrf)
            }
            val session = Json.parseToJsonElement(client.get("/api/session") { header(HttpHeaders.Cookie, cookie) }.bodyAsText()).jsonObject
            assertEquals("admin", session.str("role"))
            for (path in listOf("/api/apps", "/api/projects", "/api/bot", "/api/projects/x/logs"))
                assertEquals(HttpStatusCode.OK, client.get(path) { header(HttpHeaders.Cookie, cookie) }.status, path)
            for (path in listOf("/api/customers?app=1", "/api/customer?app=1&id=x")) assertNotEquals(HttpStatusCode.Forbidden, client.get(path) { header(HttpHeaders.Cookie, cookie) }.status, path)
            val created = client.post("/api/apps") { write(); setBody(obj("name" to "Partner App", "platforms" to listOf("Mac")).toString()) }
            assertEquals(HttpStatusCode.OK, created.status, created.bodyAsText())
            assertEquals(HttpStatusCode.Accepted, client.post("/api/projects/x/actions/restart") { write(); header("X-Request-ID", java.util.UUID.randomUUID().toString()); setBody("{}") }.status)
            assertEquals(1, p.calls)
            for (path in listOf("/api/password", "/api/security/key", "/api/security/enroll", "/api/security/codes"))
                assertEquals(HttpStatusCode.Forbidden, client.post(path) { write(); setBody("{}") }.status, path)
            assertEquals(HttpStatusCode.Forbidden, client.get("/api/security") { header(HttpHeaders.Cookie, cookie) }.status)
            val actors = db.rows("SELECT actor, action FROM audit").map { it.str("actor") to it.str("action") }
            assertTrue(("member:partner@example.com" to "app") in actors && ("member:partner@example.com" to "restart") in actors, actors.toString())
        }
    }
}
