# TSO-7 offline operator access progress

Source of truth: `TINDIO_TRUSTED_STATION_OPERATOR_ACCESS_HANDOVER.md`, TSO-7 and section 15. This file records implementation status; it does not change the gate.

## Slice 1 — signed manifest boundary, 2026-11-18

- Added a strict versioned offline-manifest contract for an individual operator bound to one organization, store, register, device, policy version, permission version, local verifier ID, revocation checkpoint, and explicit offline operations.
- The manifest requires the accepted `OFFLINE_POST_REBOOT_TRUSTED_TIME_V1` capability and an exact trusted-time attestation identity and minimum sequence.
- Added asymmetric Ed25519 compact-JWS signing and verification. The verifier checks the exact key ID, station/verifier binding, trusted-time attestation, monotonic sequence, and an eight-hour maximum lifetime. It does not use the user-adjustable wall clock as its authority.
- Shared offline access remains unrepresentable in this v1 manifest. Hidden/extra authority is rejected by the strict schema. No server PIN hash, reusable server credential, plaintext PIN, or owner identity is included.
- This slice does not expose an API route, issue a production manifest, mutate Neon, or enable offline unlock on any client.

## Slice 2 — authoritative preparation, 2026-11-18

- Added append-only migration `0050_tso_offline_manifest_preparation.sql`. It creates private trusted-time capability and manifest-issuance records with RLS and no direct station-role table access.
- Added a station-role RPC that verifies the enrolled station, current online individual operator session, employee status and store assignment, enabled offline policy, minimum six-digit policy, current policy/permission versions, certified trusted-time capability, revocation checkpoint, and bounded expiry before returning signable claims.
- Shared sessions, uncertified devices, stale/locked/revoked sessions, disabled policies, short-PIN policies, and changed permissions fail closed. Re-preparation revokes the prior active manifest record instead of silently retaining parallel authority.
- Added the owned backend handler and station proxy path. The handler first verifies the short-lived online operator grant, generates the manifest ID server-side, compares every database-owned scope/version field, then signs the claims. The client cannot assert trusted-time certification or choose an employee, permission, policy, store, or register.
- Created normal Neon child branch `br-super-shape-b5eokdc7` (`tso-07-offline-manifest-20261118`) from canonical. It expires on 2026-11-21. Migrations `0020` through `0050` replayed successfully there; the workspace environment and canonical branch were not changed.
- The rollback-only `tso_7_offline_manifest_probe.sql` passed. Read-only verification found the RPC present and zero leaked capability or manifest fixture rows.

## Slice 3 — Android local verifier boundary, 2026-11-18

- Added the autolinked `tindio-offline-verifier` Expo Android module. It seals verifier state with a non-exportable Android Keystore AES-256-GCM key and binds the exact organization, store, register, device, employee, verifier, manifest, policy, and permission scope as authenticated data.
- Local PIN verification uses PBKDF2-HMAC-SHA256 with a 32-byte random salt and 210,000 iterations. Neither the plaintext PIN nor a reusable server PIN credential is persisted.
- Failed-attempt state is written atomically and flushed before comparison, so a crash or process kill cannot restore the prior attempt count. The module enforces five attempts and exponential lockout.
- The sealed state records the trusted-time attestation sequence and rejects a non-increasing sequence. The current security-provider implementation deliberately reports certified trusted time and rollback-resistant counting as unavailable, so unsupported devices fail closed.
- The TypeScript wrapper also fails closed when the native module or capability is absent. The module remains dormant and unreachable from the production unlock UI.
- Expo autolinking discovered one copy of the module. A targeted release Kotlin compilation passed in the clean TSO-06 Android build tree. The workspace-wide native graph remains separately affected by its pre-existing `react-native-worklets`/Node 24 build issue; that issue is not attributed to this module.

## Slice 4 — dormant signed-manifest preparation, 2026-11-18

- Added a mobile preparation coordinator that checks certified native capabilities before making a server request. The current unsupported device therefore fails before a manifest is issued or a PIN leaves the native preparation call.
- Added the station offline-manifest client with strict response parsing and exact verifier-ID correlation. Preparation is limited to an enrolled, bound station with a current individual-operator grant.
- Added pinned Ed25519 compact-JWS verification inside the Android module. It requires the exact `EdDSA` algorithm, manifest media type, configured key ID, exact claim set, eight-hour maximum lifetime, individual operator kind, supported operation list, and exact organization/store/register/device/employee/verifier binding.
- The sealed native verifier state is now bound to the SHA-256 digest of the complete signed manifest. Substituting either claims or a different valid manifest cannot reuse the local verifier state.
- Added encrypted local manifest persistence through platform secure storage. Replacement is ordered so the new native verifier and manifest are committed before the prior verifier is deleted; a storage failure removes the newly prepared verifier.
- The public verification key and key ID are optional build configuration. Missing or mismatched configuration fails closed. No private signing key is present in the mobile app.
- Repository search confirms the coordinator has no UI caller. This slice remains dormant and does not enable production offline unlock.

## Slice 5 — dormant offline-session authority, 2026-11-18

- Added a native signed-manifest PIN verification entry point. Every offline unlock re-verifies the pinned Ed25519 signature and exact binding before unsealing and checking the device-local PIN verifier.
- Successful native verification returns the exact verified claims plus certified trusted-time evidence. TypeScript validates those claims again before constructing an individual-only offline session; failed or malformed verification never yields authority.
- Added a pure offline cash-sale authorization boundary. It requires the signed `CASH_SALE_CREATE` operation, exact organization/store/register/device/employee scope, matching policy and permission versions, cash-only payment, a UUID idempotency key, prepared custody, an open shift owned by the operator, and a complete policy-validated inventory snapshot.
- Checkout authorization requires a fresh trusted-time sequence after unlock and checks that fresh time against the manifest, shift, and inventory expiries. A static unlock timestamp therefore cannot keep a long-running session alive past policy.
- Electronic payment, cross-station use, version drift, unresolved prior custody, closed or mismatched shifts, missing idempotency, stale inventory, expiry, and trusted-sequence rollback fail closed.
- Repository search confirms the offline unlock and cash-sale boundary still have no UI caller. Existing online checkout and transaction custody paths are unchanged.

## Slice 6 — physical persistence and rollback tests, 2026-11-18

- Extracted the production verifier persistence/attempt engine so physical instrumentation tests use the same Android Keystore, AES-256-GCM, atomic-file, PBKDF2, lockout, scope-binding, and trusted-proof code as the Expo module. Production still injects the deliberately unavailable certified-security provider; no test provider is reachable from application code.
- Upgraded sealed verifier state to record both the last trusted sequence and last trusted time. A higher sequence paired with a backward trusted time now fails closed instead of relying only on the provider contract.
- Built a disposable self-contained instrumentation package and ran three phases on the connected Realme RMX2189 as separate Android processes, with explicit force-stop boundaries. The installed TINDIO application and its data were not replaced or cleared.
- Phase 1 prepared a hardware-backed Keystore verifier and consumed three failed attempts while reconstructing the engine between attempts.
- Phase 2 started in a new instrumentation process, observed attempt four, locked on attempt five, and rejected the correct PIN while the persisted lockout was active.
- Phase 3 started in another process, passed after the trusted lockout interval, then rejected signed-manifest digest substitution, trusted-time rollback with an increasing sequence, sequence rollback, and the exact expiry boundary.
- All three physical phases passed. The disposable test package `com.tindio.offlineverifier.test` was removed afterward.
- These tests certify verifier persistence behavior only. They do not certify the Realme as a post-reboot trusted-time source; production capability detection on that device remains fail closed.

## Slice 7 — authoritative reconnect revocation, 2026-11-18

- Added migration `0051_tso_offline_manifest_revalidation.sql` and a station-role-only RPC. Revalidation loads the issuance by manifest and verifier ID; the client cannot assert employee, policy, permission, store, register, or trust state.
- The RPC rechecks station enrollment/binding, server expiry, operator-session revocation, certified trusted-time capability and checkpoint, individual-mode offline policy, PIN minimum, employee status/store assignment, `pos.access`, and the current permission version.
- A mismatch atomically revokes the issuance and emits one bounded `OFFLINE_MANIFEST_REVOKED` event. Repeated revalidation remains idempotent and does not duplicate the event.
- Added the backend owned handler, runtime query, nested station route, web proxy allowlist entry, strict contracts, and mobile client correlation checks.
- Mobile reconnect retains a local manifest only when authoritative policy, permission, checkpoint, and expiry fields exactly match the sealed scope. Otherwise it removes the reachable manifest pointer before best-effort native verifier cleanup.
- Reconnect cleanup does not execute database mutations and never touches receipts, outbox entries, checkout intents, drafts, or recovery history. Custody summaries are captured before and after cleanup for recovery UX.
- Applied migration 0051 only to isolated branch `br-super-shape-b5eokdc7`. The expanded rollback probe passed for current-state validation, permission-drift revocation, audit evidence, role isolation, and fixture cleanup. Read-only verification found the function present and zero leaked manifest/capability rows.
- The canonical Neon branch and workspace `.neon` pointer remain unchanged.

## Slice 8 — dormant durable cash-sale custody, 2026-11-19

- Added a station-offline cash acceptance adapter that validates the exact sealed verifier scope against the unlocked individual session, cached terminal and shift state, a policy-validated inventory boundary, cached cash payment method, cart restrictions, and recomputed cached totals.
- Every sale consumes a new native certified trusted-time proof and rollback-resistant sequence. The native engine persists the consumed proof before returning it, so a process kill cannot reuse the same checkout sequence. Unsupported devices continue to fail closed.
- Accepted sales use the existing atomic device-sequence, durable outbox, and immutable local-receipt transaction. Receipt timestamps come from certified trusted time, and the durable snapshot attributes the sale to the manifest employee rather than the currently signed-in account.
- The outbox payload retains the manifest/verifier identity, employee, policy and permission versions, revocation checkpoint, and accepted trusted-time proof. It contains no PIN or reusable credential.
- Ordinary account-authenticated sync now stops before claiming a station-attributed event. This prevents the existing human-account endpoint from silently assigning an offline operator sale to the wrong employee; a dedicated authoritative station replay remains required.
- Cash is the only represented tender. No electronic-payment path was added. The adapter has no production UI caller and remains dormant.

## Slice 9 — station replay HTTP boundary, 2026-11-19

- Added a strict single-event station replay contract carrying device FIFO identity, immutable receipt identity, checkout data, and the bounded manifest acceptance evidence retained in Slice 8.
- Added the owned station replay handler, backend route, station-runtime dispatch, and web station proxy allowlist. It uses the device credential rather than a signed-in human account and rejects mismatched database acknowledgements.
- The handler forwards no PIN, server credential, enrolling-owner identity, or client-selected operator kind. Database authority must derive and verify the issuance/session attribution before returning success.
- Contract and backend type checks, web type check, and two handler boundary tests pass.
- This is the HTTP boundary only. The authoritative database replay function, mobile FIFO coordinator, conflict preservation, and isolated Neon probe remain pending; no production caller is enabled.

## Slice 10 — authoritative offline cash replay, 2026-11-19

- Added migration `0052_tso_offline_cash_replay.sql` with a private immutable replay-evidence table and a station-role-only replay function.
- Replay verifies the current station credential plus the exact manifest, verifier, employee, policy version, permission version, revocation checkpoint, trusted acceptance time, trusted sequence, receipt identity, shift, and cash checkout scope.
- A sale accepted inside the signed manifest window remains eligible after ordinary manifest expiry. A sale accepted at or after a recorded revocation is review-required rather than silently applied.
- Device sequence FIFO, idempotency key, event identity, local receipt identity, and manifest trusted sequence are independently unique. Successful retries return the original sale and receipt; mismatched replays fail closed.
- Checkout and attribution are committed atomically through the existing station cash engine. A checkout conflict advances the consumed FIFO sequence into an explicit review-required state while preserving the local receipt for recovery.
- Applied migration 0052 only to isolated branch `br-super-shape-b5eokdc7`. Read-only verification found the table and function present, station execution enabled, human-account execution disabled, and zero replay fixture rows. The canonical branch remains untouched.
- The rollback-only live replay probe passed: the first event created one attributed sale, the identical retry returned the same sale, reuse of the trusted manifest sequence under a different event failed closed, inventory changed exactly once, and rollback verification found zero leaked organizations, replay rows, or sales.

## Slice 11 — mobile station replay coordinator, 2026-11-19

- Connected station-attributed outbox events to the dedicated device-authenticated replay route. Ordinary account sync never receives those events.
- Replay reconstructs the bounded server request only from immutable outbox identity, the version-2 receipt snapshot, and retained manifest evidence. Employee, shift, cash method, tender, event, idempotency, and device sequence must correlate before transmission.
- Successful acknowledgements atomically link the immutable local receipt to the official sale/receipt and advance the observed server checkpoint. Retryable failures remain queued; authoritative conflicts remain visible for review and stop later FIFO events.
- Fractional quantities are now rejected by dormant station offline acceptance because the authoritative station cash engine requires integer quantities. No unsupported rounding or silent conversion is permitted.
- The production checkout UI remains disconnected because the current phone lacks certified post-reboot trusted time. Existing online station checkout is unchanged.

## Verification

- `pnpm --filter @tindio/contracts typecheck`: **PASS**
- `pnpm --filter @tindio/backend typecheck`: **PASS**
- `pnpm --filter @tindio/backend build`: **PASS**
- `pnpm run web:typecheck`: **PASS**
- Complete backend suite (`node --test --test-reporter=dot apps/backend/test/*.test.mjs`): **PASS**, 839 tests including six new/extended offline-manifest and runtime tests.
- `pnpm --filter @tindio/mobile typecheck`: **PASS**
- Mobile station suite after Slice 7: **PASS**, 11 tests.
- Complete mobile station suite after Slice 8: **PASS**, 14 tests.
- `:tindio-offline-verifier:compileReleaseKotlin`: **PASS** in the clean Android build tree.
- Physical Android verifier instrumentation: **PASS**, 3 phases in separate processes.
- Adversarial coverage rejects wrong signing keys, device swaps, expiry, trusted-time sequence rollback, shared actors, unknown hidden authority, and lifetimes longer than eight hours.
- Isolated Neon probe: **PASS** — uncertified denial, authoritative issuance, replacement revocation, permission invalidation, private-role isolation, bounded audit event, and rollback cleanup.
- Isolated Neon cash replay probe: **PASS** — attributed application, idempotent retry, trusted-sequence reuse rejection, exactly-once inventory movement, and rollback cleanup.
- `git diff --check`: **PASS** (line-ending notices only).

## Gate status

TSO-7 is **IMPLEMENTED / PHYSICAL GATE BLOCKED**. The signed server boundary, authoritative preparation and reconnect paths, Android local-verifier boundary, dormant signed-manifest storage and session/cash-sale authorization, physical process-persistence/rollback tests, durable offline cash-sale custody, and authoritative station replay/reconciliation are implemented. The only remaining gate is physical trusted-time clock/reboot certification on supported hardware.

The current Realme RMX2189 does not provide certified post-reboot trusted time. Per the accepted TSO-1 architecture, unsupported hardware must fail closed for new offline work while retained receipts, outbox entries, and recovery data stay available. TSO-7 cannot close until a supported trusted-time source is available and physically certified.

Next required action: connect supported Android station hardware with an integrated certified `OFFLINE_POST_REBOOT_TRUSTED_TIME_V1` provider, then run the clock-change, full-reboot, attempt-persistence, expiry, checkout, and reconnect/replay certification. The production UI remains disconnected until that physical gate passes.
