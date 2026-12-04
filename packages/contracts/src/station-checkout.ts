import { z } from "zod";
import {stationQuantitySchema,stationCartLineKey,stationPricingSchema} from "@tindio/contracts/station-cash-catalog";

import { posOperatorGrantRequestSchema, posOperatorKindSchema } from "@tindio/contracts/station-operator";

export const POS_STATION_CASH_CHECKOUT_PATH = "/api/pos/v2/station/checkout/cash" as const;

const cashItemSchema = z.strictObject({
  productId: z.uuid(),
  variantId: z.uuid().nullable(),
  quantity:z.number().positive().max(10_000),
  unitPriceMinor:z.number().int().positive().max(9_999_999_999).nullable().optional(),
  modifierOptionIds:z.array(z.uuid()).max(50).optional(),
});

export const posStationCashCheckoutRequestSchema = posOperatorGrantRequestSchema.extend({
  checkout: z.strictObject({
    idempotencyKey: z.uuid(),
    configurationVersion:z.union([z.literal(2),z.literal(3),z.literal(4)]).optional(),
    expectedTotalMinor:z.number().int().positive().safe().max(1_000_000_000_000).optional(),
    pricing:stationPricingSchema.optional(),
    approvalRequestId:z.uuid().optional(),
    items: z.array(cashItemSchema).min(1).max(100),
    cash: z.strictObject({
      paymentMethodId: z.uuid(),
      tenderedMinor: z.number().int().positive().safe().max(1_000_000_000_000),
    }),
  }).superRefine((checkout, context) => {
    if(checkout.configurationVersion!==undefined&&!checkout.expectedTotalMinor)context.addIssue({code:"custom",message:"Configured checkout needs its expected total."});
    for(const item of checkout.items){
      if(checkout.configurationVersion!==undefined){if(!stationQuantitySchema.safeParse(item.quantity).success)context.addIssue({code:"custom",message:"Invalid configured quantity."});}
      else if(!Number.isInteger(item.quantity)||item.unitPriceMinor!==undefined||item.modifierOptionIds!==undefined)context.addIssue({code:"custom",message:"This item needs configured checkout version 2."});
      if(item.modifierOptionIds&&new Set(item.modifierOptionIds).size!==item.modifierOptionIds.length)context.addIssue({code:"custom",message:"Duplicate modifier choice."});
    }
    if((checkout.configurationVersion===3||checkout.configurationVersion===4)?!checkout.pricing:checkout.pricing!==undefined)context.addIssue({code:'custom',message:'Pricing needs checkout version 3.'});
    if(checkout.approvalRequestId&&checkout.configurationVersion!==4)context.addIssue({code:'custom',message:'Action approval needs checkout version4.'});
    const keys = checkout.items.map(stationCartLineKey);
    if (new Set(keys).size !== keys.length) {
      context.addIssue({ code: "custom", path: ["items"], message: "Duplicate cart item" });
    }
  }),
}).strict();

export type PosStationCashCheckoutRequest = z.infer<typeof posStationCashCheckoutRequestSchema>;

export const posStationCashCheckoutSuccessSchema = z.strictObject({
  ok: z.literal(true), saleId: z.uuid(), receiptId: z.uuid(),
  receiptNumber: z.number().int().positive().safe(),
  totalMinor: z.number().int().positive().safe(),
  changeMinor: z.number().int().min(0).safe(),
  wasReplayed: z.boolean(),
  operator: z.discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("INDIVIDUAL_OPERATOR"),
      employeeId: z.uuid(), sessionId: z.uuid() }),
    z.strictObject({ kind: z.literal("SHARED_LOCATION_OPERATOR"),
      employeeId: z.null(), sessionId: z.uuid() }),
  ]),
});
export type PosStationCashCheckoutSuccess =
  z.infer<typeof posStationCashCheckoutSuccessSchema>;

// The database must derive all actor fields and payment type from rows it locks.
// These fields let the HTTP boundary detect a malformed or cross-scope result.
export const posStationCashCheckoutDatabaseSuccessSchema = z.object({
  ok: z.literal(true),
  saleId: z.uuid(),
  receiptId: z.uuid(),
  receiptNumber: z.number().int().positive().safe(),
  totalMinor: z.number().int().positive().safe(),
  changeMinor: z.number().int().min(0).safe(),
  wasReplayed: z.boolean(),
  organizationId: z.uuid(), storeId: z.uuid(), registerId: z.uuid(),
  deviceId: z.uuid(), operatorSessionId: z.uuid(),
  operatorKind: posOperatorKindSchema,
  employeeId: z.uuid().nullable(),
  paymentMethodId: z.uuid(),
  paymentType: z.literal("CASH"),
});
