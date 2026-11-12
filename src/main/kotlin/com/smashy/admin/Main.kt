package com.smashy.admin

import io.ktor.client.HttpClient
import io.ktor.client.engine.cio.CIO
import io.ktor.client.plugins.HttpTimeout
import io.ktor.http.*
import io.ktor.server.application.*
import io.ktor.server.engine.embeddedServer
import io.ktor.server.netty.Netty
import io.ktor.server.plugins.compression.*
import io.ktor.server.request.*
import io.ktor.server.response.*
import io.ktor.server.routing.*
import io.ktor.util.AttributeKey
import io.ktor.utils.io.readRemaining
import kotlinx.io.readByteArray
import kotlinx.coroutines.CancellationException
import kotlinx.serialization.json.*
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.attribute.PosixFilePermissions

private val sessionKey = AttributeKey<String>("owner-session")
class ApiError(val status: HttpStatusCode, override val message: String) : RuntimeException(message)

suspend fun ApplicationCall.json(value: JsonElement, status: HttpStatusCode = HttpStatusCode.OK) = respondText(value.toString(),ContentType.Application.Json,status)
suspend fun ApplicationCall.input(): JsonObject {
    val bytes = receiveChannel().readRemaining(16385).readByteArray()
    if (bytes.size > 16384) throw ApiError(HttpStatusCode.PayloadTooLarge,"Request is too large.")
    return try { Json.parseToJsonElement(bytes.decodeToString()).jsonObject } catch (_: Exception) { throw IllegalArgumentException("Expected a JSON object.") }
}

fun Application.adminModule(store: Store, projects: ProjectControl, bot: BotControl, origin: String, secureCookies: Boolean = true, secrets: List<String> = emptyList()) {
    install(Compression) { gzip { minimumSize(1000) } }
    intercept(ApplicationCallPipeline.Plugins) {
        call.response.header("X-Content-Type-Options","nosniff")
        call.response.header("X-Frame-Options","DENY")
        call.response.header("Referrer-Policy","no-referrer")
        call.response.header("Permissions-Policy","camera=(), microphone=(), geolocation=()")
        call.response.header("Content-Security-Policy","default-src 'self'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
        call.response.header("Cache-Control","no-store")
        if (secureCookies) call.response.header("Strict-Transport-Security","max-age=31536000")
        val path = call.request.path()
        try {
            if (call.request.httpMethod !in listOf(HttpMethod.Get,HttpMethod.Head)) {
                if (call.request.headers["Origin"] != origin || call.request.headers["X-Admin-Request"] != "1")
                    throw ApiError(HttpStatusCode.Forbidden,"Request origin is not allowed.")
            }
            if (path.startsWith("/api/") && path !in setOf("/api/session","/api/login","/api/setup")) {
                val token = call.request.cookies["admin_session"].orEmpty()
                if (!store.session(token)) throw ApiError(HttpStatusCode.Unauthorized,"Please sign in.")
                call.attributes.put(sessionKey,token)
                if (call.request.httpMethod !in listOf(HttpMethod.Get,HttpMethod.Head) && !equal(call.request.headers["X-CSRF-Token"].orEmpty(),digest("csrf:$token")))
                    throw ApiError(HttpStatusCode.Forbidden,"Session check failed. Reload and try again.")
            }
            proceed()
        } catch (e: CancellationException) { throw e }
        catch (e: Exception) {
            val (status,message) = when(e) {
                is ApiError -> e.status to e.message
                is IllegalArgumentException -> HttpStatusCode.BadRequest to (e.message ?: "Invalid request.")
                is NoSuchElementException -> HttpStatusCode.NotFound to (e.message ?: "Not found.")
                is UpstreamFailure -> HttpStatusCode.BadGateway to e.message.orEmpty()
                else -> { call.application.log.warn("Request failed ({})",e.javaClass.simpleName); HttpStatusCode.BadGateway to "Unable to complete the request. Refresh to check its result before retrying." }
            }
            if (!call.response.isCommitted) call.json(obj("error" to message),status)
            finish()
        }
    }
    fun ApplicationCall.setSession(token: String) { response.cookies.append(Cookie("admin_session",token,path="/",maxAge=43200,httpOnly=true,secure=secureCookies,extensions=mapOf("SameSite" to "Strict"))) }
    suspend fun ApplicationCall.operation(target: String, action: String, block: suspend () -> Unit) {
        val requestId=request.headers["X-Request-ID"].orEmpty()
        if (!store.beginAction(store.owner().orEmpty(),target,action,requestId)) throw ApiError(HttpStatusCode.Conflict,"This action was already submitted. Refresh to see its result.")
        try { block(); store.finishAction(requestId,"accepted") }
        catch(e: Exception) { store.finishAction(requestId,"failed-or-uncertain"); throw e }
    }
    routing {
        get("/healthz") { call.respondText("ok") }
        get("/api/session") {
            val token=call.request.cookies["admin_session"].orEmpty()
            val authenticated=store.session(token)
            call.json(obj("authenticated" to authenticated,"setupRequired" to (store.owner() == null),"owner" to if(authenticated) store.owner() else null,"csrf" to if(authenticated) digest("csrf:$token") else null))
        }
        post("/api/setup") {
            if (!store.allowLogin()) throw ApiError(HttpStatusCode.TooManyRequests,"Too many attempts. Try again in 15 minutes.")
            val body=call.input()
            if (!store.setup(body.str("token"),body.str("username"),body.str("password"))) throw ApiError(HttpStatusCode.Forbidden,"This setup link is invalid, expired, or already used.")
            val token=store.newSession(); call.setSession(token); call.json(obj("ok" to true))
        }
        post("/api/login") {
            if (!store.allowLogin()) throw ApiError(HttpStatusCode.TooManyRequests,"Too many attempts. Try again in 15 minutes.")
            val body=call.input()
            require(body.str("password").length <= 256 && body.str("username").length <= 80)
            if (!store.passwordMatches(body.str("username"),body.str("password"))) {
                store.audit("anonymous","account","login","denied")
                throw ApiError(HttpStatusCode.Unauthorized,"Incorrect username or password.")
            }
            val token=store.newSession(); call.setSession(token); store.audit(store.owner().orEmpty(),"account","login","completed"); call.json(obj("ok" to true))
        }
        post("/api/logout") {
            store.logout(call.attributes[sessionKey]); call.response.cookies.append(Cookie("admin_session","",path="/",maxAge=0,secure=secureCookies,httpOnly=true,extensions=mapOf("SameSite" to "Strict")))
            store.audit(store.owner().orEmpty(),"account","logout","completed"); call.json(obj("ok" to true))
        }
        post("/api/password") {
            val body=call.input()
            if (!store.changePassword(body.str("current"),body.str("password"))) throw ApiError(HttpStatusCode.Forbidden,"Current password is incorrect.")
            call.setSession(store.newSession()); call.json(obj("ok" to true))
        }
        get("/api/projects") { call.json(projects.projects(call.request.queryParameters["refresh"] == "1")) }
        post("/api/projects/{uuid}/metadata") {
            val uuid=call.parameters["uuid"].orEmpty()
            if (projects.projects().getValue("resources").jsonArray.none { it.jsonObject.str("uuid") == uuid }) throw NoSuchElementException("Project not found.")
            store.saveMeta(uuid,call.input()); store.audit(store.owner().orEmpty(),uuid,"project-details","saved"); call.json(obj("ok" to true))
        }
        post("/api/projects/{uuid}/actions/{action}") {
            val uuid=call.parameters["uuid"].orEmpty(); val action=call.parameters["action"].orEmpty()
            call.operation(uuid,action) { projects.action(uuid,action) }; call.json(obj("message" to "Action accepted by Coolify. Status may take a moment to update."),HttpStatusCode.Accepted)
        }
        get("/api/projects/{uuid}/logs") {
            var logs=projects.logs(call.parameters["uuid"].orEmpty(),call.request.queryParameters["container"].orEmpty())
            secrets.filter { it.length >= 8 }.forEach { logs=logs.replace(it,"[redacted]") }
            logs=logs.replace(Regex("\\b[0-9]{6,}:[A-Za-z0-9_-]{20,}"),"[telegram-token]")
                .replace(Regex("(?i)Bearer\\s+[A-Za-z0-9_.|=-]+"),"Bearer [redacted]")
            store.audit(store.owner().orEmpty(),call.parameters["uuid"].orEmpty(),"logs","read")
            call.json(obj("logs" to logs))
        }
        get("/api/bot") { call.json(bot.overview()) }
        post("/api/bot/claims/{id}/{decision}") {
            val id=call.parameters["id"]?.toLongOrNull() ?: throw IllegalArgumentException("Invalid claim.")
            val decision=call.parameters["decision"].orEmpty()
            var result: JsonElement = obj()
            call.operation("claim:$id",decision) { result=bot.decide(id,decision) }; call.json(result)
        }
        post("/api/bot/backup") {
            var bytes=byteArrayOf()
            call.operation("table-tennis-bot","backup") { bytes=bot.backup() }
            call.response.header(HttpHeaders.ContentDisposition,"attachment; filename=\"table-tennis-${java.time.LocalDate.now()}.db\"")
            call.respondBytes(bytes,ContentType.Application.OctetStream)
        }
        get("/api/audit") { call.json(obj("events" to store.audits())) }
        get("/") { call.respondText(javaClass.getResource("/web/index.html")!!.readText(),ContentType.Text.Html) }
        get("/assets/{file}") {
            val name=call.parameters["file"].orEmpty()
            val type=when(name) { "app.js" -> ContentType.Application.JavaScript; "app.css" -> ContentType.Text.CSS; "inter.woff2" -> ContentType("font","woff2"); "favicon.svg" -> ContentType.Image.SVG; else -> null }
            if(type == null) call.respondText("Not found",status=HttpStatusCode.NotFound)
            else call.respondBytes(javaClass.getResourceAsStream("/web/$name")!!.readBytes(),type)
        }
    }
}

fun main(args: Array<String>) {
    val env=System.getenv()
    val origin=env["PUBLIC_URL"]?.trimEnd('/') ?: "http://localhost:8080"
    require(java.net.URI(origin).rawPath.orEmpty().isEmpty()) { "PUBLIC_URL must be an origin without a path." }
    val path=env["DATABASE_PATH"] ?: "data/admin.db"
    val store=Store(path)
    val renew = args.contentEquals(arrayOf("--renew-setup"))
    require(args.isEmpty() || renew) { "Unknown command" }
    if (renew) require(store.owner() == null) { "An owner already exists. Setup cannot be reopened." }
    if (renew || store.owner() == null && store.setting("setup_hash") == null) {
        val token=randomToken(); store.prepareSetup(token,replace=renew)
        val file=Path.of(path).toAbsolutePath().parent.resolve("owner-setup.url")
        val temp=Files.createTempFile(file.parent,".owner-",".url",PosixFilePermissions.asFileAttribute(PosixFilePermissions.fromString("rw-------")))
        Files.writeString(temp,"$origin/#setup=$token\n")
        Files.move(temp,file,java.nio.file.StandardCopyOption.ATOMIC_MOVE,java.nio.file.StandardCopyOption.REPLACE_EXISTING)
        println("Owner setup link is in ${file.fileName}. It expires in 24 hours and can be used once.")
    }
    if (renew) { store.close(); return }
    val http=HttpClient(CIO) {
        followRedirects=false
        install(HttpTimeout) { requestTimeoutMillis=30000; connectTimeoutMillis=5000; socketTimeoutMillis=25000 }
    }
    val coolifyToken=requireNotNull(env["COOLIFY_API_TOKEN"]) { "COOLIFY_API_TOKEN is required" }
    val botToken=requireNotNull(env["BOT_ADMIN_TOKEN"]) { "BOT_ADMIN_TOKEN is required" }
    val coolify=Coolify(Remote(http,env["COOLIFY_API_URL"] ?: "http://coolify:8080/api/v1",coolifyToken,"Coolify"),store,env["COOLIFY_DASHBOARD_URL"] ?: "https://coolify.tleskiv.xyz",env["SELF_RESOURCE_UUID"].orEmpty())
    val bot=TennisBot(Remote(http,env["BOT_ADMIN_URL"] ?: "http://ranking-bot-jhm1k4lidqg7uwd1jue1twzb:8080",botToken,"Table tennis bot"))
    val server=embeddedServer(Netty,host="0.0.0.0",port=env["PORT"]?.toInt() ?: 8080) {
        adminModule(store,coolify,bot,origin,origin.startsWith("https://"),listOf(coolifyToken,botToken))
    }
    Runtime.getRuntime().addShutdownHook(Thread { server.stop(1000,5000); http.close(); store.close() })
    server.start(wait=true)
}
