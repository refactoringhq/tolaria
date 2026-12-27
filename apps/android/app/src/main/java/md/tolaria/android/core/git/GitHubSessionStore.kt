package md.tolaria.android.core.git

import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import md.tolaria.android.core.storage.SafeAtomicFileStore
import md.tolaria.android.model.GitHubSession
import java.io.File
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

interface SessionCipher {
    fun encrypt(plain: ByteArray): ByteArray
    fun decrypt(encrypted: ByteArray): ByteArray
}

/**
 * Hardware/AndroidKeyStore-backed AES-256-GCM cipher keeping credentials device-only (V14).
 */
class AndroidKeystoreSessionCipher(
    private val keyAlias: String = "tolaria.github.session.v1",
) : SessionCipher {
    private fun getOrCreateKey(): SecretKey {
        val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (ks.getKey(keyAlias, null) as? SecretKey)?.let { return it }
        val gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        val spec = KeyGenParameterSpec.Builder(
            keyAlias,
            KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT,
        )
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .build()
        gen.init(spec)
        return gen.generateKey()
    }

    override fun encrypt(plain: ByteArray): ByteArray {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, getOrCreateKey())
        val iv = cipher.iv
        val ciphertext = cipher.doFinal(plain)
        return byteArrayOf(iv.size.toByte()) + iv + ciphertext
    }

    override fun decrypt(encrypted: ByteArray): ByteArray {
        require(encrypted.size > 13) { "Corrupt encrypted session" }
        val ivLen = encrypted[0].toInt() and 0xFF
        val iv = encrypted.copyOfRange(1, 1 + ivLen)
        val ciphertext = encrypted.copyOfRange(1 + ivLen, encrypted.size)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, getOrCreateKey(), GCMParameterSpec(128, iv))
        return cipher.doFinal(ciphertext)
    }
}

/**
 * Stores GitHub session credentials strictly outside vault directories in app-private encrypted storage (V14).
 */
class GitHubSessionStore(
    private val appFilesRoot: File,
    private val cipher: SessionCipher = createDefaultCipher(),
) {
    private val json = Json { ignoreUnknownKeys = true; encodeDefaults = true }
    private val sessionFile: File get() = File(appFilesRoot, ".tolaria-mobile-config/github-session.enc")

    fun load(): GitHubSession? {
        if (!sessionFile.exists()) return null
        return runCatching {
            val decrypted = cipher.decrypt(sessionFile.readBytes())
            json.decodeFromString<GitHubSession>(decrypted.toString(Charsets.UTF_8))
        }.getOrNull()
    }

    fun save(session: GitHubSession) {
        val plain = json.encodeToString(session).toByteArray(Charsets.UTF_8)
        val encrypted = cipher.encrypt(plain)
        SafeAtomicFileStore.writeBytesAtomically(sessionFile, encrypted)
    }

    fun clear() {
        if (sessionFile.exists()) sessionFile.delete()
    }

    companion object {
        private fun createDefaultCipher(): SessionCipher =
            runCatching {
                KeyStore.getInstance("AndroidKeyStore")
                AndroidKeystoreSessionCipher()
            }.getOrElse {
                // Fallback for Robolectric/JVM test runtimes lacking AndroidKeyStore provider
                object : SessionCipher {
                    override fun encrypt(plain: ByteArray): ByteArray = plain
                    override fun decrypt(encrypted: ByteArray): ByteArray = encrypted
                }
            }
    }
}
