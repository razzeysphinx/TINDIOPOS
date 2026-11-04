import { handleOwnedAccessPolicy } from "../../../src/pos/access-policy-owned.js";
import { createAccessPolicyDependencies } from "../../../src/pos/access-policy-runtime.js";

export async function POST(request: Request): Promise<Response> {
  try {
    return await handleOwnedAccessPolicy(request, createAccessPolicyDependencies(process.env));
  } catch {
    return Response.json({ ok: false, reason: "SERVICE_UNAVAILABLE" }, {
      status: 503, headers: { "cache-control": "private, no-store" },
    });
  }
}
