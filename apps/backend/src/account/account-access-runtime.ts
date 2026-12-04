import { createPosReadRuntime, type PosReadEnvironment } from "../pos/pos-read-runtime.js";
import type { AccountAccessDependencies } from "./account-access-owned.js";
import { NeonPostgrestClient } from "@neondatabase/postgrest-js";
import { getNativeAccountRuntime, type NativeAccountEnvironment } from "../database/account-runtime.js";
export function createAccountAccessDependencies(options:{environment:PosReadEnvironment & NativeAccountEnvironment;enabled:boolean;createRequestId:()=>string;fetchImpl?:typeof fetch}):AccountAccessDependencies {
  if (options.environment.NEON_ACCOUNT_DATABASE_URL) {
    const native = getNativeAccountRuntime(options.environment);
    return { enabled: options.enabled, createRequestId: options.createRequestId, verifyClaims: native.verifyClaims,
      command: async (token, payload) => new NeonPostgrestClient({ dataApiUrl: native.dataApiUrl,
        options: { global: { fetch: native.fetchForToken(token) } } }).rpc("account_access_v1", { target_command: JSON.stringify(payload) }) };
  }
  const runtime=createPosReadRuntime(options);
  return{enabled:options.enabled,createRequestId:options.createRequestId,verifyClaims:runtime.verifyClaims,
    command:(token,payload)=>runtime.callRpc(token,"account_access_v1",{target_command:JSON.stringify(payload)})};
}
