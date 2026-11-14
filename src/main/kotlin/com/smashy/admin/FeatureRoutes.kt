package com.smashy.admin

import io.ktor.http.*
import io.ktor.server.application.*
import io.ktor.server.request.*
import io.ktor.server.response.*
import io.ktor.server.routing.*
import java.nio.file.Files
import java.util.Base64

fun Route.featureRoutes(f:Features,security:AccountSecurity,vault:Vault,secureCookies:Boolean) {
    fun ApplicationCall.renew(){response.cookies.append(Cookie("admin_session",f.db.newSession(),path="/",maxAge=43200,httpOnly=true,secure=secureCookies,extensions=mapOf("SameSite" to "Strict")))}
    fun ApplicationCall.proof(body:kotlinx.serialization.json.JsonObject){verificationAttempt(f.db);security.requirePassword(body.str("password"));require(security.verify(body.str("code"))){"Enter a fresh authenticator or recovery code."}}
    suspend fun ApplicationCall.audited(target:String,action:String,block:suspend()->Unit){
        val id=request.headers["X-Request-ID"].orEmpty()
        if(!f.db.beginAction(f.db.owner().orEmpty(),target,action,id))throw ApiError(HttpStatusCode.Conflict,"Action already submitted")
        try{block();f.db.finishAction(id,"completed")}catch(e:Exception){f.db.finishAction(id,"failed-or-uncertain");throw e}
    }
    get("/api/security"){call.json(security.status())}
    post("/api/security/enroll") {val b=call.input();call.verificationAttempt(f.db);val secret=security.begin(b.str("password"));f.db.audit(f.db.owner().orEmpty(),"account","2fa-enrollment","started");call.json(obj("secret" to secret,"expiresAt" to security.status().long("enrollmentExpiresAt"),"uri" to "otpauth://totp/Smashy%20Control:${f.db.owner().orEmpty().encodeURLParameter()}?secret=$secret&issuer=Smashy%20Control&digits=6&period=30"))}
    post("/api/security/confirm"){call.verificationAttempt(f.db);val codes=security.confirm(call.input().str("code"));call.renew();f.db.audit(f.db.owner().orEmpty(),"account","2fa","enabled");call.json(obj("codes" to codes))}
    post("/api/security/disable"){val b=call.input();call.verificationAttempt(f.db);security.disable(b.str("password"),b.str("code"));call.renew();f.db.audit(f.db.owner().orEmpty(),"account","2fa","disabled");call.json(obj("ok" to true))}
    post("/api/security/codes"){val b=call.input();call.proof(b);val codes=f.db.atomic{security.rotateCodes()};f.db.audit(f.db.owner().orEmpty(),"account","recovery-codes","rotated");call.json(obj("codes" to codes))}
    post("/api/security/key"){call.proof(call.input());f.db.audit(f.db.owner().orEmpty(),"backups","recovery-key","exported");call.json(obj("key" to Base64.getEncoder().encodeToString(vault.key),"format" to "SCF1 chunked AES-256-GCM backups; SCV1 secrets"))}
    get("/api/operations"){call.json(obj("operations" to f.operations()))}
    get("/api/projects/{uuid}/module"){call.json(f.module(call.parameters["uuid"].orEmpty()))}
    post("/api/projects/{uuid}/module"){val uuid=call.parameters["uuid"].orEmpty();f.setModule(uuid,call.input().str("type"));f.db.audit(f.db.owner().orEmpty(),uuid,"admin-module","saved");call.json(obj("ok" to true))}
    get("/api/projects/{uuid}/deployments"){call.json(f.projects.history(call.parameters["uuid"].orEmpty()))}
    post("/api/projects/{uuid}/rollback"){val uuid=call.parameters["uuid"].orEmpty();val b=call.input();call.audited(uuid,"rollback"){f.submit(call.request.headers["X-Request-ID"].orEmpty(),uuid,"rollback",b.str("commit"))};call.json(obj("message" to "Rollback accepted by Coolify"),HttpStatusCode.Accepted)}
    post("/api/bot/feedback/{id}/reply"){val id=call.parameters["id"]?.toLongOrNull()?:error("Invalid feedback");val b=call.input();call.audited("feedback:$id","reply"){f.bot.reply(id,b.str("text"))};call.json(obj("ok" to true))}
    post("/api/bot/profiles/{id}/unlink"){val id=call.parameters["id"]?.toLongOrNull()?:error("Invalid profile");call.audited("profile:$id","unlink"){f.bot.unlink(id)};call.json(obj("ok" to true))}
    get("/api/backups"){call.json(obj("backups" to f.backups.list(),"keep" to (f.db.setting("backup_keep")?:"30"),"hours" to (f.db.setting("backup_hours")?:"24"),"destination" to "Encrypted GitHub release assets in TarasOsiris/smashy-control"))}
    post("/api/backups"){var result=obj();call.audited("admin-db","backup"){result=f.backups.create()};call.json(result)}
    post("/api/backups/settings"){val b=call.input();require(b.long("keep") in 3..90 && b.long("hours") in 1..168);f.db.setting("backup_keep",b.long("keep").toString());f.db.setting("backup_hours",b.long("hours").toString());f.db.audit(f.db.owner().orEmpty(),"backups","retention","saved");call.json(obj("ok" to true))}
    post("/api/backups/{name}/verify"){val name=call.parameters["name"].orEmpty();call.json(f.backups.verify(name));f.db.audit(f.db.owner().orEmpty(),name,"restore-rehearsal","verified")}
    get("/api/backups/{name}/download"){val name=call.parameters["name"].orEmpty();val file=f.backups.path(name);require(Files.exists(file));call.response.header(HttpHeaders.ContentDisposition,"attachment; filename=\"$name\"");call.respondFile(file.toFile())}
    get("/api/monitoring"){call.json(f.monitoring())}
    post("/api/monitoring/settings"){val b=call.input();val chosen=f.alertSettings.filterKeys{it in b};require(chosen.isNotEmpty()&&chosen.keys.all{b.str(it) in setOf("on","off")})
        chosen.forEach{(key,setting)->f.db.setting(setting,b.str(key));f.db.audit(f.db.owner().orEmpty(),"monitoring",key,b.str(key))};call.json(obj("ok" to true))}
}
