package com.tindio.offlineverifier

import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

private const val TEST_ALIAS = "tindio.offline.verifier.instrumentation.v1"
private const val TEST_PREFIX = "tindio-offline-verifier-instrumentation"

private class MutableTestProvider(
  var timeSec: Long,
  var sequence: Long,
) : OfflineSecurityProvider {
  override fun trustedTimeAvailable() = true
  override fun rollbackResistantCounterAvailable() = true
  override fun proof() = TrustedProof("instrumentation-attestation", timeSec, sequence)
  fun advance(seconds: Long = 1) { timeSec += seconds; sequence += 1 }
}

@RunWith(AndroidJUnit4::class)
class OfflineVerifierEngineInstrumentedTest {
  private val context = ApplicationProvider.getApplicationContext<android.content.Context>()
  private val scope = Scope(
    "10000000-0000-4000-8000-000000000001",
    "10000000-0000-4000-8000-000000000002",
    "10000000-0000-4000-8000-000000000003",
    "10000000-0000-4000-8000-000000000004",
    "10000000-0000-4000-8000-000000000005",
    "10000000-0000-4000-8000-000000000006",
    "10000000-0000-4000-8000-000000000007",
    4, 9, 12,
    "instrumentation-attestation", 10, 2_000,
    "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  )

  private fun engine(provider: MutableTestProvider) = OfflineVerifierEngine(
    context, provider, TEST_ALIAS, TEST_PREFIX,
  )

  @Test
  fun phase1_prepareAndConsumeThreeAttempts() {
    val provider = MutableTestProvider(1_000, 10)
    val verifier = engine(provider)
    verifier.delete(scope.verifierId)
    verifier.deleteKeyForTests()
    assertTrue("The test station must provide a hardware-backed Android Keystore key",
      verifier.hardwareBacked())
    verifier.prepare(scope, "123456")
    repeat(3) { index ->
      provider.advance()
      val reconstructed = engine(provider)
      val result = reconstructed.verify(scope, "999999")
      assertEquals(false, result["ok"])
      assertEquals(index + 1, result["failedAttempts"])
    }
  }

  @Test
  fun phase2_processRestartRetainsAttemptsAndLockout() {
    val provider = MutableTestProvider(1_020, 20)
    val reconstructed = engine(provider)
    val fourth = reconstructed.verify(scope, "999999")
    assertEquals(4, fourth["failedAttempts"])
    provider.advance()
    val fifth = engine(provider).verify(scope, "999999")
    assertEquals(false, fifth["ok"])
    assertEquals("PIN_LOCKED", fifth["reason"])
    assertEquals(5, fifth["failedAttempts"])
    provider.advance()
    val stillLocked = engine(provider).verify(scope, "123456")
    assertEquals("PIN_LOCKED", stillLocked["reason"])
  }

  @Test
  fun phase3_scopeTimeSequenceAndExpiryFailClosed() {
    val provider = MutableTestProvider(1_400, 40)
    val reconstructed = engine(provider)
    val unlocked = reconstructed.verify(scope, "123456")
    assertEquals(true, unlocked["ok"])

    provider.advance()
    val substituted = scope.copy(manifestSha256 =
      "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb")
    assertThrows(Exception::class.java) { engine(provider).verify(substituted, "123456") }

    provider.timeSec = 1_399
    provider.sequence = 42
    assertThrows(OfflineSecurityUnavailableException::class.java) {
      engine(provider).verify(scope, "123456")
    }

    provider.timeSec = 1_401
    provider.sequence = 40
    assertThrows(OfflineSecurityUnavailableException::class.java) {
      engine(provider).verify(scope, "123456")
    }

    provider.timeSec = scope.expiresAtSec
    provider.sequence = 50
    assertThrows(OfflineSecurityUnavailableException::class.java) {
      engine(provider).verify(scope, "123456")
    }
    reconstructed.delete(scope.verifierId)
    reconstructed.deleteKeyForTests()
  }
}
