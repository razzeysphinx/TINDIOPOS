import { ownerAccessInputSchema, ownerAccessResultSchema, type OwnerAccessInput, type OwnerAccessResult } from "@tindio/contracts/owner-access";
import { requestPosV2Raw } from "../../lib/tindio-api";
export async function ownerAccess(organizationId: string, input: OwnerAccessInput): Promise<OwnerAccessResult> {
  try {
    const response=await requestPosV2Raw("/api/pos/v2/approvals/request", {organizationId,
      init:{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(ownerAccessInputSchema.parse(input))}});
    const result=ownerAccessResultSchema.safeParse(await response.json());
    return response.ok&&result.success?result.data:{ok:false,reason:"OWNER_ACCESS_UNAVAILABLE"};
  } catch{return{ok:false,reason:"OWNER_ACCESS_UNAVAILABLE"};}
}
