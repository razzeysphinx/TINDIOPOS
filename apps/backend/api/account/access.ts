import {randomUUID} from "node:crypto";
import {handleAccountAccess} from "../../src/account/account-access-owned.js";
import {createAccountAccessDependencies} from "../../src/account/account-access-runtime.js";
export async function POST(request:Request){
  if(process.env.TINDIO_ACCOUNT_ONBOARDING_ENABLED!=="true")return Response.json({ok:false,reason:"ACCOUNT_ACCESS_UNAVAILABLE"},{status:503,headers:{"cache-control":"private, no-store"}});
  try{return await handleAccountAccess(request,createAccountAccessDependencies({enabled:true,createRequestId:randomUUID,
    environment:{TINDIO_AUTH_PROVIDER:process.env.TINDIO_AUTH_PROVIDER,TINDIO_AUTH_PROOF_MODE:process.env.TINDIO_AUTH_PROOF_MODE,TINDIO_AUTH_CUTOVER_MODE:process.env.TINDIO_AUTH_CUTOVER_MODE,NODE_ENV:process.env.NODE_ENV,VERCEL:process.env.VERCEL,VERCEL_ENV:process.env.VERCEL_ENV,NEON_AUTH_BASE_URL:process.env.NEON_AUTH_BASE_URL,NEON_AUTH_JWKS_URL:process.env.NEON_AUTH_JWKS_URL,NEON_DATA_API_URL:process.env.NEON_DATA_API_URL}}));}
  catch{return Response.json({ok:false,reason:"ACCOUNT_ACCESS_UNAVAILABLE"},{status:503,headers:{"cache-control":"private, no-store"}});}
}
