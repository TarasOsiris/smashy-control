package com.smashy.admin

import kotlinx.serialization.json.*
import java.nio.file.*
import java.nio.file.attribute.PosixFilePermissions
import java.sql.DriverManager
import java.util.UUID

class Backups(private val db:Store,private val vault:Vault,private val directory:Path) {
    init {
        Files.createDirectories(directory);Files.setPosixFilePermissions(directory,PosixFilePermissions.fromString("rwx------"))
        db.execute("CREATE TABLE IF NOT EXISTS backups(name TEXT PRIMARY KEY,at INTEGER NOT NULL,bytes INTEGER NOT NULL,verified INTEGER NOT NULL,uploaded INTEGER NOT NULL DEFAULT 0)")
    }
    @Synchronized fun create():JsonObject {
        val temp=Files.createTempDirectory(directory,".snapshot-",PosixFilePermissions.asFileAttribute(PosixFilePermissions.fromString("rwx------")))
        try {
            val source=temp.resolve("snapshot.db");db.snapshot(source)
            val sealed=temp.resolve("encrypted.aes");vault.encryptFile(source,sealed);val restored=temp.resolve("restore-check.db");vault.decryptFile(sealed,restored)
            validate(restored)
            val name="admin-${System.currentTimeMillis()}-${UUID.randomUUID()}.sqlite.aes"
            val file=directory.resolve(name);Files.move(sealed,file);Files.setPosixFilePermissions(file,PosixFilePermissions.fromString("rw-------"))
            db.execute("INSERT INTO backups(name,at,bytes,verified) VALUES(?,?,?,1)",name,System.currentTimeMillis(),Files.size(file))
            db.setting("last_backup_at",System.currentTimeMillis().toString())
            val keep=db.setting("backup_keep")?.toIntOrNull()?:30
            list().drop(keep).forEach { old ->Files.deleteIfExists(path(old.str("name")));db.execute("DELETE FROM backups WHERE name=?",old.str("name")) }
            return list().first{it.str("name")==name}
        }finally{temp.toFile().deleteRecursively()}
    }
    fun list()=db.rows("SELECT * FROM backups ORDER BY at DESC")
    fun path(name:String):Path {require(name.matches(Regex("admin-[0-9]+-[a-f0-9-]{36}\\.sqlite\\.aes"))){"Invalid backup name"};return directory.resolve(name)}
    fun verify(name:String):JsonObject {
        val temp=Files.createTempDirectory(directory,".verify-")
        try {val target=temp.resolve("restored.db");vault.decryptFile(path(name),target);validate(target);return obj("verified" to true,"name" to name)}finally{temp.toFile().deleteRecursively()}
    }
    fun uploaded(name:String){path(name);require(db.execute("UPDATE backups SET uploaded=? WHERE name=?",System.currentTimeMillis(),name)==1)}
    fun due()=System.currentTimeMillis()-(db.setting("last_backup_at")?.toLongOrNull()?:0)>((db.setting("backup_hours")?.toLongOrNull()?:24)*3600000)
    companion object {
        fun validate(path:Path) {
            DriverManager.getConnection("jdbc:sqlite:file:${path.toAbsolutePath()}?mode=ro").use {c ->c.createStatement().use {s ->
                s.executeQuery("PRAGMA integrity_check").use{r->require(r.next()&&r.getString(1)=="ok"){"Restored database failed integrity validation"}}
                s.executeQuery("SELECT name FROM sqlite_master WHERE type='table' AND name='owner'").use{require(it.next()){"Not a control center database"}}
            }}
        }
        /** Offline only: call after stopping the panel; existing database is preserved as a safety copy. */
        fun restore(encrypted:Path,target:Path,vault:Vault) {
            require(!Files.exists(Path.of(target.toString()+"-wal"))){"Stop the panel and checkpoint its SQLite WAL before restoring."}
            val temp=Files.createTempFile(target.parent,".restore-",".db",PosixFilePermissions.asFileAttribute(PosixFilePermissions.fromString("rw-------")))
            try {Files.delete(temp);vault.decryptFile(encrypted,temp);validate(temp)
                if(Files.exists(target))Files.copy(target,target.resolveSibling("admin-before-restore-${System.currentTimeMillis()}.db"))
                Files.move(temp,target,StandardCopyOption.REPLACE_EXISTING,StandardCopyOption.ATOMIC_MOVE)
            }finally{Files.deleteIfExists(temp)}
        }
    }
}
interface ProjectModule {val id:String;val title:String;fun describe(resource:JsonObject):JsonObject}
class StandardModule(override val id:String,override val title:String):ProjectModule {
    override fun describe(resource:JsonObject)=obj("id" to id,"title" to title,"domain" to resource.str("url"),"containers" to resource["containers"],"businessAdmin" to if(id=="table-tennis")"tennis" else null)
}
/** Uptime checks of public URLs come from the host through [Insights], which shares the incidents table this class alerts from. */
class Features(val db:Store,val projects:ProjectControl,val bot:BotControl,val backups:Backups,val insights:Insights=Insights(db),val notifier:Notifier=Notifier.Off,private val monitoringUrl:String="") {
    val modules=listOf(StandardModule("website","Website"),StandardModule("service","Service"),StandardModule("table-tennis","Table Tennis Bot")).associateBy{it.id}
    init {
        db.execute("CREATE TABLE IF NOT EXISTS project_modules(uuid TEXT PRIMARY KEY,type TEXT NOT NULL)")
        db.execute("CREATE TABLE IF NOT EXISTS operations(id TEXT PRIMARY KEY,uuid TEXT NOT NULL,action TEXT NOT NULL,at INTEGER NOT NULL,updated INTEGER NOT NULL,status TEXT NOT NULL,detail TEXT NOT NULL,upstream TEXT NOT NULL DEFAULT '')")
        db.execute("CREATE TABLE IF NOT EXISTS health_samples(uuid TEXT NOT NULL,at INTEGER NOT NULL,ok INTEGER NOT NULL,status TEXT NOT NULL,PRIMARY KEY(uuid,at))")
        db.execute("CREATE TABLE IF NOT EXISTS incidents(id INTEGER PRIMARY KEY,uuid TEXT NOT NULL,at INTEGER NOT NULL,resolved INTEGER NOT NULL DEFAULT 0,detail TEXT NOT NULL,notified INTEGER NOT NULL DEFAULT 0)")
        db.execute("CREATE TABLE IF NOT EXISTS host_metrics(at INTEGER PRIMARY KEY,cpu REAL NOT NULL,memory REAL NOT NULL,disk REAL NOT NULL)")
        db.execute("CREATE TABLE IF NOT EXISTS observed_errors(hash TEXT PRIMARY KEY,uuid TEXT NOT NULL,at INTEGER NOT NULL)")
        db.execute("CREATE INDEX IF NOT EXISTS health_time ON health_samples(at)")
        db.execute("CREATE INDEX IF NOT EXISTS error_time ON observed_errors(at)")
    }
    suspend fun resource(uuid:String):JsonObject=projects.projects().getValue("resources").jsonArray.firstOrNull{it.jsonObject.str("uuid")==uuid}?.jsonObject?:throw NoSuchElementException("Project not found")
    suspend fun module(uuid:String):JsonObject {
        val r=resource(uuid);val type=db.rows("SELECT type FROM project_modules WHERE uuid=?",uuid).firstOrNull()?.str("type")?:if(r["bot"]==JsonPrimitive(true))"table-tennis" else if(r.str("url").isNotBlank())"website" else "service"
        val selected=modules.getValue(type)
        val h=db.rows("SELECT COUNT(*) total,COALESCE(SUM(ok),0) healthy FROM health_samples WHERE uuid=? AND at>?",uuid,System.currentTimeMillis()-86400000).single()
        return obj("module" to selected.describe(r),"modules" to modules.values.filter{it.id!="table-tennis"||r["bot"]==JsonPrimitive(true)}.map{obj("id" to it.id,"title" to it.title)},"samples" to h.long("total"),"uptime" to if(h.long("total")>0)h.long("healthy")*100.0/h.long("total") else null,"errors" to db.rows("SELECT COUNT(*) n FROM observed_errors WHERE uuid=? AND at>?",uuid,System.currentTimeMillis()-86400000).single().long("n"),"operations" to operations(uuid))
    }
    suspend fun setModule(uuid:String,type:String){val r=resource(uuid);require(type in modules && (type!="table-tennis"||r["bot"]==JsonPrimitive(true)));db.execute("INSERT OR REPLACE INTO project_modules VALUES(?,?)",uuid,type)}
    fun operations(uuid:String?=null)=if(uuid==null)db.rows("SELECT * FROM operations ORDER BY at DESC LIMIT 100")else db.rows("SELECT * FROM operations WHERE uuid=? ORDER BY at DESC LIMIT 30",uuid)
    suspend fun submit(id:String,uuid:String,action:String,commit:String="") {
        db.execute("INSERT INTO operations(id,uuid,action,at,updated,status,detail) VALUES(?,?,?,?,?,'submitting','Request sent to Coolify')",id,uuid,action,System.currentTimeMillis(),System.currentTimeMillis())
        try {
            val result=projects.submit(uuid,action,commit)
            val upstream=result.str("deployment_uuid").ifBlank{(result["deployments"] as? JsonArray)?.firstOrNull()?.jsonObject?.str("deployment_uuid").orEmpty()}
            db.execute("UPDATE operations SET status='accepted',detail='Accepted by Coolify',upstream=? WHERE id=?",upstream,id)
        }catch(e:Exception){db.execute("UPDATE operations SET status='unconfirmed',detail='Request failed or its outcome is uncertain' WHERE id=?",id);throw e}
    }
    suspend fun reconcile() {
        val now=System.currentTimeMillis();val resources=projects.projects(true).getValue("resources").jsonArray.map{it.jsonObject}.associateBy{it.str("uuid")}
        for(op in db.rows("SELECT * FROM operations WHERE status IN ('accepted','submitting','running')")) {
            try {
                var status="running";var detail="Waiting for Coolify"
                if(op.str("upstream").isNotBlank()){
                    val d=projects.deployment(op.str("upstream"));val raw=d.str("status")
                    status=when(raw){"finished"->"succeeded";"failed","cancelled","canceled"->"failed";else->"running"};detail="Coolify deployment: $raw"
                }else {
                    val r=resources[op.str("uuid")];val running=r?.str("status")?.startsWith("running")==true;val healthy=running&&r?.str("status")?.contains("unhealthy")!=true
                    if(op.str("action")=="stop" && r!=null && (r.str("status").startsWith("exited") || r.str("status").startsWith("stopped"))){status="succeeded";detail="Resource is stopped"}
                    else if(op.str("action")=="start"&&healthy){status="succeeded";detail="Resource is running"}
                    else if(op.str("action")=="restart"&&healthy&&now-op.long("at")>15000){status="healthy";detail="Resource is healthy after the request. Coolify exposes no service job result."}
                }
                if(now-op.long("at")>900000&&status=="running"){status="unconfirmed";detail="No final result after 15 minutes. Inspect Coolify before retrying."}
                db.execute("UPDATE operations SET status=?,detail=?,updated=? WHERE id=?",status,detail,now,op.str("id"))
            }catch(_:Exception){}
        }
    }
    suspend fun sample() {
        val now=System.currentTimeMillis();val resources=projects.projects(true).getValue("resources").jsonArray.map{it.jsonObject}
        for(r in resources){val uuid=r.str("uuid");val ok=r.str("status").startsWith("running")&&!r.str("status").contains("unhealthy")
            db.execute("INSERT OR REPLACE INTO health_samples VALUES(?,?,?,?)",uuid,now,if(ok)1 else 0,r.str("status"))
            if(ok)db.execute("UPDATE incidents SET resolved=? WHERE uuid=? AND resolved=0",now,uuid)
            else {
                val latest=db.rows("SELECT ok FROM health_samples WHERE uuid=? ORDER BY at DESC LIMIT 3",uuid)
                if(latest.size==3&&latest.all{it.long("ok")==0L}&&db.rows("SELECT id FROM incidents WHERE uuid=? AND resolved=0",uuid).isEmpty())
                    db.execute("INSERT INTO incidents(uuid,at,detail) VALUES(?,?,?)",uuid,now,"${r.str("name")}: ${r.str("status")}")
            }
        }
        val capacity=db.rows("SELECT * FROM host_metrics WHERE at>? ORDER BY at DESC LIMIT 3",now-600000)
        if(capacity.size==3)for((key,threshold) in listOf("cpu" to 95.0,"memory" to 90.0,"disk" to 90.0)){
            val uuid="host:$key";val values=capacity.map{it[key]!!.jsonPrimitive.double}
            if(values.first()<threshold-5)db.execute("UPDATE incidents SET resolved=? WHERE uuid=? AND resolved=0",now,uuid)
            else if(values.all{it>=threshold}&&db.rows("SELECT id FROM incidents WHERE uuid=? AND resolved=0",uuid).isEmpty())db.execute("INSERT INTO incidents(uuid,at,detail) VALUES(?,?,?)",uuid,now,"Host $key usage stayed above $threshold% for three samples")
        }
        if(db.setting("monitor_alerts")!="off")for(incident in db.rows("SELECT * FROM incidents WHERE resolved=0 AND notified=0"))try {
            if(db.rows("SELECT id FROM incidents WHERE uuid=? AND notified>?",incident.str("uuid"),now-1800000).isNotEmpty())continue
            val detail = "Smashy Control: ${incident.str("detail")}"
            notifier.send(if (monitoringUrl.isBlank()) detail else "$detail. Open $monitoringUrl")
            db.execute("UPDATE incidents SET notified=? WHERE id=?",now,incident.long("id"))
        }catch(_:Exception){}
        val cutoff=now-7*86400000L
        db.execute("DELETE FROM health_samples WHERE at<?",cutoff);db.execute("DELETE FROM host_metrics WHERE at<?",cutoff);db.execute("DELETE FROM observed_errors WHERE at<?",cutoff)
        if(now-(db.setting("last_error_scan")?.toLongOrNull()?:0)>900000){
            for(r in resources.filter{it.str("status").startsWith("running")})try {
                projects.logs(r.str("uuid"),"").lineSequence().filter{Regex("(?i)\\b(error|exception|fatal)\\b").containsMatchIn(it)}.forEach{line->db.execute("INSERT OR IGNORE INTO observed_errors VALUES(?,?,?)",digest(r.str("uuid")+line),r.str("uuid"),now)}
            }catch(_:Exception){}
            db.setting("last_error_scan",now.toString())
        }
    }
    fun hostMetric(value:JsonObject){val numbers=listOf("cpu","memory","disk").map{(value[it] as? JsonPrimitive)?.doubleOrNull?:throw IllegalArgumentException("Invalid metric")};require(numbers.all{it.isFinite()&&it in 0.0..100.0});db.execute("INSERT OR REPLACE INTO host_metrics VALUES(?,?,?,?)",System.currentTimeMillis(),numbers[0],numbers[1],numbers[2])}
    fun monitoring()=obj("metrics" to db.rows("SELECT * FROM host_metrics WHERE at>? ORDER BY at",System.currentTimeMillis()-7*86400000L),"incidents" to db.rows("SELECT * FROM incidents ORDER BY at DESC LIMIT 100"),"health" to db.rows("SELECT uuid,COUNT(*) samples,SUM(ok) healthy,MAX(at) updated FROM health_samples WHERE at>? GROUP BY uuid",System.currentTimeMillis()-86400000),"errors" to db.rows("SELECT uuid,COUNT(*) count FROM observed_errors WHERE at>? GROUP BY uuid",System.currentTimeMillis()-86400000),"uptime" to insights.uptime(),"alerts" to (db.setting("monitor_alerts")!="off"),"appAlerts" to (db.setting("app_alerts")!="off"),"weeklyDigest" to (db.setting("weekly_digest")!="off"))
    /** The Monitoring switches: infra incident alerts, app alerts and the weekly digest, each on unless turned off. */
    val alertSettings=mapOf("alerts" to "monitor_alerts","appAlerts" to "app_alerts","weeklyDigest" to "weekly_digest")
}
