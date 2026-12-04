import * as Application from "expo-application";
import { mobileEnvironment } from "../../lib/env";
import { activateMobileDeviceIdentity, loadActiveMobileDeviceIdentity } from "../device/device-store";
import { UPX_PREVIEW_FIXTURE as sample } from "./upx-preview-fixture";

export const isUpxPreview = process.env.EXPO_PUBLIC_TINDIO_UPX_PREVIEW === "true"
  && (Application.applicationId === "com.tindio.pos.upxpreview"
    || Application.applicationId === "com.tindio.pos.workspaceproof");

export async function prepareUpxPreviewStation() {
  if (!isUpxPreview) return;
  if (mobileEnvironment.tindioApiUrl !== "http://127.0.0.1:3106") {
    throw new Error("Sample preview requires the local preview service.");
  }
  const existing = await loadActiveMobileDeviceIdentity();
  if (existing) return; // Never replace retained preview custody or an existing binding.
  await activateMobileDeviceIdentity({ organizationId: sample.organizationId,
    credential: {deviceId:sample.deviceId,secret:sample.secret,appVersion:"upx-preview-1"},
    binding: {deviceId:sample.deviceId,storeId:sample.storeId,registerId:sample.registerId,
      deviceName:sample.registerName,appVersion:"upx-preview-1",lastSeenAt:new Date().toISOString()},createdAt:new Date().toISOString(),lastVerifiedAt:null });
}
