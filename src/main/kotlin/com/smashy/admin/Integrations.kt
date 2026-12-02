package com.smashy.admin

import io.ktor.client.HttpClient
import io.ktor.client.request.*
import io.ktor.client.statement.*
import io.ktor.http.*
import kotlinx.coroutines.*
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.json.*

class UpstreamFailure(val service: String, val status: Int = 502) : RuntimeException("$service is unavailable (HTTP $status).")

class Remote(private val http: HttpClient, val base: String, private val token: String, private val label: String) {
    val configured = base.isNotBlank() && token.isNotBlank()

    suspend fun response(path: String, method: HttpMethod = HttpMethod.Get, body: JsonObject? = null): HttpResponse {
        if (!configured) throw UpstreamFailure(label, 503)
        val response = http.request(base.trimEnd('/') + path) {
            this.method = method
            bearerAuth(token); accept(ContentType.Application.Json)
            if (body != null) { contentType(ContentType.Application.Json); setBody(body.toString()) }
        }
        if (response.status.value !in 200..299) throw UpstreamFailure(label,response.status.value)
        return response
    }
    suspend fun json(path: String, method: HttpMethod = HttpMethod.Get, body: JsonObject? = null): JsonElement {
        val text = response(path,method,body).bodyAsText()
        return if (text.isBlank()) obj() else Json.parseToJsonElement(text)
    }
}

interface ProjectControl {
    suspend fun projects(force: Boolean = false): JsonObject
    suspend fun action(uuid: String, action: String)
    suspend fun logs(uuid: String, container: String): String
    suspend fun logs(uuid: String, container: String, lines: Int): String = logs(uuid, container)
    suspend fun submit(uuid:String,action:String,commit:String=""):JsonObject {action(uuid,action);return obj()}
    suspend fun history(uuid:String):JsonObject=obj("history" to emptyList<String>(),"rollbacks" to emptyList<String>())
    suspend fun deployment(uuid:String):JsonObject=obj("status" to "unknown")
}

class Coolify(private val remote: Remote, private val store: Store, private val dashboard: String, private val selfUuid: String, private val botUuid: String = "") : ProjectControl {
    private val mutex = Mutex()
    private var cached: JsonObject? = null
    private var cachedAt = 0L
    override suspend fun projects(force: Boolean): JsonObject = mutex.withLock {
        if (!remote.configured) return@withLock obj("resources" to emptyList<String>(), "groups" to emptyList<String>(), "configured" to false)
        if (!force && cached != null && System.currentTimeMillis()-cachedAt < 10000) return@withLock decorate(cached!!)
        val snapshot = coroutineScope {
            val resources = async { remote.json("/resources").jsonArray }
            val services = async { remote.json("/services").jsonArray.map { it.jsonObject }.associateBy { it.str("uuid") } }
            val groups = remote.json("/projects").jsonArray.map { it.jsonObject }
            val environments = groups.map { group -> async {
                remote.json("/projects/${group.str("uuid")}/environments").jsonArray.map {
                    it.jsonObject.long("id") to obj("project" to group.str("name"),"projectUuid" to group.str("uuid"),"environment" to it.jsonObject.str("name"),"environmentUuid" to it.jsonObject.str("uuid"))
                }
            } }.awaitAll().flatten().toMap()
            val serviceMap = services.await()
            val items = resources.await().map { it.jsonObject }.map { r ->
                val uuid = r.str("uuid")
                val type = when (r.str("type")) { "application" -> "application"; "service" -> "service"; else -> "database" }
                val service = serviceMap[uuid]
                val env = environments[r.long("environment_id")] ?: obj()
                val containers = (service?.get("applications") as? JsonArray).orEmpty() + (service?.get("databases") as? JsonArray).orEmpty()
                val domain = safeLink(r.str("fqdn")) ?: containers.firstNotNullOfOrNull { safeLink(it.jsonObject.str("fqdn")) }
                val dashboardPath = "/project/${env.str("projectUuid")}/environment/${env.str("environmentUuid")}/$type/$uuid"
                obj("uuid" to uuid,"name" to r.str("name"),"type" to type,"status" to r.str("status","unknown"),
                    "url" to domain,"description" to r.str("description"),"project" to env.str("project","Ungrouped"),
                    "environment" to env.str("environment","unknown"),"dashboard" to dashboard.takeIf { it.isNotBlank() }?.let { it.trimEnd('/')+dashboardPath },
                    "canControl" to (uuid != selfUuid),"bot" to (uuid == botUuid),
                    "containers" to containers.map { val c=it.jsonObject; obj("uuid" to c.str("uuid"),"name" to c.str("name"),"status" to c.str("status")) })
            }.sortedWith(compareByDescending<JsonObject> { it["bot"] == JsonPrimitive(true) }.thenBy { it.str("name").lowercase() })
            obj("resources" to items,"groups" to groups.map { obj("uuid" to it.str("uuid"),"name" to it.str("name")) },"updatedAt" to System.currentTimeMillis())
        }
        cached = snapshot; cachedAt = System.currentTimeMillis(); decorate(snapshot)
    }
    private fun decorate(snapshot: JsonObject): JsonObject = JsonObject(snapshot + ("resources" to JsonArray(snapshot.getValue("resources").jsonArray.map {
        val r=it.jsonObject; JsonObject(r + ("meta" to store.meta(r.str("uuid"))))
    })))
    private suspend fun find(uuid: String): JsonObject {
        require(uuid.matches(Regex("[a-zA-Z0-9]{1,64}"))) { "Invalid project identifier." }
        return projects().getValue("resources").jsonArray.firstOrNull { it.jsonObject.str("uuid") == uuid }?.jsonObject ?: throw NoSuchElementException("Project not found.")
    }
    override suspend fun action(uuid: String, action: String) { submit(uuid,action) }
    override suspend fun submit(uuid:String,action:String,commit:String):JsonObject {
        require(action in setOf("start","stop","restart","deploy","rollback")) { "Unknown action." }
        val r=find(uuid)
        require(r["canControl"] == JsonPrimitive(true)) { "Manage the admin panel itself directly in Coolify." }
        val result=if(action=="rollback") {
            require(r.str("type")=="application" && commit.matches(Regex("[A-Za-z0-9._/-]{1,128}"))) {"Invalid rollback target"}
            require(history(uuid)["rollbacks"]!!.jsonArray.any{it.jsonObject.str("commit")==commit}) {"Select an available retained rollback image"}
            remote.json("/applications/$uuid/rollback",HttpMethod.Post,obj("commit" to commit))
        } else if (action == "deploy") {
            require(r.str("type") == "application") { "Redeploy is available for applications." }
            remote.json("/deploy?uuid=$uuid",HttpMethod.Post)
        } else {
            val type = when(r.str("type")) { "application" -> "applications"; "service" -> "services"; else -> "databases" }
            remote.json("/$type/$uuid/$action",HttpMethod.Post)
        }
        cachedAt = 0
        return result as? JsonObject ?: obj()
    }
    override suspend fun history(uuid:String):JsonObject {
        val resource=find(uuid)
        if(resource.str("type")!="application")return obj("history" to emptyList<String>(),"rollbacks" to emptyList<String>())
        val raw=remote.json("/deployments/applications/$uuid")
        val records=if(raw is JsonArray)raw else (raw as? JsonObject)?.get("deployments") as? JsonArray ?: JsonArray(emptyList())
        val history=records.map{it.jsonObject}.take(30).map { r ->obj("uuid" to r.str("deployment_uuid"),"status" to r.str("status"),"commit" to r.str("commit"),"created" to r.str("created_at")) }
        val rollback=remote.json("/applications/$uuid/rollback-images")
        val images=if(rollback is JsonArray)rollback else (rollback as? JsonObject)?.get("images") as? JsonArray ?: JsonArray(emptyList())
        return obj("history" to history,"rollbacks" to images.mapNotNull { e ->
            if(e is JsonPrimitive)e.contentOrNull?.let{obj("commit" to it)} else {val r=e.jsonObject;val commit=r.str("commit").ifBlank{r.str("tag")};commit.takeIf{it.isNotBlank()&&r["is_current"]!=JsonPrimitive(true)}?.let{obj("commit" to it)}}
        })
    }
    override suspend fun deployment(uuid:String):JsonObject {
        require(uuid.matches(Regex("[A-Za-z0-9-]{1,64}")))
        val d=remote.json("/deployments/$uuid").jsonObject
        return obj("uuid" to d.str("deployment_uuid"),"status" to d.str("status"),"commit" to d.str("commit"))
    }
    override suspend fun logs(uuid: String, container: String): String = logs(uuid, container, 150)
    override suspend fun logs(uuid: String, container: String, lines: Int): String {
        val r=find(uuid); val count=lines.coerceIn(1,500)
        val path = when(r.str("type")) {
            "application" -> "/applications/$uuid/logs?lines=$count&show_timestamps=true"
            "service" -> {
                val containers = r.getValue("containers").jsonArray
                val c = (if (container.isBlank()) containers.firstOrNull() else containers.firstOrNull { it.jsonObject.str("uuid") == container })?.jsonObject
                    ?: throw IllegalArgumentException("Select a container to view its logs.")
                "/services/$uuid/logs?sub_service_name=${c.str("name").encodeURLParameter()}&lines=$count&show_timestamps=true"
            }
            else -> "/databases/$uuid/logs?lines=$count&show_timestamps=true"
        }
        val result = remote.json(path)
        return if (result is JsonObject) result.str("logs", "No logs returned.").takeLast(300000) else "No logs returned."
    }
}

fun safeLink(value: String): String? = value.split(',').firstNotNullOfOrNull { raw ->
    try { java.net.URI(raw.trim()).takeIf { it.scheme in setOf("http","https") && !it.host.isNullOrBlank() && it.userInfo == null }?.toString() } catch (_: Exception) { null }
}

interface BotControl {
    suspend fun overview(): JsonElement
    suspend fun decide(id: Long, decision: String): JsonElement
    suspend fun backup(): ByteArray
    suspend fun reply(id:Long,text:String) {throw IllegalArgumentException("Feedback replies are not connected")}
    suspend fun unlink(chatId:Long) {throw IllegalArgumentException("Profile management is not connected")}
}

/**
 * The panel's own Telegram alerts (incidents, app alerts, the weekly digest), sent to the owner's chat through the
 * owner's personal bot. Never through the table tennis bot: its administrators' chat is for the bot's players.
 */
fun interface Notifier {
    suspend fun send(text: String)
    companion object {
        /** No bot configured: every send fails, so callers keep the alert for a later run. */
        val Off = Notifier { throw IllegalStateException("Telegram alerts are not connected") }
    }
}

/** Sends plain text with link previews off; [token] and [chat] come from ALERT_TELEGRAM_BOT_TOKEN and ALERT_TELEGRAM_CHAT_ID. */
class TelegramNotifier(private val http: HttpClient, private val token: String, private val chat: String, private val api: String = "https://api.telegram.org") : Notifier {
    override suspend fun send(text: String) {
        require(text.isNotBlank() && text.length <= 4096)
        val body = obj("chat_id" to chat, "text" to text, "link_preview_options" to obj("is_disabled" to true))
        val response = http.post("${api.trimEnd('/')}/bot$token/sendMessage") { contentType(ContentType.Application.Json); setBody(body.toString()) }
        if (response.status.value !in 200..299) throw UpstreamFailure("Telegram", response.status.value)
    }
}
class TennisBot(private val remote: Remote) : BotControl {
    override suspend fun overview() = remote.json("/internal/admin/overview")
    override suspend fun decide(id: Long, decision: String): JsonElement {
        require(id > 0 && decision in setOf("approve","reject")) { "Invalid claim decision." }
        return remote.json("/internal/admin/claims/$id/$decision",HttpMethod.Post)
    }
    override suspend fun reply(id:Long,text:String) {require(id>0 && text.isNotBlank() && text.length<=3500);remote.json("/internal/admin/feedback/$id/reply",HttpMethod.Post,obj("text" to text))}
    override suspend fun unlink(chatId:Long) {require(chatId>0);remote.json("/internal/admin/profiles/$chatId/unlink",HttpMethod.Post)}
    override suspend fun backup(): ByteArray = remote.response("/internal/admin/backup",HttpMethod.Post).readRawBytes()
}
