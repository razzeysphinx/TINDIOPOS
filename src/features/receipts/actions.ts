"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { refundSaleSchema } from "@tindio/contracts/refund";

import { refundSale, type RefundSaleActionResult } from "@/features/receipts/service";
import { requireBusinessContext } from "@/lib/auth/dal";
import { createBusinessContextClient } from "@/lib/database/context-client";

export type { RefundSaleActionResult } from "@/features/receipts/service";

export async function quoteRefundAction(input: unknown) {
  const context = await requireBusinessContext();
  const parsed = refundSaleSchema.pick({ saleId: true, items: true }).safeParse(input);
  if (!parsed.success) return null;
  const client = await createBusinessContextClient(context);
  const { data, error } = await client.rpc("quote_refund_sale_v1", {
    target_organization_id: context.organization.id,
    target_sale_id: parsed.data.saleId,
    target_items: parsed.data.items.map((item) => ({ sale_item_id: item.saleItemId, quantity: item.quantity })),
  });
  if (error) return null;
  const quote = z.object({
    totalMinor: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
    lineTotals: z.record(z.uuid(), z.number().int().min(0).max(Number.MAX_SAFE_INTEGER)),
    cashTotalMinor: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
    loyaltyValueMinor: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
    loyaltyPointsToRestore: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  }).safeParse(data);
  return quote.success ? quote.data : null;
}

export async function refundSaleAction(input: unknown): Promise<RefundSaleActionResult> {
  const context = await requireBusinessContext();
  const result = await refundSale({ context, input });
  if (!result.ok) return result;

  revalidatePath("/back-office/receipts");
  revalidatePath("/back-office/receipts/[receiptId]", "page");
  revalidatePath("/back-office/inventory");
  revalidatePath("/pos/receipts");
  revalidatePath("/pos/receipts/[receiptId]", "page");

  return result;
}
