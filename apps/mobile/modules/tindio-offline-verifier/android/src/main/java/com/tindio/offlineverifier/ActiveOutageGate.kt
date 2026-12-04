package com.tindio.offlineverifier

import android.os.SystemClock
import android.util.Base64
import com.google.crypto.tink.subtle.Ed25519Verify
import org.json.JSONObject
import java.nio.charset.StandardCharsets
import java.security.MessageDigest
import java.security.SecureRandom

// Memory only. This deliberately makes no certified post-reboot/time claim.
internal class ActiveOutageGate {
  private var nonce: String? = null
  private var started: Long = 0
  private var installed: JSONObject? = null
  private var signedPermit: String? = null

  @Synchronized fun invalidate() { nonce = null; installed = null; signedPermit = null; started = 0 }

  @Synchronized fun begin(): String {
    if (nonce == null) {
      nonce = ByteArray(32).also { SecureRandom().nextBytes(it) }.joinToString("") { "%02x".format(it) }
      started = SystemClock.elapsedRealtime()
    }
    return nonce!!
  }

  @Synchronized fun install(token: String, key: String, keyId: String, workspace: String): String {
    check(nonce != null && token.length in 1..32768 && keyId.length in 1..128)
    if (signedPermit != null) check(signedPermit == token)
    val parts = token.split('.')
    check(parts.size == 3 && parts.all { Regex("^[A-Za-z0-9_-]+$").matches(it) })
    fun decode(s: String) = Base64.decode(s, Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)
    val header = JSONObject(String(decode(parts[0]), StandardCharsets.UTF_8))
    check(header.keys().asSequence().toSet() == setOf("alg", "typ", "kid"))
    check(header.getString("alg") == "EdDSA" && header.getString("typ") == "tindio-pos-outage-permit+jws" && header.getString("kid") == keyId)
    val spki = Base64.decode(key, Base64.DEFAULT)
    // RFC8410 SubjectPublicKeyInfo, Ed25519 OID1.3.101.112, no parameters.
    val prefix = byteArrayOf(0x30,0x2a,0x30,0x05,0x06,0x03,0x2b,0x65,0x70,0x03,0x21,0x00)
    check(spki.size == 44 && spki.copyOfRange(0,12).contentEquals(prefix))
    Ed25519Verify(spki.copyOfRange(12,44)).verify(decode(parts[2]), "${parts[0]}.${parts[1]}".toByteArray(StandardCharsets.US_ASCII))
    val claims = JSONObject(String(decode(parts[1]), StandardCharsets.UTF_8))
    check(claims.getInt("version") == 1 && claims.getString("mode") == "ACTIVE_PROCESS_CASH_OUTAGE")
    check(claims.getString("processNonce") == nonce)
    val issued = claims.getLong("issuedAtSec"); val expires = claims.getLong("expiresAtSec")
    check(expires > issued && expires - issued <= 900 && expires <= claims.getLong("operatorGrantExpiresAtSec"))
    check(workspace.toByteArray(StandardCharsets.UTF_8).size <= 8388608)
    val digest = MessageDigest.getInstance("SHA-256").digest(workspace.toByteArray(StandardCharsets.UTF_8)).joinToString("") { "%02x".format(it) }
    check(digest == claims.getString("workspaceSha256"))
    // Keep the FIRST request anchor on retry. Resetting it would renew an old permit.
    val elapsed = SystemClock.elapsedRealtime() - started + 1000
    check(elapsed >= 1000 && elapsed < (expires - issued) * 1000)
    installed = claims; signedPermit = token
    return claims.toString()
  }

  @Synchronized fun acceptance(permitId: String): Map<String, Any> {
    val claims = checkNotNull(installed)
    check(claims.getString("permitId") == permitId && claims.getString("processNonce") == nonce)
    // Includes response delay, deep sleep and one second of server timestamp rounding.
    val elapsed = SystemClock.elapsedRealtime() - started + 1000
    check(elapsed >= 1000 && elapsed < (claims.getLong("expiresAtSec") - claims.getLong("issuedAtSec")) * 1000)
    return mapOf("permitId" to permitId, "processNonce" to nonce!!, "elapsedMs" to elapsed, "claimsJson" to claims.toString())
  }
}
