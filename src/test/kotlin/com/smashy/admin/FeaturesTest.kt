package com.smashy.admin

import io.ktor.client.request.*
import io.ktor.client.statement.bodyAsText
import io.ktor.http.*
import io.ktor.server.testing.testApplication
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.*
import org.junit.jupiter.api.Test
import java.nio.file.Files
import kotlin.test.*

class FeaturesTest {
    private val password="owner password for test only"
    private fun owner(db:Store){val token=randomToken();db.prepareSetup(token);check(db.setup(token,"owner",password))}
    private class Projects:ProjectControl {
        var state="running:healthy";var calls=0
        override suspend fun projects(force:Boolean)=obj("resources" to listOf(obj("uuid" to "app","name" to "App","status" to state,"type" to "application","url" to "https://example.test","bot" to false,"containers" to emptyList<String>())),"groups" to emptyList<String>())
        override suspend fun action(uuid:String,action:String){calls++}
        override suspend fun logs(uuid:String,container:String)="INFO fine\nERROR unique failure"
    }
    private class Bot:BotControl,Notifier {var alerts=0;override suspend fun overview()=obj();override suspend fun decide(id:Long,decision:String)=obj();override suspend fun backup()=byteArrayOf();override suspend fun send(text:String){alerts++}}
    @Test fun `totp follows RFC vector and rejects replay`() {
        val secret=Totp.encode("12345678901234567890".toByteArray())
        assertEquals("94287082",Totp.code(secret,1,8));assertEquals(1L,Totp.match(secret,"287082",59000));assertNull(Totp.match(secret,"287082",59000,last=1))
        assertNull(Totp.match(secret,"000000",59000));assertNull(Totp.match(secret,"287082",590000))
    }
    @Test fun `enrollment is encrypted and recovery codes are one use and revoke sessions`() {
        Store(":memory:").use {db->owner(db);val vault=Vault(ByteArray(32){7});val security=AccountSecurity(db,vault);val session=db.newSession()
            val secret=security.begin(password);assertFalse(db.setting("totp_pending")!!.contains(secret))
            val codes=security.confirm(Totp.code(secret,System.currentTimeMillis()/30000));assertTrue(security.enabled());assertFalse(db.session(session));assertEquals(10,codes.size)
            assertFalse(security.verify(Totp.code(secret,System.currentTimeMillis()/30000)));assertTrue(security.verify(codes.first()));assertFalse(security.verify(codes.first()))
            val next=db.newSession();assertTrue(security.recover("owner",codes[1],"replacement long password"));assertFalse(security.enabled());assertFalse(db.session(next));assertFalse(security.recover("owner",codes[1],password));assertTrue(db.passwordMatches("owner","replacement long password"))
        }
    }
    @Test fun `tampered encrypted snapshots fail and isolated restore preserves real data`() {
        val dir=Files.createTempDirectory("backups-test");val vault=Vault(ByteArray(32){3});val target=dir.resolve("restored.db")
        Store(dir.resolve("source.db").toString()).use {db->owner(db);db.saveMeta("app",obj("display_name" to "Private project","note" to "saved note"));val backups=Backups(db,vault,dir.resolve("backups"));val file=backups.create().str("name")
            assertEquals(JsonPrimitive(true),backups.verify(file)["verified"])
            val raw=Files.readAllBytes(backups.path(file));assertFalse(raw.decodeToString().contains("saved note"));val tampered=raw.copyOf();tampered[tampered.lastIndex]=(tampered.last().toInt() xor 1).toByte();val corrupt=dir.resolve("tampered.aes");Files.write(corrupt,tampered);assertFails{vault.decryptFile(corrupt,dir.resolve("rejected.db"))}
            Backups.restore(backups.path(file),target,vault);backups.uploaded(file);assertTrue(backups.list().first().long("uploaded")>0)
            assertFails{backups.path("../../admin.db")}
        }
        Store(target.toString()).use{assertEquals("saved note",it.meta("app").str("note"));assertTrue(it.passwordMatches("owner",password))};dir.toFile().deleteRecursively()
    }
    @Test fun `chunked backups reject corruption truncation reordered frames trailing data and wrong keys`() {
        val dir=Files.createTempDirectory("framing-test")
        try {
            val vault=Vault(ByteArray(32){8});val source=dir.resolve("large.db");val encrypted=dir.resolve("large.aes")
            val original=ByteArray(2*1024*1024+37){(it%251).toByte()};Files.write(source,original);vault.encryptFile(source,encrypted)
            val restored=dir.resolve("ok.db");vault.decryptFile(encrypted,restored);assertContentEquals(original,Files.readAllBytes(restored))
            val raw=Files.readAllBytes(encrypted)
            fun rejects(bytes:ByteArray,key:Vault=vault) {
                val input=Files.createTempFile(dir,"bad-",".aes");Files.write(input,bytes)
                val output=dir.resolve(java.util.UUID.randomUUID().toString());assertFails{key.decryptFile(input,output)}
            }
            rejects(raw.copyOf(19));rejects(raw.copyOf(raw.size-1));rejects(raw.copyOf(raw.size-32));rejects(raw+byteArrayOf(0))
            val modified=raw.copyOf();modified[100]=(modified[100].toInt() xor 1).toByte();rejects(modified)
            val frame=4+12+1024*1024+16
            rejects(raw.copyOfRange(0,20)+raw.copyOfRange(20+frame,20+2*frame)+raw.copyOfRange(20,20+frame)+raw.copyOfRange(20+2*frame,raw.size))
            rejects(raw,Vault(ByteArray(32){9}))
            val nested=dir.resolve("new/data/vault.key");val loaded=Vault.load(nested);assertContentEquals(loaded.key,Vault.load(nested).key)
        }finally{dir.toFile().deleteRecursively()}
    }
    @Test fun `feature APIs require the owner origin and csrf before acting`()=testApplication {
        val dir=Files.createTempDirectory("feature-routes")
        Store(":memory:").use {db->owner(db);val vault=Vault(ByteArray(32){4});val p=Projects();val f=Features(db,p,Bot(),Backups(db,vault,dir));val security=AccountSecurity(db,vault)
            application{adminModule(db,p,Bot(),"https://admin.test",features=f,account=security,vault=vault)}
            val reads=listOf("/api/security","/api/operations","/api/projects/app/module","/api/projects/app/deployments","/api/backups","/api/monitoring")
            val writes=listOf("/api/security/enroll","/api/security/confirm","/api/security/disable","/api/security/codes","/api/security/key","/api/projects/app/module","/api/projects/app/rollback","/api/bot/feedback/1/reply","/api/bot/profiles/1/unlink","/api/backups","/api/backups/settings","/api/backups/example/verify","/api/monitoring/settings")
            for(path in reads)assertEquals(HttpStatusCode.Unauthorized,client.get(path).status,path)
            val token=db.newSession();val cookie="admin_session=$token"
            for(path in writes) {
                assertEquals(HttpStatusCode.Unauthorized,client.post(path){header("Origin","https://admin.test");header("X-Admin-Request","1")}.status,path)
                assertEquals(HttpStatusCode.Forbidden,client.post(path){header(HttpHeaders.Cookie,cookie);header("Origin","https://admin.test");header("X-Admin-Request","1")}.status,path)
                assertEquals(HttpStatusCode.Forbidden,client.post(path){header(HttpHeaders.Cookie,cookie);header("Origin","https://other.test");header("X-Admin-Request","1");header("X-CSRF-Token",digest("csrf:$token"))}.status,path)
            }
            for(path in reads)assertEquals(HttpStatusCode.OK,client.get(path){header(HttpHeaders.Cookie,cookie)}.status,path)
            assertEquals(0,p.calls);assertEquals(0,security.status().long("recoveryCodes"));assertTrue(f.backups.list().isEmpty())
        };dir.toFile().deleteRecursively()
    }
    @Test fun `enrollment throttling explains the wait and expires without enabling two factor`()=testApplication {
        val dir=Files.createTempDirectory("enrollment-throttle")
        Store(":memory:").use {db->owner(db);val vault=Vault(ByteArray(32){4});val security=AccountSecurity(db,vault);val secret=security.begin(password);val p=Projects();val bot=Bot();val f=Features(db,p,bot,Backups(db,vault,dir))
            val token=db.newSession();val cookie="admin_session=$token"
            application{adminModule(db,p,bot,"https://admin.test",features=f,account=security,vault=vault)}
            suspend fun confirm()=client.post("/api/security/confirm") {
                header(HttpHeaders.Cookie,cookie);header("Origin","https://admin.test");header("X-Admin-Request","1");header("X-CSRF-Token",digest("csrf:$token"))
                contentType(ContentType.Application.Json);setBody(obj("code" to Totp.code(secret,System.currentTimeMillis()/30000)).toString())
            }
            repeat(10){assertTrue(db.allowLogin())}
            val blocked=confirm();assertEquals(HttpStatusCode.TooManyRequests,blocked.status)
            assertTrue(blocked.headers[HttpHeaders.RetryAfter]!!.toLong() in 1..900)
            assertContains(blocked.bodyAsText(),"Too many verification attempts");assertFalse(blocked.bodyAsText().contains("Failed requirement"));assertFalse(security.enabled())
            val status=client.get("/api/security"){header(HttpHeaders.Cookie,cookie)}
            val data=Json.parseToJsonElement(status.bodyAsText()).jsonObject
            assertTrue(data.long("retryAfter") in 1..900);assertTrue(data.long("enrollmentExpiresAt")>System.currentTimeMillis());assertFalse(status.bodyAsText().contains(secret))
            assertEquals(10,db.rows("SELECT * FROM login_attempts").size)
            // Advance only this isolated fixture beyond the throttle window.
            db.execute("UPDATE login_attempts SET at=?",System.currentTimeMillis()-900001)
            val accepted=confirm();assertEquals(HttpStatusCode.OK,accepted.status);assertTrue(security.enabled());assertFalse(db.session(token))
            assertEquals(10,Json.parseToJsonElement(accepted.bodyAsText()).jsonObject["codes"]!!.jsonArray.size)
        };dir.toFile().deleteRecursively()
    }
    @Test fun `operation outcome checks and alert deduplication use observed state`()=runBlocking {
        val dir=Files.createTempDirectory("features-test")
        Store(":memory:").use {db->val p=Projects();val bot=Bot();val f=Features(db,p,bot,Backups(db,Vault(ByteArray(32){1}),dir),notifier=bot)
            f.submit("one","app","start");f.reconcile();assertEquals("succeeded",f.operations().first().str("status"));assertEquals(1,p.calls)
            f.submit("two","app","restart");db.execute("UPDATE operations SET at=? WHERE id='two'",System.currentTimeMillis()-20000);f.reconcile();assertEquals("healthy",f.operations().first{it.str("id")=="two"}.str("status"))
            p.state="exited:unhealthy";repeat(3){f.sample();Thread.sleep(2)};assertEquals(1,bot.alerts);f.sample();assertEquals(1,bot.alerts)
            p.state="running:healthy";f.sample();assertTrue(f.monitoring()["incidents"]!!.jsonArray.first().jsonObject.long("resolved")>0)
            f.setModule("app","service");assertEquals("service",f.module("app")["module"]!!.jsonObject.str("id"));assertFailsWith<IllegalArgumentException>{f.setModule("app","table-tennis")}
            assertFails{f.hostMetric(obj("cpu" to 101,"memory" to 1,"disk" to 1))}
        };dir.toFile().deleteRecursively()
    }
    @Test fun `login requires the second factor and recovery cannot be reused`()=testApplication {
        Store(":memory:").use {db->owner(db);val security=AccountSecurity(db,Vault(ByteArray(32){4}));val secret=security.begin(password);val codes=security.confirm(Totp.code(secret,System.currentTimeMillis()/30000));val p=Projects()
            application{adminModule(db,p,Bot(),"https://admin.test",account=security)}
            suspend fun login(code:String)=client.post("/api/login"){header("Origin","https://admin.test");header("X-Admin-Request","1");contentType(ContentType.Application.Json);setBody(obj("username" to "owner","password" to password,"code" to code).toString())}
            val denied=login("");assertEquals(HttpStatusCode.Unauthorized,denied.status);assertContains(denied.bodyAsText(),"twoFactorRequired")
            assertEquals(HttpStatusCode.OK,login(codes[0]).status);assertEquals(HttpStatusCode.Unauthorized,login(codes[0]).status)
            val recovered=client.post("/api/recover"){header("Origin","https://admin.test");header("X-Admin-Request","1");contentType(ContentType.Application.Json);setBody(obj("username" to "owner","code" to codes[1],"password" to "new recovered password").toString())}
            assertEquals(HttpStatusCode.OK,recovered.status);assertFalse(security.enabled())
        }
    }
}
