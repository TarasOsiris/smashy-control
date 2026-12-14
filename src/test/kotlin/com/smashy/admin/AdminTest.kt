package com.smashy.admin

import io.ktor.client.request.*
import io.ktor.client.statement.bodyAsText
import io.ktor.http.*
import io.ktor.server.testing.*
import kotlinx.serialization.json.*
import org.junit.jupiter.api.Test
import kotlin.test.*

class AdminTest {
    private val origin="https://admin.example.test"
    private val password="a very long owner password"
    private class Projects : ProjectControl {
        var actions=0
        override suspend fun projects(force: Boolean) = obj("resources" to listOf(obj("uuid" to "bot","name" to "Bot","meta" to obj())),"groups" to emptyList<String>())
        override suspend fun action(uuid: String,action: String) { actions++ }
        override suspend fun logs(uuid: String,container: String)="Bearer topsecret 123456789:abcdefghijklmnopqrstuvwxyz12345678 private-secret-token"
    }
    private class Bot : BotControl {
        override suspend fun overview()=obj("players" to 4)
        override suspend fun decide(id: Long,decision: String)=obj("ok" to true)
        override suspend fun backup()="SQLite format 3\u0000".toByteArray()
    }
    private fun HttpRequestBuilder.write(body: JsonObject = obj(), token: String? = null) {
        header("Origin",origin);header("X-Admin-Request","1");contentType(ContentType.Application.Json);setBody(body.toString())
        if(token!=null){header(HttpHeaders.Cookie,"admin_session=$token");header("X-CSRF-Token",digest("csrf:$token"))}
    }
    @Test fun `owner setup requires a secret and cannot be repeated`() = testApplication {
        Store(":memory:").use { db ->
            val setup=randomToken();db.prepareSetup(setup)
            application { adminModule(db,Projects(),Bot(),origin) }
            assertEquals(HttpStatusCode.Forbidden,client.post("/api/setup"){write(obj("token" to "wrong","username" to "taras","password" to password))}.status)
            assertEquals(HttpStatusCode.OK,client.post("/api/setup"){write(obj("token" to setup,"username" to "taras","password" to password))}.status)
            assertEquals(HttpStatusCode.Forbidden,client.post("/api/setup"){write(obj("token" to setup,"username" to "hijack","password" to password))}.status)
            assertTrue(db.passwordMatches("taras",password));assertNull(db.setting("setup_hash"));assertEquals("taras",db.owner())
        }
    }
    @Test fun `private APIs reject anonymous and forged cross origin requests`()=testApplication {
        Store(":memory:").use { db ->
            val setup=randomToken();db.prepareSetup(setup);db.setup(setup,"taras",password);val token=db.newSession()
            application {adminModule(db,Projects(),Bot(),origin)}
            assertEquals(HttpStatusCode.Unauthorized,client.get("/api/projects").status)
            assertEquals(HttpStatusCode.Forbidden,client.post("/api/login"){contentType(ContentType.Application.Json);setBody(obj("username" to "taras","password" to password).toString())}.status)
            assertEquals(HttpStatusCode.Forbidden,client.post("/api/projects/bot/actions/restart"){header(HttpHeaders.Cookie,"admin_session=$token");header("Origin",origin);header("X-Admin-Request","1")}.status)
            assertEquals(HttpStatusCode.Forbidden,client.post("/api/projects/bot/actions/restart"){write(token=token);headers.remove("Origin");header("Origin","https://evil.test")}.status)
            val response=client.get("/api/projects"){header(HttpHeaders.Cookie,"admin_session=$token")}
            assertEquals(HttpStatusCode.OK,response.status);assertEquals("no-store",response.headers[HttpHeaders.CacheControl]);assertContains(response.headers["Content-Security-Policy"].orEmpty(),"frame-ancestors 'none'")
        }
    }
    @Test fun `session cookies are secure and logout revokes them`()=testApplication {
        Store(":memory:").use { db ->
            val setup=randomToken();db.prepareSetup(setup);db.setup(setup,"taras",password)
            application {adminModule(db,Projects(),Bot(),origin)}
            val login=client.post("/api/login"){write(obj("username" to "taras","password" to password))}
            assertEquals(HttpStatusCode.OK,login.status)
            val cookie=login.headers[HttpHeaders.SetCookie].orEmpty();assertContains(cookie,"HttpOnly",ignoreCase=true);assertContains(cookie,"Secure",ignoreCase=true);assertContains(cookie,"SameSite=Strict")
            val token=cookie.substringAfter("admin_session=").substringBefore(';')
            assertTrue(db.session(token));assertEquals(HttpStatusCode.OK,client.post("/api/logout"){write(token=token)}.status);assertFalse(db.session(token))
        }
    }
    @Test fun `each visit renews the sign in until logout`()=testApplication {
        Store(":memory:").use { db ->
            val setup=randomToken();db.prepareSetup(setup);db.setup(setup,"taras",password)
            application {adminModule(db,Projects(),Bot(),origin)}
            val now=System.currentTimeMillis()
            suspend fun visit(token:String)=client.get("/api/session"){header(HttpHeaders.Cookie,"admin_session=$token")}.headers[HttpHeaders.SetCookie]
            // A sign-in that has one day left.
            val token=db.newSession(now-399*DAY);assertTrue(db.session(token,now));assertFalse(db.session(token,now+2*DAY))
            val cookie=visit(token).orEmpty()
            assertContains(cookie,"admin_session=$token");assertContains(cookie,"Max-Age=${400*86400}");assertContains(cookie,"HttpOnly",ignoreCase=true);assertContains(cookie,"Secure",ignoreCase=true);assertContains(cookie,"SameSite=Strict")
            assertTrue(db.session(token,now+399*DAY));assertFalse(db.session(token,now+401*DAY))
            // The next visit on the same day changes nothing, so it cannot replace a newer cookie.
            assertNull(visit(token))
            // A visit does not bring back a session that ended, and an anonymous visit gets no cookie.
            assertContains(client.post("/api/logout"){write(token=token)}.headers[HttpHeaders.SetCookie].orEmpty(),"Max-Age=0")
            val expired=db.newSession(now-401*DAY)
            assertFalse(db.renewSession(token));assertFalse(db.renewSession(expired))
            for(ended in listOf(token,expired,"")){assertNull(visit(ended));assertFalse(db.session(ended))}
        }
    }
    @Test fun `actions are deduplicated and logged and log secrets are redacted`()=testApplication {
        Store(":memory:").use { db ->
            val setup=randomToken();db.prepareSetup(setup);db.setup(setup,"taras",password);val token=db.newSession();val projects=Projects()
            application {adminModule(db,projects,Bot(),origin,secrets=listOf("private-secret-token"))}
            val id="12345678-1234-1234-1234-123456789abc"
            repeat(2){n->val res=client.post("/api/projects/bot/actions/restart"){write(token=token);header("X-Request-ID",id)};assertEquals(if(n==0)HttpStatusCode.Accepted else HttpStatusCode.Conflict,res.status)}
            assertEquals(1,projects.actions);assertEquals("accepted",db.audits().first().str("outcome"))
            val logs=client.get("/api/projects/bot/logs"){header(HttpHeaders.Cookie,"admin_session=$token")}.bodyAsText()
            assertFalse(logs.contains("topsecret"));assertFalse(logs.contains("abcdefghijklmnopqrstuvwxyz"));assertFalse(logs.contains("private-secret-token"));assertContains(logs,"redacted")
        }
    }
    @Test fun `database persists notes and account and passwords invalidate sessions`() {
        val file=kotlin.io.path.createTempDirectory().resolve("admin.db")
        val setup=randomToken();var old=""
        Store(file.toString()).use { db ->db.prepareSetup(setup);assertTrue(db.setup(setup,"taras",password));old=db.newSession();db.saveMeta("test",obj("display_name" to "My project","favorite" to true,"note" to "private notes"))}
        Store(file.toString()).use { db ->assertTrue(db.session(old));assertEquals("My project",db.meta("test").str("display_name"));assertTrue(db.changePassword(password,"another really long password"));assertFalse(db.session(old));assertTrue(db.passwordMatches("taras","another really long password"))}
    }
    @Test fun `setup expires and password guesses are bounded`() {
        Store(":memory:").use { db ->db.prepareSetup("secret",now=1);assertFalse(db.setup("secret","taras",password,now=86400002));repeat(10){assertTrue(db.allowLogin(now=1000))};assertFalse(db.allowLogin(now=1000));assertEquals(900L,db.loginRetryAfter(now=1000));assertEquals(1L,db.loginRetryAfter(now=901000));assertEquals(0L,db.loginRetryAfter(now=901001));assertTrue(db.allowLogin(now=901001))}
    }
    @Test fun `unsafe outbound links are rejected`() {
        assertNull(safeLink("javascript:alert(1)"));assertNull(safeLink("https://user:secret@example.com"));assertEquals("https://example.com",safeLink("https://example.com"))
    }
}
