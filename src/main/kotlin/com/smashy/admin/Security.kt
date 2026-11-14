package com.smashy.admin

import java.nio.ByteBuffer
import java.nio.file.*
import java.nio.file.attribute.PosixFilePermissions
import java.security.SecureRandom
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.Mac
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

class Vault(val key: ByteArray) {
    init {require(key.size==32)}
    fun seal(bytes: ByteArray): ByteArray {
        val nonce=ByteArray(12).also {SecureRandom().nextBytes(it)}
        val c=Cipher.getInstance("AES/GCM/NoPadding");c.init(Cipher.ENCRYPT_MODE,SecretKeySpec(key,"AES"),GCMParameterSpec(128,nonce))
        return "SCV1".toByteArray()+nonce+c.doFinal(bytes)
    }
    fun open(bytes: ByteArray): ByteArray {
        require(bytes.size>=32 && bytes.copyOfRange(0,4).decodeToString()=="SCV1") {"Invalid encrypted backup"}
        val c=Cipher.getInstance("AES/GCM/NoPadding");c.init(Cipher.DECRYPT_MODE,SecretKeySpec(key,"AES"),GCMParameterSpec(128,bytes.copyOfRange(4,16)))
        return c.doFinal(bytes.copyOfRange(16,bytes.size))
    }
    /** Bounded-memory authenticated backup framing, including a mandatory end record. */
    fun encryptFile(source:Path,target:Path) {
        val header="SCF1".toByteArray()+ByteArray(16).also{SecureRandom().nextBytes(it)}
        java.io.DataOutputStream(Files.newOutputStream(target,StandardOpenOption.CREATE_NEW)).use {out ->
            out.write(header)
            Files.newInputStream(source).use {input ->
                var index=0L;val buffer=ByteArray(1024*1024)
                while(true){val n=input.readNBytes(buffer,0,buffer.size);val nonce=ByteArray(12).also{SecureRandom().nextBytes(it)}
                    val cipher=Cipher.getInstance("AES/GCM/NoPadding");cipher.init(Cipher.ENCRYPT_MODE,SecretKeySpec(key,"AES"),GCMParameterSpec(128,nonce));cipher.updateAAD(header+ByteBuffer.allocate(8).putLong(index++).array())
                    val encrypted=cipher.doFinal(buffer,0,n);out.writeInt(encrypted.size);out.write(nonce);out.write(encrypted)
                    if(n==0)break
                }
            }
        }
    }
    fun decryptFile(source:Path,target:Path) {
        java.io.DataInputStream(Files.newInputStream(source)).use {input ->
            val header=input.readNBytes(20);require(header.size==20&&header.copyOfRange(0,4).decodeToString()=="SCF1"){"Invalid backup format"}
            Files.newOutputStream(target,StandardOpenOption.CREATE_NEW).use {out ->
                var index=0L
                while(true){val size=input.readInt();require(size in 16..(1024*1024+16)){"Invalid backup frame"}
                    val nonce=input.readNBytes(12);val data=input.readNBytes(size);require(nonce.size==12&&data.size==size){"Truncated backup"}
                    val cipher=Cipher.getInstance("AES/GCM/NoPadding");cipher.init(Cipher.DECRYPT_MODE,SecretKeySpec(key,"AES"),GCMParameterSpec(128,nonce));cipher.updateAAD(header+ByteBuffer.allocate(8).putLong(index++).array())
                    val plain=cipher.doFinal(data)
                    if(plain.isEmpty()){require(input.read()==-1){"Trailing backup data"};break};out.write(plain)
                }
            }
        }
    }
    fun encrypt(text: String)=Base64.getEncoder().encodeToString(seal(text.toByteArray()))
    fun decrypt(text: String)=open(Base64.getDecoder().decode(text)).decodeToString()
    companion object {
        fun load(path: Path): Vault {
            Files.createDirectories(path.toAbsolutePath().parent)
            if(!Files.exists(path)) {
                val temp=Files.createTempFile(path.toAbsolutePath().parent,".vault-",".key",PosixFilePermissions.asFileAttribute(PosixFilePermissions.fromString("rw-------")))
                try {
                    Files.write(temp,ByteArray(32).also{SecureRandom().nextBytes(it)})
                    // Publishing a fully written key must never replace another process's key.
                    try {Files.createLink(path,temp)}catch(_:FileAlreadyExistsException){}
                } finally {Files.deleteIfExists(temp)}
            }
            Files.setPosixFilePermissions(path,PosixFilePermissions.fromString("rw-------"))
            return Vault(Files.readAllBytes(path))
        }
    }
}
object Totp {
    private const val alphabet="ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"
    fun secret(): String = encode(ByteArray(20).also{SecureRandom().nextBytes(it)})
    fun encode(bytes: ByteArray): String {
        var bits=0;var value=0;val out=StringBuilder()
        for(b in bytes){value=(value shl 8) or (b.toInt() and 255);bits+=8;while(bits>=5){out.append(alphabet[(value shr (bits-5)) and 31]);bits-=5}}
        if(bits>0)out.append(alphabet[(value shl (5-bits)) and 31]);return out.toString()
    }
    private fun decode(text:String):ByteArray {
        var bits=0;var value=0;val out=java.io.ByteArrayOutputStream()
        for(c in text){val n=alphabet.indexOf(c);require(n>=0);value=(value shl 5) or n;bits+=5;if(bits>=8){out.write((value shr (bits-8)) and 255);bits-=8}}
        return out.toByteArray()
    }
    fun code(secret:String,step:Long,digits:Int=6):String {
        val mac=Mac.getInstance("HmacSHA1");mac.init(SecretKeySpec(decode(secret),"HmacSHA1"))
        val data=mac.doFinal(ByteBuffer.allocate(8).putLong(step).array());val o=data.last().toInt() and 15
        val n=ByteBuffer.wrap(data,o,4).int and 0x7fffffff
        val modulo=if(digits==8)100000000 else 1000000
        return (n%modulo).toString().padStart(digits,'0')
    }
    fun match(secret:String,code:String,now:Long=System.currentTimeMillis(),last:Long=-1):Long? {
        if(!code.matches(Regex("[0-9]{6}")))return null
        val step=now/30000
        return (step-1..step+1).firstOrNull{it>last && equal(code(secret,it),code)}
    }
}
class AccountSecurity(private val db:Store, private val vault:Vault) {
    init {db.execute("CREATE TABLE IF NOT EXISTS recovery_codes(hash TEXT PRIMARY KEY,used INTEGER NOT NULL DEFAULT 0)")}
    fun enabled()=db.setting("totp_secret")!=null
    fun status()=obj("twoFactor" to enabled(),"retryAfter" to db.loginRetryAfter(),"enrollmentExpiresAt" to (db.setting("totp_pending_expires")?.toLongOrNull()?:0),"recoveryCodes" to db.rows("SELECT COUNT(*) n FROM recovery_codes WHERE used=0").single().long("n"))
    fun requirePassword(password:String){require(db.passwordMatches(db.owner().orEmpty(),password)){"Current password is incorrect."}}
    fun begin(password:String):String = synchronized(db) {
        requirePassword(password);require(!enabled()) {"Two-factor sign-in is already enabled."}
        val secret=Totp.secret();db.atomic {db.setting("totp_pending",vault.encrypt(secret));db.setting("totp_pending_expires",(System.currentTimeMillis()+600000).toString())};secret
    }
    fun confirm(code:String):List<String> = synchronized(db) {
        require(!enabled()) {"Two-factor sign-in is already enabled. Refresh Settings."};require((db.setting("totp_pending_expires")?.toLongOrNull()?:0)>System.currentTimeMillis()){"Enrollment expired. Start again."}
        val secret=vault.decrypt(db.setting("totp_pending")?:error("Start enrollment first"))
        val step=Totp.match(secret,code)?:throw IllegalArgumentException("The authenticator code is incorrect.")
        db.atomic {db.setting("totp_secret",vault.encrypt(secret));db.setting("totp_step",step.toString());db.execute("DELETE FROM settings WHERE key LIKE 'totp_pending%'");db.execute("DELETE FROM sessions");db.execute("DELETE FROM oauth_grants");rotateCodes()}
    }
    fun verify(code:String):Boolean = synchronized(db) {
        if(!enabled())return@synchronized true
        val secret=vault.decrypt(db.setting("totp_secret")!!)
        val step=Totp.match(secret,code,last=db.setting("totp_step")?.toLongOrNull()?:-1)
        if(step!=null){db.setting("totp_step",step.toString());true}else consume(code)
    }
    private fun normalize(code:String)=code.uppercase().replace(Regex("[^A-Z0-9]"),"")
    private fun consume(code:String):Boolean {
        val n=normalize(code);if(n.length!=26)return false
        return db.execute("UPDATE recovery_codes SET used=1 WHERE hash=? AND used=0",digest(n))==1
    }
    fun rotateCodes():List<String> = synchronized(db) {
        db.execute("DELETE FROM recovery_codes")
        List(10){val code=Totp.encode(ByteArray(16).also{SecureRandom().nextBytes(it)});db.execute("INSERT INTO recovery_codes(hash) VALUES(?)",digest(code));code.chunked(5).joinToString("-")}
    }
    fun disable(password:String,code:String) = synchronized(db) {
        requirePassword(password);require(verify(code)){"Enter a fresh authenticator code or unused recovery code."}
        db.atomic {db.execute("DELETE FROM settings WHERE key LIKE 'totp_%'");db.execute("DELETE FROM sessions");db.execute("DELETE FROM oauth_grants")}
    }
    fun recover(username:String,code:String,password:String):Boolean = synchronized(db) {
        require(password.length in 14..256){"Use a password of at least 14 characters."}
        if(username!=db.owner()||!consume(code))return@synchronized false
        db.atomic {db.execute("UPDATE owner SET password=? WHERE id=1",Passwords.hash(password));db.execute("DELETE FROM sessions");db.execute("DELETE FROM oauth_grants");db.execute("DELETE FROM settings WHERE key LIKE 'totp_%'");db.execute("DELETE FROM recovery_codes");db.audit(username,"account","account-recovery","completed")};true
    }
}
