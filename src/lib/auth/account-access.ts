import "server-only";
import {accountAccessCommandSchema,accountAccessSchema,type AccountAccessCommand} from "@tindio/contracts/account-access";
import {requireUser} from "@/lib/auth/dal";
import {createAccountClient as createClient} from "@/lib/database/account-client";
export async function runAccountAccess(command:AccountAccessCommand){
  if(process.env.TINDIO_ACCOUNT_ONBOARDING_ENABLED!=="true")throw new Error("Account access is unavailable.");
  const user=await requireUser();const input=accountAccessCommandSchema.parse(command);
  const db=await createClient();const result=await db.rpc("account_access_v1",{target_command:JSON.stringify(input)});
  const parsed=accountAccessSchema.safeParse(result.data);
  if(result.error||!parsed.success||parsed.data.subject!==user.subject)throw new Error("Account access could not be confirmed. Refresh access before another setup action.");
  return parsed.data;
}
