import { z } from "zod";

import { posOperatorGrantRequestSchema } from "@tindio/contracts/station-operator";

export const POS_STATION_CASH_CATALOG_PATH = "/api/pos/v2/station/catalog/cash" as const;

export const posStationCashCatalogRequestSchema = posOperatorGrantRequestSchema.extend({
  search: z.string().trim().max(80).optional(),
  limit: z.number().int().min(1).max(100).optional(),
}).strict();

export const posStationCashCatalogSuccessSchema = z.strictObject({
  ok: z.literal(true),
  organizationId: z.uuid(), storeId: z.uuid(), registerId: z.uuid(),
  currencyCode: z.string().regex(/^[A-Z]{3}$/),
  operatorSessionId: z.uuid(),
  items: z.array(z.strictObject({
    productId: z.uuid(), variantId: z.uuid().nullable(),
    name: z.string().min(1), sku: z.string().nullable(),
    unit: z.string().min(1), priceMinor: z.number().int().positive().safe(),
  })).max(100),
  cashPaymentMethods: z.array(z.strictObject({
    id: z.uuid(), name: z.string().min(1),
  })).max(20),
});

export type PosStationCashCatalog = z.infer<typeof posStationCashCatalogSuccessSchema>;
