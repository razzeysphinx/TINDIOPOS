import { createHash } from "node:crypto";
import {
  stationOutageIssueRequestSchema, stationOutageIssueDatabaseSchema,
  stationOutageIssueSuccessSchema, STATION_OUTAGE_MAX_WORKSPACE_BYTES,
} from "@tindio/contracts/station-outage";
import { stationOfflineWorkspaceSchema } from "@tindio/contracts/station-offline-workspace";
import { authorizeStationOperator } from "./station-authorize.js";
import { signStationOutagePermit } from "./station-outage-permit.js";
import type { StationDiscoveryDependencies } from "./station-discovery-owned.js";

type Dependencies = StationDiscoveryDependencies & {
  enabled: boolean;
  signingKeyHex: string | undefined;
  outagePrivateKeyPem: string | undefined;
  outageKeyId: string | undefined;
  createPermitId: () => string;
  nowMs?: () => number;
};
const knownDenials = new Set(["OUTAGE_NOT_CONFIGURED", "OUTAGE_UNRESOLVED", "OUTAGE_EXPIRED",
  "OFFLINE_WORKSPACE_UNAVAILABLE", "GRANT_EXPIRED", "GRANT_INVALID", "GRANT_REVOKED",
  "POLICY_CHANGED", "PERMISSION_CHANGED", "SHIFT_CLOSED", "STATION_REVOKED",
  "STATION_BINDING_INVALID", "OPERATOR_UNAUTHORIZED", "OPERATOR_LOCKED"]);

export async function handleOwnedStationOutageIssue(request: Request, d: Dependencies): Promise<Response> {
  const requestId = d.createRequestId();
  const reply = (body: object, status: number) => Response.json(body, {
    status, headers: { "cache-control": "private, no-store", "x-tindio-request-id": requestId },
  });
  const fail = (reason: string, status = 503) => reply({ ok: false, reason, requestId }, status);
  if (!d.enabled || !d.outagePrivateKeyPem || !d.outageKeyId
    || !d.outageKeyId.trim() || d.outageKeyId.trim() !== d.outageKeyId || d.outageKeyId.length > 128) return fail("SERVICE_UNAVAILABLE");
  if (request.method !== "POST") return fail("INVALID_REQUEST", 405);
  let raw: unknown;
  try { raw = await request.json(); } catch { return fail("INVALID_REQUEST", 400); }
  const parsed = stationOutageIssueRequestSchema.safeParse(raw);
  if (!parsed.success) return fail("INVALID_REQUEST", 400);
  const input = parsed.data;
  const auth = await authorizeStationOperator(input, ["sales.create", "payments.accept"], d);
  if (!auth.ok) return fail(auth.reason, auth.reason === "SERVICE_UNAVAILABLE" ? 503 : 403);
  const p = auth.principal;
  if (p.kind !== "INDIVIDUAL_OPERATOR" || !p.employeeId) return fail("OPERATOR_UNAUTHORIZED", 403);
  try {
    const result = await d.rpc("issue_pos_station_outage_permit_v1", {
      target_organization_id: p.organizationId, target_device_id: p.deviceId,
      target_secret: input.device.secret, target_app_version: input.device.appVersion,
      target_session_id: p.sessionId, target_process_nonce: input.processNonce,
      target_permit_id: d.createPermitId(),
      target_grant_expires_at: new Date(auth.grant.expiresAtMs).toISOString(),
    });
    const response = stationOutageIssueDatabaseSchema.safeParse(result);
    if (!response.success) {
      const reason = result && typeof result === "object" && "reason" in result ? String(result.reason) : "SERVICE_UNAVAILABLE";
      return knownDenials.has(reason) ? fail(reason, 409) : fail("SERVICE_UNAVAILABLE");
    }
    const { permit, workspaceJson } = response.data;
    const nowSec = Math.floor((d.nowMs?.() ?? Date.now()) / 1000);
    if (!Number.isSafeInteger(nowSec) || nowSec < 0
      || permit.organizationId !== p.organizationId || permit.deviceId !== p.deviceId
      || permit.storeId !== p.storeId || permit.registerId !== p.registerId
      || permit.employeeId !== p.employeeId || permit.operatorSessionId !== p.sessionId
      || permit.policyId !== auth.grant.policyId || permit.policyVersion !== auth.grant.policyVersion
      || permit.permissionVersion !== auth.grant.permissionVersion || permit.processNonce !== input.processNonce
      || permit.expiresAtSec * 1000 > auth.grant.expiresAtMs
      || permit.operatorGrantExpiresAtSec * 1000 !== auth.grant.expiresAtMs
      || permit.issuedAtSec > nowSec + 30 || permit.expiresAtSec <= nowSec
      || permit.permissionCodes.length !== auth.state.session.permissions.length
      || new Set(permit.permissionCodes).size !== permit.permissionCodes.length
      || !permit.permissionCodes.every(code => auth.state.session.permissions.includes(code))
      || Buffer.byteLength(workspaceJson, "utf8") > STATION_OUTAGE_MAX_WORKSPACE_BYTES
      || createHash("sha256").update(workspaceJson, "utf8").digest("hex") !== permit.workspaceSha256) return fail("SERVICE_UNAVAILABLE");
    const workspace = stationOfflineWorkspaceSchema.parse(JSON.parse(workspaceJson));
    if (workspace.organizationId !== permit.organizationId || workspace.deviceId !== permit.deviceId
      || workspace.storeId !== permit.storeId || workspace.registerId !== permit.registerId
      || workspace.employeeId !== permit.employeeId || workspace.operatorSessionId !== permit.operatorSessionId
      || workspace.policyId !== permit.policyId || workspace.policyVersion !== permit.policyVersion
      || workspace.permissionVersion !== permit.permissionVersion || workspace.shiftId !== permit.shiftId
      || workspace.currencyCode !== permit.currencyCode || workspace.inventoryPolicy !== permit.inventoryPolicy
      || workspace.items.some(item => item.isVariablePrice || item.allowFractionalQuantity
        || (item.modifierGroups?.length ?? 0) > 0 || item.priceMinor <= 0)) return fail("SERVICE_UNAVAILABLE");
    // SQL has already committed the immutable issuance before this is signed.
    const signed = await signStationOutagePermit(permit, d.outagePrivateKeyPem, d.outageKeyId);
    return reply(stationOutageIssueSuccessSchema.parse({ ok: true, permit: signed,
      permitId: permit.permitId, keyId: d.outageKeyId,
      expiresAt: new Date(permit.expiresAtSec * 1000).toISOString(), workspaceJson }), 200);
  } catch {
    return fail("SERVICE_UNAVAILABLE");
  }
}
