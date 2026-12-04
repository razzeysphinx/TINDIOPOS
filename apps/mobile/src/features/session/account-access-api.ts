import { ACCOUNT_ACCESS_PATH, ACCOUNT_ACCESS_UNAVAILABLE, accountAccessCommandSchema, accountAccessSchema, type AccountAccessCommand } from "@tindio/contracts/account-access";
import { requestPosV2Raw } from "../../lib/tindio-api";
export async function requestAccountAccess(subject:string, command:AccountAccessCommand={action:"review"}) {
  const payload=accountAccessCommandSchema.parse(command);
  const response=await requestPosV2Raw(ACCOUNT_ACCESS_PATH,{init:{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(payload)}});
  const raw:unknown=await response.json();
  const parsed=accountAccessSchema.safeParse(raw);
  if(!response.ok||!parsed.success||parsed.data.subject!==subject){
    const reason=raw&&typeof raw==="object"&&"reason" in raw?raw.reason:null;
    throw new Error(reason==="INVITATION_UNAVAILABLE"?"This invitation is no longer available for this account. Refresh access or ask your manager."
      :reason==="ACCOUNT_ALREADY_ASSIGNED"?"This account already has an assignment. Refresh access before another action.":ACCOUNT_ACCESS_UNAVAILABLE);
  }
  return parsed.data;
}
