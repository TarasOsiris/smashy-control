package com.smashy.admin

import io.ktor.client.HttpClient
import io.ktor.client.engine.cio.CIO
import io.ktor.client.plugins.HttpTimeout
import io.ktor.client.request.*
import io.ktor.client.statement.*
import io.ktor.http.*
import io.ktor.server.engine.embeddedServer
import io.ktor.server.netty.Netty
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.*
import java.nio.file.Path
import java.nio.file.Files
import java.util.UUID

/** Live checks use an isolated SQLite database and never create an owner on the deployed panel. */
fun main() = runBlocking {
    val secretDir=Path.of(System.getenv("ADMIN_CHECK_SECRETS_DIR") ?: "${System.getProperty("user.home")}/.secrets/project-admin")
    val coolifyToken=Files.readString(secretDir.resolve("coolify-runtime-token.secret")).trim()
    val botToken=Files.readString(secretDir.resolve("bot-admin-token.secret")).trim()
    val self=Json.parseToJsonElement(Files.readString(Path.of("deployment.json"))).jsonObject.str("service_uuid")
    val http=HttpClient(CIO) { followRedirects=false; install(HttpTimeout) { requestTimeoutMillis=45000;connectTimeoutMillis=5000 } }
    val dir=Files.createTempDirectory("admin-integration-")
    val db=Store(dir.resolve("admin.db").toString())
    val setup=randomToken();val password=randomToken();db.prepareSetup(setup);check(db.setup(setup,"integration-owner",password))
    val projects=Coolify(Remote(http,"http://localhost:8000/api/v1",coolifyToken,"Coolify"),db,"https://coolify.tleskiv.xyz",self)
    val bot=TennisBot(Remote(http,System.getenv("BOT_ADMIN_URL") ?: "https://tt.smashyapps.com",botToken,"Bot"))
    val vault=Vault.load(dir.resolve("vault.key"));val features=Features(db,projects,bot,Backups(db,vault,dir.resolve("backups")));val security=AccountSecurity(db,vault)
    val server=embeddedServer(Netty,host="127.0.0.1",port=0) {adminModule(db,projects,bot,"https://integration.invalid",secureCookies=false,secrets=listOf(coolifyToken,botToken),features=features,account=security,vault=vault)}
    server.start(wait=false)
    val base="http://127.0.0.1:${server.engine.resolvedConnectors().single().port}"
    try {
        check(http.get("$base/api/projects").status == HttpStatusCode.Unauthorized)
        val login=http.post("$base/api/login") {header("Origin","https://integration.invalid");header("X-Admin-Request","1");contentType(ContentType.Application.Json);setBody(obj("username" to "integration-owner","password" to password).toString())}
        check(login.status == HttpStatusCode.OK)
        val cookie=login.headers[HttpHeaders.SetCookie]!!.substringBefore(';')
        val raw=cookie.substringAfter('=')
        suspend fun get(path: String): JsonObject {
            val response=http.get(base+path){header(HttpHeaders.Cookie,cookie)}
            check(response.status == HttpStatusCode.OK) { "$path returned ${response.status.value}" }
            val text=response.bodyAsText();check(!text.contains(coolifyToken));check(!text.contains(botToken))
            return Json.parseToJsonElement(text).jsonObject
        }
        val snapshot=get("/api/projects")
        val items=snapshot.getValue("resources").jsonArray
        check(items.size >= 20)
        val tennis=items.first { it.jsonObject["bot"] == JsonPrimitive(true) }.jsonObject
        check(tennis.str("url") == "https://tt.smashyapps.com")
        check(items.first { it.jsonObject.str("uuid") == self }.jsonObject["canControl"] == JsonPrimitive(false))
        val overview=get("/api/bot");check(overview.long("players") > 0);check(overview["dailyUsage"]!!.jsonArray.size == 7)
        check(overview["profiles"] is JsonArray)
        check(get("/api/security")["twoFactor"] == JsonPrimitive(false))
        check(get("/api/operations")["operations"] is JsonArray)
        check(get("/api/backups")["backups"] is JsonArray)
        check(get("/api/monitoring")["metrics"] is JsonArray)
        check(get("/api/projects/${tennis.str("uuid")}/module")["module"]!!.jsonObject.str("id")=="table-tennis")
        for(item in items.filter{it.jsonObject.str("type")=="application"}.take(1)) {
            val history=get("/api/projects/${item.jsonObject.str("uuid")}/deployments")
            check(history["history"] is JsonArray && history["rollbacks"] is JsonArray)
        }
        val logs=get("/api/projects/${tennis.str("uuid")}/logs");check(logs.str("logs").isNotBlank())
        val selfStop=http.post("$base/api/projects/$self/actions/stop") {header(HttpHeaders.Cookie,cookie);header("Origin","https://integration.invalid");header("X-Admin-Request","1");header("X-CSRF-Token",digest("csrf:$raw"));header("X-Request-ID",UUID.randomUUID().toString())}
        check(selfStop.status == HttpStatusCode.BadRequest)
        check(get("/api/audit").getValue("events").jsonArray.isNotEmpty())
        println("Live integration passed: ${items.size} Coolify resources, real bot overview, seven usage days, container logs, anonymous rejection and panel self-protection. No workload action was sent.")
    } finally {
        server.stop(500,2000); http.close(); db.close();dir.toFile().deleteRecursively()
    }
}
