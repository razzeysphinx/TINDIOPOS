package com.tindio.offlineverifier

import android.content.Context
import android.os.Build
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyInfo
import android.security.keystore.KeyProperties
import android.util.AtomicFile
import android.util.Base64
import org.json.JSONObject
import java.io.File
import java.nio.charset.StandardCharsets
import java.security.KeyStore
import java.security.MessageDigest
import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.PBEKeySpec

private const val PBKDF2_ITERATIONS = 210_000
private const val DERIVED_BYTES = 32
private const val MAX_FAILED_ATTEMPTS = 5
private const val BASE_LOCKOUT_SECONDS = 300L

internal data class TrustedProof(
  val attestationId: String,
  val currentTimeSec: Long,
  val sequence: Long,
)

internal interface OfflineSecurityProvider {
  fun trustedTimeAvailable(): Boolean
  fun rollbackResistantCounterAvailable(): Boolean
  fun proof(): TrustedProof?
}

internal data class Scope(
  val manifestId: String,
  val organizationId: String,
  val storeId: String,
  val registerId: String,
  val deviceId: String,
  val employeeId: String,
  val verifierId: String,
  val policyVersion: Long,
  val permissionVersion: Long,
  val revocationCheckpoint: Long,
  val attestationId: String,
  val minimumSequence: Long,
  val expiresAtSec: Long,
  val manifestSha256: String,
) {
  fun aad(): ByteArray = listOf(manifestId, organizationId, storeId, registerId,
    deviceId, employeeId, verifierId, policyVersion.toString(),
    permissionVersion.toString(), revocationCheckpoint.toString(), attestationId, minimumSequence.toString(),
    expiresAtSec.toString(), manifestSha256).joinToString("|")
    .toByteArray(StandardCharsets.UTF_8)
}

private data class VerifierState(
  val salt: ByteArray,
  val verifier: ByteArray,
  val failedAttempts: Int,
  val lockoutCount: Int,
  val lockedUntilSec: Long,
  val lastTrustedTimeSec: Long,
  val lastTrustedSequence: Long,
) {
  fun toBytes(): ByteArray = JSONObject()
    .put("version", 2)
    .put("salt", Base64.encodeToString(salt, Base64.NO_WRAP))
    .put("verifier", Base64.encodeToString(verifier, Base64.NO_WRAP))
    .put("failedAttempts", failedAttempts)
    .put("lockoutCount", lockoutCount)
    .put("lockedUntilSec", lockedUntilSec)
    .put("lastTrustedTimeSec", lastTrustedTimeSec)
    .put("lastTrustedSequence", lastTrustedSequence)
    .toString().toByteArray(StandardCharsets.UTF_8)

  companion object {
    fun fromBytes(bytes: ByteArray): VerifierState {
      val value = JSONObject(String(bytes, StandardCharsets.UTF_8))
      if (value.getInt("version") != 2) throw OfflineSecurityUnavailableException()
      return VerifierState(
        Base64.decode(value.getString("salt"), Base64.NO_WRAP),
        Base64.decode(value.getString("verifier"), Base64.NO_WRAP),
        value.getInt("failedAttempts"), value.getInt("lockoutCount"),
        value.getLong("lockedUntilSec"), value.getLong("lastTrustedTimeSec"),
        value.getLong("lastTrustedSequence"),
      )
    }
  }
}

internal class OfflineVerifierEngine(
  private val context: Context,
  private val provider: OfflineSecurityProvider,
  private val keyAlias: String = "tindio.offline.verifier.v1",
  private val filePrefix: String = "tindio-offline-verifier",
) {
  private fun keyStore(): KeyStore = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }

  private fun key(): SecretKey {
    val store = keyStore()
    (store.getKey(keyAlias, null) as? SecretKey)?.let { return it }
    val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
    generator.init(KeyGenParameterSpec.Builder(keyAlias,
      KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
      .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
      .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
      .setRandomizedEncryptionRequired(true)
      .setKeySize(256)
      .build())
    return generator.generateKey()
  }

  fun keyAvailable(): Boolean = try { key(); true } catch (_: Exception) { false }

  fun hardwareBacked(): Boolean = try {
    val secret = key()
    val factory = SecretKeyFactory.getInstance(secret.algorithm, "AndroidKeyStore")
    val info = factory.getKeySpec(secret, KeyInfo::class.java) as KeyInfo
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      info.securityLevel == KeyProperties.SECURITY_LEVEL_TRUSTED_ENVIRONMENT ||
        info.securityLevel == KeyProperties.SECURITY_LEVEL_STRONGBOX
    } else @Suppress("DEPRECATION") info.isInsideSecureHardware
  } catch (_: Exception) { false }

  private fun requireCapability() {
    if (!hardwareBacked() || !provider.trustedTimeAvailable()
      || !provider.rollbackResistantCounterAvailable()) {
      throw OfflineSecurityUnavailableException()
    }
  }

  private fun requireProof(scope: Scope): TrustedProof {
    val proof = provider.proof() ?: throw OfflineSecurityUnavailableException()
    if (proof.attestationId != scope.attestationId || proof.sequence < scope.minimumSequence
      || proof.currentTimeSec >= scope.expiresAtSec) throw OfflineSecurityUnavailableException()
    return proof
  }

  private fun file(verifierId: String): AtomicFile {
    val digest = MessageDigest.getInstance("SHA-256")
      .digest(verifierId.toByteArray(StandardCharsets.UTF_8))
      .joinToString("") { "%02x".format(it) }
    return AtomicFile(File(context.noBackupFilesDir, "$filePrefix-$digest.bin"))
  }

  private fun derive(pin: String, salt: ByteArray): ByteArray {
    val spec = PBEKeySpec(pin.toCharArray(), salt, PBKDF2_ITERATIONS, DERIVED_BYTES * 8)
    return try { SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).encoded }
    finally { spec.clearPassword() }
  }

  private fun seal(scope: Scope, state: VerifierState) {
    val cipher = Cipher.getInstance("AES/GCM/NoPadding")
    cipher.init(Cipher.ENCRYPT_MODE, key())
    cipher.updateAAD(scope.aad())
    val encrypted = cipher.doFinal(state.toBytes())
    val payload = ByteArray(1 + cipher.iv.size + encrypted.size)
    payload[0] = cipher.iv.size.toByte()
    System.arraycopy(cipher.iv, 0, payload, 1, cipher.iv.size)
    System.arraycopy(encrypted, 0, payload, 1 + cipher.iv.size, encrypted.size)
    val atomic = file(scope.verifierId)
    val output = atomic.startWrite()
    try {
      output.write(payload)
      output.fd.sync()
      atomic.finishWrite(output)
    } catch (error: Exception) {
      atomic.failWrite(output)
      throw error
    }
  }

  private fun unseal(scope: Scope): VerifierState {
    val payload = file(scope.verifierId).readFully()
    if (payload.size < 14) throw OfflineSecurityUnavailableException()
    val ivLength = payload[0].toInt() and 0xff
    if (ivLength !in 12..16 || payload.size <= 1 + ivLength) throw OfflineSecurityUnavailableException()
    val cipher = Cipher.getInstance("AES/GCM/NoPadding")
    cipher.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128,
      payload.copyOfRange(1, 1 + ivLength)))
    cipher.updateAAD(scope.aad())
    return VerifierState.fromBytes(cipher.doFinal(payload.copyOfRange(1 + ivLength, payload.size)))
  }

  fun prepare(scope: Scope, pin: String) {
    requireCapability()
    val proof = requireProof(scope)
    val salt = ByteArray(32).also { SecureRandom().nextBytes(it) }
    val verifier = derive(pin, salt)
    try {
      seal(scope, VerifierState(salt, verifier, 0, 0, 0,
        proof.currentTimeSec, proof.sequence))
    } finally { verifier.fill(0) }
  }

  fun verify(scope: Scope, pin: String): Map<String, Any?> {
    requireCapability()
    val proof = requireProof(scope)
    val state = unseal(scope)
    if (proof.sequence <= state.lastTrustedSequence
      || proof.currentTimeSec < state.lastTrustedTimeSec) throw OfflineSecurityUnavailableException()
    if (state.lockedUntilSec > proof.currentTimeSec) {
      seal(scope, state.copy(lastTrustedTimeSec = proof.currentTimeSec,
        lastTrustedSequence = proof.sequence))
      return mapOf(
        "ok" to false, "reason" to "PIN_LOCKED",
        "failedAttempts" to state.failedAttempts,
        "retryAfterSeconds" to state.lockedUntilSec - proof.currentTimeSec,
        "trustedTimeSec" to proof.currentTimeSec, "trustedSequence" to proof.sequence,
      )
    }
    val nextFailures = state.failedAttempts + 1
    val locks = nextFailures >= MAX_FAILED_ATTEMPTS
    val nextLockoutCount = if (locks) minOf(state.lockoutCount + 1, 100) else state.lockoutCount
    val lockSeconds = if (locks) BASE_LOCKOUT_SECONDS *
      (1L shl minOf(state.lockoutCount, 3)) else 0L
    val consumed = state.copy(
      failedAttempts = minOf(nextFailures, MAX_FAILED_ATTEMPTS),
      lockoutCount = nextLockoutCount,
      lockedUntilSec = if (locks) proof.currentTimeSec + lockSeconds else 0,
      lastTrustedTimeSec = proof.currentTimeSec,
      lastTrustedSequence = proof.sequence,
    )
    // The consumed attempt reaches durable storage before the expensive
    // comparison. Process death can only make the next attempt stricter.
    seal(scope, consumed)
    val candidate = derive(pin, state.salt)
    val matches = try { MessageDigest.isEqual(candidate, state.verifier) }
    finally { candidate.fill(0) }
    if (matches) {
      seal(scope, consumed.copy(failedAttempts = 0, lockedUntilSec = 0))
      return mapOf(
        "ok" to true, "reason" to null, "failedAttempts" to 0,
        "retryAfterSeconds" to 0, "trustedTimeSec" to proof.currentTimeSec,
        "trustedSequence" to proof.sequence,
      )
    }
    return mapOf(
      "ok" to false, "reason" to if (locks) "PIN_LOCKED" else "PIN_INVALID",
      "failedAttempts" to consumed.failedAttempts, "retryAfterSeconds" to lockSeconds,
      "trustedTimeSec" to proof.currentTimeSec, "trustedSequence" to proof.sequence,
    )
  }

  fun consumeTrustedProof(scope: Scope): TrustedProof {
    requireCapability()
    val proof = requireProof(scope)
    val state = unseal(scope)
    if (proof.sequence <= state.lastTrustedSequence
      || proof.currentTimeSec < state.lastTrustedTimeSec) throw OfflineSecurityUnavailableException()
    seal(scope, state.copy(lastTrustedTimeSec = proof.currentTimeSec,
      lastTrustedSequence = proof.sequence))
    return proof
  }

  fun delete(verifierId: String) { file(verifierId).delete() }

  fun deleteKeyForTests() { keyStore().deleteEntry(keyAlias) }
}
