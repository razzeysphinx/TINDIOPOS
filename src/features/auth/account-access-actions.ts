"use server";
import {accountAccessCommandSchema} from "@tindio/contracts/account-access";
import {runAccountAccess} from "@/lib/auth/account-access";
import {selectActiveOrganizationAction} from "@/features/organization-readiness/actions";
import {z} from "zod";
export async function accountAccessAction(input:unknown){
  const parsed=accountAccessCommandSchema.safeParse(input);
  if(!parsed.success)return {ok:false as const,message:"Check the account action details."};
  try{return {ok:true as const,access:await runAccountAccess(parsed.data)};}
  catch{return {ok:false as const,message:"Account access could not be confirmed. Refresh access before another setup action."};}
}
export async function enterAccountOrganizationAction(input:unknown){
  const id=z.uuid().safeParse(input);if(!id.success)return {ok:false as const,message:"Choose an assigned business."};
  try{
    const access=await runAccountAccess({action:"review"});
    if(!access.memberships.some(item=>item.organizationId===id.data&&item.status==="active"))return {ok:false as const,message:"This business is not currently available to your account."};
    return await selectActiveOrganizationAction(id.data);
  }catch{return {ok:false as const,message:"Business access is unavailable. Refresh and retry."};}
}
