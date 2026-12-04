import {z} from "zod";
import {posOperatorGrantRequestSchema} from "@tindio/contracts/station-operator";
import {posStationCashCatalogSuccessSchema} from "@tindio/contracts/station-cash-catalog";
export const STATION_OFFLINE_WORKSPACE_PATH="/api/pos/v2/station/offline-workspace";
export const stationOfflineWorkspaceRequestSchema=posOperatorGrantRequestSchema.strict();
export const stationOfflineWorkspaceSchema=z.strictObject({
 version:z.literal(1),organizationId:z.uuid(),deviceId:z.uuid(),storeId:z.uuid(),registerId:z.uuid(),
 employeeId:z.uuid(),operatorSessionId:z.uuid(),policyId:z.uuid(),policyVersion:z.number().int().positive().safe(),
 permissionVersion:z.number().int().positive().safe(),organizationName:z.string().min(1),storeName:z.string().min(1),registerName:z.string().min(1),
 currencyCode:z.string().regex(/^[A-Z]{3}$/),shiftId:z.uuid(),preparedAt:z.iso.datetime({offset:true}),
 inventoryPolicy:z.literal("UNTRACKED_ITEMS_ONLY"),items:z.array(posStationCashCatalogSuccessSchema.shape.items.element.extend({categoryId:z.uuid().nullable(),barcode:z.string().nullable(),favoritePosition:z.number().int().nonnegative().nullable()})).min(1).max(10000),
 categories:z.array(z.strictObject({id:z.uuid(),name:z.string().min(1)})).max(5000),
 cashPaymentMethods:posStationCashCatalogSuccessSchema.shape.cashPaymentMethods.min(1),unsupportedCount:z.number().int().nonnegative().safe(),
}).superRefine((v,c)=>{if(new Set(v.items.map(i=>i.productId+":"+(i.variantId??"simple"))).size!==v.items.length)c.addIssue({code:"custom",message:"Duplicate cached item"});});
export const stationOfflineWorkspaceResponseSchema=z.strictObject({ok:z.literal(true),workspace:stationOfflineWorkspaceSchema});
export type StationOfflineWorkspace= z.infer<typeof stationOfflineWorkspaceSchema>;
export const STATION_OFFLINE_WORKSPACE_COPY={
 title:"Offline readiness",unavailable:"Offline selling is not ready on this device. Online selling and saved-work recovery remain available.",
 browser:"This browser needs a connection to unlock and sell. Saved work stays in this browser.",
 ready:"Cash only. Items and payment rules were prepared for this register.",prepare:"Prepare offline access",
} as const;
