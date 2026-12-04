package com.tindio.offlineverifier

import android.content.Context
import android.util.Base64
import android.view.ViewTreeObserver
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONObject
import java.nio.charset.StandardCharsets
import java.security.KeyFactory
import java.security.MessageDigest
import java.security.Signature
import java.security.spec.X509EncodedKeySpec

private const val CAPABILITY = "OFFLINE_POST_REBOOT_TRUSTED_TIME_V1"
private val UUID = Regex("^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$")

internal class OfflineSecurityUnavailableException : CodedException("OFFLINE_UNLOCK_UNAVAILABLE")
private class InvalidVerifierRequestException : CodedException("INVALID_REQUEST")
private class InvalidOfflineManifestException : CodedException("OFFLINE_MANIFEST_INVALID")

// A certified hardware integration must replace this provider. Generic Android
// wall time, boot count, elapsedRealtime, network time, and ordinary Keystore
// expiry are deliberately not accepted as post-reboot trusted time or as a
// rollback-resistant attempt counter.
private object CertifiedOfflineSecurityProvider : OfflineSecurityProvider {
  override fun trustedTimeAvailable() = false
  override fun rollbackResistantCounterAvailable() = false
  override fun proof(): TrustedProof? = null
}

private data class SignedManifest(
  val scope: Scope,
  val claimsJson: String,
)

class TindioOfflineVerifierModule : Module() {
  private val outage = ActiveOutageGate()
  private var outageObserver: ViewTreeObserver? = null
  private val outageFocus = ViewTreeObserver.OnWindowFocusChangeListener { focused -> if (!focused) outage.invalidate() }
  private fun requireOutageFocus() {
    val activity = appContext.currentActivity ?: throw OfflineSecurityUnavailableException()
    if (!activity.hasWindowFocus()) { outage.invalidate(); throw OfflineSecurityUnavailableException() }
    val observer = activity.window.decorView.viewTreeObserver
    if (outageObserver !== observer) {
      outage.invalidate()
      outageObserver?.takeIf { it.isAlive }?.removeOnWindowFocusChangeListener(outageFocus)
      observer.addOnWindowFocusChangeListener(outageFocus)
      outageObserver = observer
    }
  }
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private fun engine() = OfflineVerifierEngine(context, CertifiedOfflineSecurityProvider)

  private fun scope(value: Map<String, Any?>): Scope {
    fun id(name: String): String = (value[name] as? String)?.takeIf { UUID.matches(it) }
      ?: throw InvalidVerifierRequestException()
    val attestation = (value["trustedTimeAttestationId"] as? String)
      ?.takeIf { it.length in 16..512 } ?: throw InvalidVerifierRequestException()
    val minimumSequence = (value["trustedTimeMinimumSequence"] as? Number)?.toLong()
      ?.takeIf { it >= 0 } ?: throw InvalidVerifierRequestException()
    val expiresAt = (value["expiresAtSec"] as? Number)?.toLong()
      ?.takeIf { it > 0 } ?: throw InvalidVerifierRequestException()
    fun positive(name: String) = (value[name] as? Number)?.toLong()
      ?.takeIf { it > 0 } ?: throw InvalidVerifierRequestException()
    val manifestSha256 = (value["manifestSha256"] as? String)
      ?.takeIf { Regex("^[0-9a-f]{64}$").matches(it) } ?: throw InvalidVerifierRequestException()
    return Scope(id("manifestId"), id("organizationId"), id("storeId"),
      id("registerId"), id("deviceId"), id("employeeId"), id("verifierId"),
      positive("policyVersion"), positive("permissionVersion"),
      positive("revocationCheckpoint"), attestation, minimumSequence, expiresAt, manifestSha256)
  }

  private fun signedManifestScope(
    manifest: String,
    publicKeySpkiBase64: String,
    expectedKeyId: String,
    expected: Map<String, Any?>,
  ): SignedManifest {
    if (manifest.length !in 1..32_768 || expectedKeyId.length !in 1..128) {
      throw InvalidOfflineManifestException()
    }
    val parts = manifest.split('.')
    if (parts.size != 3 || parts.any { it.isEmpty() }) throw InvalidOfflineManifestException()
    fun decode(value: String): ByteArray = try {
      Base64.decode(value, Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)
    } catch (_: Exception) { throw InvalidOfflineManifestException() }
    val header = try { JSONObject(String(decode(parts[0]), StandardCharsets.UTF_8)) }
      catch (_: Exception) { throw InvalidOfflineManifestException() }
    val headerKeys = header.keys().asSequence().toSet()
    if (headerKeys != setOf("alg", "typ", "kid")
      || header.optString("alg") != "EdDSA"
      || header.optString("typ") != "tindio-pos-offline-manifest+jws"
      || header.optString("kid") != expectedKeyId) throw InvalidOfflineManifestException()
    val publicKey = try {
      val encoded = Base64.decode(publicKeySpkiBase64, Base64.DEFAULT)
      KeyFactory.getInstance("Ed25519").generatePublic(X509EncodedKeySpec(encoded))
    } catch (_: Exception) { throw InvalidOfflineManifestException() }
    val signatureValid = try {
      Signature.getInstance("Ed25519").run {
        initVerify(publicKey)
        update("${parts[0]}.${parts[1]}".toByteArray(StandardCharsets.US_ASCII))
        verify(decode(parts[2]))
      }
    } catch (_: Exception) { false }
    if (!signatureValid) throw InvalidOfflineManifestException()
    val claims = try { JSONObject(String(decode(parts[1]), StandardCharsets.UTF_8)) }
      catch (_: Exception) { throw InvalidOfflineManifestException() }
    val claimKeys = claims.keys().asSequence().toSet()
    val requiredKeys = setOf("version", "manifestId", "organizationId", "storeId",
      "registerId", "deviceId", "operatorKind", "employeeId", "displayName",
      "policyId", "policyVersion", "permissionVersion", "permissionCodes",
      "verifierId", "issuedAtSec", "expiresAtSec", "revocationCheckpoint",
      "trustedTimeCapability", "trustedTimeAttestationId",
      "trustedTimeMinimumSequence", "operations")
    if (claimKeys != requiredKeys) throw InvalidOfflineManifestException()
    fun string(name: String, minimum: Int = 1, maximum: Int = 512): String =
      (claims.opt(name) as? String)?.takeIf { it.length in minimum..maximum }
        ?: throw InvalidOfflineManifestException()
    fun id(name: String): String = string(name).takeIf { UUID.matches(it) }
      ?: throw InvalidOfflineManifestException()
    fun number(name: String): Long {
      val raw = claims.opt(name) as? Number ?: throw InvalidOfflineManifestException()
      val value = raw.toLong()
      if (value < 0 || raw.toDouble() != value.toDouble()) throw InvalidOfflineManifestException()
      return value
    }
    fun expectedId(name: String): String = (expected[name] as? String)
      ?.takeIf { UUID.matches(it) } ?: throw InvalidVerifierRequestException()
    val manifestId = id("manifestId")
    val organizationId = id("organizationId")
    val storeId = id("storeId")
    val registerId = id("registerId")
    val deviceId = id("deviceId")
    val employeeId = id("employeeId")
    val verifierId = id("verifierId")
    if (organizationId != expectedId("organizationId") || storeId != expectedId("storeId")
      || registerId != expectedId("registerId") || deviceId != expectedId("deviceId")
      || employeeId != expectedId("employeeId") || verifierId != expectedId("verifierId")) {
      throw InvalidOfflineManifestException()
    }
    val version = number("version")
    val issuedAt = number("issuedAtSec")
    val expiresAt = number("expiresAtSec")
    val policyVersion = number("policyVersion").takeIf { it > 0 }
      ?: throw InvalidOfflineManifestException()
    val permissionVersion = number("permissionVersion").takeIf { it > 0 }
      ?: throw InvalidOfflineManifestException()
    val revocationCheckpoint = number("revocationCheckpoint").takeIf { it > 0 }
      ?: throw InvalidOfflineManifestException()
    id("policyId")
    string("displayName", 1, 160)
    if (version != 1L || string("operatorKind") != "INDIVIDUAL_OPERATOR"
      || string("trustedTimeCapability") != CAPABILITY
      || expiresAt <= issuedAt || expiresAt - issuedAt > 8 * 60 * 60) {
      throw InvalidOfflineManifestException()
    }
    val permissionCodes = claims.optJSONArray("permissionCodes")
      ?: throw InvalidOfflineManifestException()
    if (permissionCodes.length() > 128) throw InvalidOfflineManifestException()
    repeat(permissionCodes.length()) {
      val code = permissionCodes.opt(it) as? String
      if (code.isNullOrEmpty() || code.length > 120) throw InvalidOfflineManifestException()
    }
    val operations = claims.optJSONArray("operations") ?: throw InvalidOfflineManifestException()
    if (operations.length() !in 1..3) throw InvalidOfflineManifestException()
    val allowedOperations = setOf("CATALOG_READ", "RECEIPT_READ", "CASH_SALE_CREATE")
    repeat(operations.length()) {
      if ((operations.opt(it) as? String) !in allowedOperations) throw InvalidOfflineManifestException()
    }
    val attestation = string("trustedTimeAttestationId", 16, 512)
    val minimumSequence = number("trustedTimeMinimumSequence")
    val digest = MessageDigest.getInstance("SHA-256")
      .digest(manifest.toByteArray(StandardCharsets.US_ASCII))
      .joinToString("") { "%02x".format(it) }
    return SignedManifest(
      Scope(manifestId, organizationId, storeId, registerId, deviceId,
        employeeId, verifierId, policyVersion, permissionVersion,
        revocationCheckpoint, attestation, minimumSequence, expiresAt, digest),
      claims.toString(),
    )
  }

  private fun scopeMap(value: Scope) = mapOf(
    "manifestId" to value.manifestId, "organizationId" to value.organizationId,
    "storeId" to value.storeId, "registerId" to value.registerId,
    "deviceId" to value.deviceId, "employeeId" to value.employeeId,
    "verifierId" to value.verifierId,
    "policyVersion" to value.policyVersion,
    "permissionVersion" to value.permissionVersion,
    "revocationCheckpoint" to value.revocationCheckpoint,
    "trustedTimeAttestationId" to value.attestationId,
    "trustedTimeMinimumSequence" to value.minimumSequence,
    "expiresAtSec" to value.expiresAtSec, "manifestSha256" to value.manifestSha256,
  )

  private fun requirePin(pin: String) {
    if (!Regex("^[0-9]{6,12}$").matches(pin)) throw InvalidVerifierRequestException()
  }

  override fun definition() = ModuleDefinition {
    Name("TindioOfflineVerifier")

    OnActivityEntersBackground { outage.invalidate() }
    OnActivityDestroys { outage.invalidate() }
    OnDestroy {
      outage.invalidate()
      outageObserver?.takeIf { it.isAlive }?.removeOnWindowFocusChangeListener(outageFocus)
      outageObserver = null
    }
    AsyncFunction("beginOutageRequestAsync") {
      requireOutageFocus(); outage.begin()
    }.runOnQueue(Queues.MAIN)
    AsyncFunction("installOutagePermitAsync") { token: String, key: String, keyId: String, workspace: String ->
      requireOutageFocus(); outage.install(token, key, keyId, workspace)
    }.runOnQueue(Queues.MAIN)
    AsyncFunction("readOutageAcceptanceAsync") { permitId: String ->
      requireOutageFocus(); outage.acceptance(permitId)
    }.runOnQueue(Queues.MAIN)
    Function("invalidateOutagePermit") { outage.invalidate() }

    AsyncFunction("getSecurityCapabilitiesAsync") {
      val verifierEngine = engine()
      val keystore = verifierEngine.keyAvailable()
      val hardware = keystore && verifierEngine.hardwareBacked()
      val time = CertifiedOfflineSecurityProvider.trustedTimeAvailable()
      val counter = CertifiedOfflineSecurityProvider.rollbackResistantCounterAvailable()
      mapOf(
        "androidKeystoreAvailable" to keystore,
        "hardwareBackedKeyAvailable" to hardware,
        "trustedTimeAvailable" to time,
        "rollbackResistantCounterAvailable" to counter,
        "offlineUnlockAvailable" to (hardware && time && counter),
        "capability" to CAPABILITY,
        "reason" to if (hardware && time && counter) null else "CERTIFIED_PROVIDER_UNAVAILABLE",
      )
    }

    AsyncFunction("prepareVerifierAsync") { rawScope: Map<String, Any?>, pin: String ->
      val checkedScope = scope(rawScope)
      requirePin(pin)
      engine().prepare(checkedScope, pin)
    }

    AsyncFunction("prepareSignedManifestVerifierAsync") {
        manifest: String, publicKeySpkiBase64: String, expectedKeyId: String,
        expected: Map<String, Any?>, pin: String ->
      requirePin(pin)
      val signed = signedManifestScope(
        manifest, publicKeySpkiBase64, expectedKeyId, expected,
      )
      val checkedScope = signed.scope
      engine().prepare(checkedScope, pin)
      scopeMap(checkedScope)
    }

    AsyncFunction("verifyPinAsync") { rawScope: Map<String, Any?>, pin: String ->
      val checkedScope = scope(rawScope)
      requirePin(pin)
      engine().verify(checkedScope, pin)
    }

    AsyncFunction("consumeTrustedTimeProofAsync") { rawScope: Map<String, Any?> ->
      val proof = engine().consumeTrustedProof(scope(rawScope))
      mapOf(
        "attestationId" to proof.attestationId,
        "trustedTimeSec" to proof.currentTimeSec,
        "trustedSequence" to proof.sequence,
      )
    }

    AsyncFunction("verifySignedManifestPinAsync") {
        manifest: String, publicKeySpkiBase64: String, expectedKeyId: String,
        expected: Map<String, Any?>, pin: String ->
      requirePin(pin)
      val signed = signedManifestScope(
        manifest, publicKeySpkiBase64, expectedKeyId, expected,
      )
      val result = engine().verify(signed.scope, pin)
      if (result["ok"] == true) result + mapOf("claimsJson" to signed.claimsJson)
      else result + mapOf("claimsJson" to null)
    }

    AsyncFunction("deleteVerifierAsync") { verifierId: String ->
      if (!UUID.matches(verifierId)) throw InvalidVerifierRequestException()
      engine().delete(verifierId)
    }
  }
}
