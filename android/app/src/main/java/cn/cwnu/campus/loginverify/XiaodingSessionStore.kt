package cn.cwnu.campus.loginverify

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.AtomicFile
import org.json.JSONObject
import java.io.File
import java.io.FileNotFoundException
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/** Independent from the school's credentials. Passwords and SMS codes never enter this store. */
internal class XiaodingSessionStore(context: Context, scope: String = "xiaoding-session") {
    init { require(scope in setOf("xiaoding-session", "xiaoding-water-journal")) }
    private val file = AtomicFile(File(context.noBackupFilesDir, "$scope.v1"))
    private val alias = "${context.packageName}.$scope.v1"
    private fun key(create: Boolean): SecretKey {
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (store.getKey(alias, null) as? SecretKey)?.let { return it }
        check(create) { "校钉本机密钥不可用" }
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").apply {
            init(KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setKeySize(256).setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build())
        }.generateKey()
    }
    @Synchronized fun save(identity: XiaodingIdentity) = saveText(identity.toJson().toString())
    @Synchronized fun load(): XiaodingIdentity? = loadText()?.let { XiaodingIdentity.fromJson(JSONObject(it)) }
    @Synchronized fun saveText(text: String) {
        val plain = text.toByteArray(Charsets.UTF_8)
        require(plain.size in 2..262144)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding").apply {
            init(Cipher.ENCRYPT_MODE, key(true)); updateAAD(alias.toByteArray(Charsets.UTF_8))
        }
        val encrypted = try { cipher.doFinal(plain) } finally { plain.fill(0) }
        check(cipher.iv.size == 12)
        val out = file.startWrite()
        try { out.write(byteArrayOf(1)); out.write(cipher.iv); out.write(encrypted); file.finishWrite(out) }
        catch (failure: Exception) { file.failWrite(out); throw failure }
    }
    @Synchronized fun loadText(): String? {
        val input = try { file.openRead() } catch (_: FileNotFoundException) { return null }
        val bytes = input.use { it.readBytes() }
        check(bytes.size in 31..262173 && bytes[0] == 1.toByte()) { "校钉本机记录损坏，请保留待处理用水记录并重新登录" }
        val cipher = Cipher.getInstance("AES/GCM/NoPadding").apply {
            init(Cipher.DECRYPT_MODE, key(false), GCMParameterSpec(128, bytes.copyOfRange(1, 13)))
            updateAAD(alias.toByteArray(Charsets.UTF_8))
        }
        val plain = cipher.doFinal(bytes, 13, bytes.size - 13)
        return try { plain.toString(Charsets.UTF_8) } finally { plain.fill(0) }
    }
    @Synchronized fun clear() {
        file.delete()
        KeyStore.getInstance("AndroidKeyStore").apply { load(null); if (containsAlias(alias)) deleteEntry(alias) }
    }
}
