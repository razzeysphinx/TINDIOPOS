import { accountAccessCommandSchema, accountAccessSchema } from "@tindio/contracts/account-access";
import { authErrorStatus, type BootstrapClaimsResult } from "../pos/bootstrap-owned.js";
export type AccountAccessDependencies = {
  enabled: boolean; createRequestId(): string;
  verifyClaims(token: string): Promise<BootstrapClaimsResult>;
  command(token: string, payload: unknown): Promise<{data:unknown;error:unknown}>;
};
export async function handleAccountAccess(request: Request, deps: AccountAccessDependencies) {
  const requestId=deps.createRequestId();
  const reply=(body:object,status=200)=>Response.json(body,{status,headers:{"cache-control":"private, no-store","x-tindio-request-id":requestId}});
  const fail=(reason:string,status:number)=>reply({ok:false,reason,requestId},status);
  if(!deps.enabled)return fail("ACCOUNT_ACCESS_UNAVAILABLE",503);
  if(request.method!=="POST")return fail("INVALID_REQUEST",400);
  // No client-selected identity, organization or station scope is accepted.
  if(new URL(request.url).search || request.headers.has("x-tindio-organization-id"))return fail("INVALID_REQUEST",400);
  const token=/^Bearer ([^\s]+)$/i.exec(request.headers.get("authorization")??"")?.[1];
  if(!token||token.length>16384||token.split(".").length!==3)return fail("AUTH_REQUIRED",401);
  let claims:BootstrapClaimsResult;
  try{claims=await deps.verifyClaims(token);}catch(cause){return fail("AUTH_INVALID_OR_UNAVAILABLE",authErrorStatus(cause));}
  if(claims.error)return fail("AUTH_INVALID_OR_UNAVAILABLE",authErrorStatus(claims.error));
  const subject=claims.data?.claims?.sub;
  if(typeof subject!=="string"||!subject)return fail("AUTH_INVALID",401);
  let raw:unknown;try{raw=await request.json();}catch{return fail("INVALID_REQUEST",400);}
  const input=accountAccessCommandSchema.safeParse(raw);
  if(!input.success)return fail("INVALID_REQUEST",400);
  let result:{data:unknown;error:unknown};
  try{result=await deps.command(token,input.data);}catch{return fail("ACCOUNT_ACCESS_UNAVAILABLE",503);}
  if(result.error)return fail("ACCOUNT_ACCESS_UNAVAILABLE",503);
  const parsed=accountAccessSchema.safeParse(result.data);
  if(!parsed.success){
    const reason=result.data&&typeof result.data==="object"&&"reason" in result.data ? result.data.reason : null;
    const allowed=["INVITATION_UNAVAILABLE","ACCOUNT_ALREADY_ASSIGNED","BUSINESS_SETUP_UNAVAILABLE","INVALID_REQUEST"];
    return fail(typeof reason==="string"&&allowed.includes(reason)?reason:"ACCOUNT_ACCESS_UNAVAILABLE",typeof reason==="string"&&allowed.includes(reason)?409:503);
  }
  if(parsed.data.subject!==subject)return fail("ACCOUNT_ACCESS_UNAVAILABLE",503);
  return reply(parsed.data);
}
