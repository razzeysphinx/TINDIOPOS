import { stationOutagePermitSchema } from "@tindio/contracts/station-outage";
import { stationOfflineWorkspaceSchema } from "@tindio/contracts/station-offline-workspace";
import { beginStationOutageRequest, installStationOutagePermit, readStationOutageAcceptance, invalidateStationOutagePermit } from "../../../modules/tindio-offline-verifier";
import type { MobileDeviceIdentity } from "../device/device-store";
import { mobileEnvironment } from "../../lib/env";
import { getTindioDatabase } from "../../db/database";
import { issueStationOutagePermit, closeStationOutagePermit, type StationGrant } from "./station-api";
import { persistStationOutagePermit, readStationOutageClosure, type StationOutageContext } from "./station-outage-store";

export async function prepareStationOutage(identity: MobileDeviceIdentity, grant: StationGrant, shiftId: string): Promise<StationOutageContext> {
  if (!mobileEnvironment.stationOutageEnabled || !identity.binding || grant.operator.kind !== "INDIVIDUAL_OPERATOR"
    || !mobileEnvironment.outageKeyId || !mobileEnvironment.outagePublicKeySpkiBase64) throw Error("OUTAGE_AUTHORITY_UNAVAILABLE");
  const nonce = await beginStationOutageRequest();
  try {
    const response = await issueStationOutagePermit(identity, grant, nonce);
    if (response.keyId !== mobileEnvironment.outageKeyId) throw Error("OUTAGE_EVIDENCE_MISMATCH");
    const permit = stationOutagePermitSchema.parse(JSON.parse(await installStationOutagePermit(response.permit,
      mobileEnvironment.outagePublicKeySpkiBase64, mobileEnvironment.outageKeyId, response.workspaceJson)));
    const workspace = stationOfflineWorkspaceSchema.parse(JSON.parse(response.workspaceJson));
    if (permit.processNonce !== nonce || permit.permitId !== response.permitId
      || permit.organizationId !== identity.organizationId || permit.deviceId !== identity.credential.deviceId
      || permit.storeId !== identity.binding.storeId || permit.registerId !== identity.binding.registerId
      || permit.employeeId !== grant.operator.employeeId || permit.operatorSessionId !== grant.sessionId
      || permit.policyVersion !== grant.policyVersion || permit.shiftId !== shiftId
      || permit.operatorGrantExpiresAtSec * 1000 !== Date.parse(grant.expiresAt)
      || permit.expiresAtSec * 1000 !== Date.parse(response.expiresAt)
      || workspace.organizationId !== permit.organizationId || workspace.deviceId !== permit.deviceId
      || workspace.storeId !== permit.storeId || workspace.registerId !== permit.registerId
      || workspace.employeeId !== permit.employeeId || workspace.operatorSessionId !== permit.operatorSessionId
      || workspace.policyId !== permit.policyId || workspace.policyVersion !== permit.policyVersion
      || workspace.permissionVersion !== permit.permissionVersion || workspace.shiftId !== permit.shiftId
      || workspace.currencyCode !== permit.currencyCode) throw Error("OUTAGE_EVIDENCE_MISMATCH");
    const context = { permit, workspace, workspaceJson: response.workspaceJson, signedPermit: response.permit, employeeName: grant.operator.displayName };
    await persistStationOutagePermit(context);
    await readStationOutageAcceptance(permit.permitId);
    return context;
  } catch (error) { invalidateStationOutagePermit(); throw error; }
}

export async function reconcileStationOutage(identity: MobileDeviceIdentity, grant: StationGrant, context: StationOutageContext) {
  const p = context.permit;
  if (identity.organizationId !== p.organizationId || identity.credential.deviceId !== p.deviceId
    || identity.binding?.storeId !== p.storeId || identity.binding.registerId !== p.registerId
    || grant.operator.kind !== "INDIVIDUAL_OPERATOR" || grant.operator.employeeId !== p.employeeId) throw Error("OUTAGE_EVIDENCE_MISMATCH");
  // Stop new acceptance before waiting for any in-flight SQLite commit.
  invalidateStationOutagePermit();
  const closure = await readStationOutageClosure(p);
  const result = await closeStationOutagePermit(identity, grant, closure);
  await (await getTindioDatabase()).runAsync("UPDATE station_outage_permits SET state='CLOSED' WHERE permit_id=? AND organization_id=? AND device_id=? AND used_sales=? AND used_total_minor=?", p.permitId,p.organizationId,p.deviceId,result.acceptedSales,result.acceptedTotalMinor);
  return result;
}
