import { notFound } from "next/navigation";
import { connection } from "next/server";
import { z } from "zod";

import { CustomerDisplay } from "@/features/customer-display/customer-display";
import {
  createIdleCustomerDisplayState,
  customerDisplayStateSchema,
} from "@/features/customer-display/customer-display-types";
import { hashCustomerDisplayToken } from "@/features/customer-display/customer-display-token";
import { createPosV2DatabaseClient } from "@/lib/database/client";

const displayTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const bootstrapSchema = z.object({
  business_name: z.string().min(1),
  store_name: z.string().min(1),
  register_name: z.string().min(1),
  current_state: z.unknown(),
  updated_at: z.string(),
});

export const metadata = { title: "Customer display" };

export default async function CustomerDisplayPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  await connection();
  const { token } = await params;
  if (!displayTokenSchema.safeParse(token).success) notFound();

  const database = createPosV2DatabaseClient(null);
  const { data, error } = await database.rpc("get_customer_display_bootstrap", {
    target_access_token_hash: hashCustomerDisplayToken(token),
  });
  const bootstrap = bootstrapSchema.safeParse(data);
  if (error || !bootstrap.success) notFound();

  const initialState = customerDisplayStateSchema.safeParse(bootstrap.data.current_state).success
    ? customerDisplayStateSchema.parse(bootstrap.data.current_state)
    : createIdleCustomerDisplayState(bootstrap.data.updated_at);

  return (
    <CustomerDisplay
      businessName={bootstrap.data.business_name}
      digitalReceiptBaseUrl={`/customer-display/${token}/receipt`}
      initialState={initialState}
      stateUrl={`/customer-display/${token}/state`}
      registerName={bootstrap.data.register_name}
      storeName={bootstrap.data.store_name}
    />
  );
}
